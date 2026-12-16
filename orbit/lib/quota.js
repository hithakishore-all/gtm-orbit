/*
 * Quota Gap engine. Pure and deterministic: the same inputs always give the same answer.
 * Runs in Node (web console and Slack bot) and in the browser demo.
 *
 * One rule shapes it: good news never adds money, bad news can take it away.
 *   - Only a deal that is closed in the CRM shrinks the gap.
 *   - Approving a brief, saving a plan or logging a positive reply changes no money.
 *   - A buyer who says "no" or "not this quarter" takes the deal out of expected revenue.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OrbitQuota = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OUTCOMES = {
    forward: 'Wants to move forward',
    later: 'Not this quarter',
    no: 'Said no',
  };
  const DAY = 864e5;
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const sum = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

  // New revenue only: a renewal counts for the amount above what the customer already pays.
  const newRevenue = (d) => Math.max(0, d.amount - (d.renewal_base || 0));

  function latestReplies(events) {
    const out = {};
    for (const e of events) if (e.kind === 'reply') out[e.account_key] = e;
    return out;
  }
  function latestPlan(events) {
    const p = events.filter((e) => e.kind === 'plan');
    return p.length ? p[p.length - 1] : null;
  }

  function briefFor(flows, key) {
    const f = flows.find((x) => x.ACCOUNT_KEY === key);       // newest first
    if (!f) return { state: 'none' };
    if (f.STATUS === 'no_permitted_contact') return { state: 'no_contact', flow_id: f.FLOW_ID };
    const s = { awaiting_ae: 'waiting', approved: 'approved', rejected: 'rejected' }[f.STATE];
    return { state: s || 'running', flow_id: f.FLOW_ID };
  }

  function nextMove(row) {
    if (row.reply && row.reply.outcome === 'no') return { kind: 'review', text: 'The buyer said no. Review the deal in your CRM.' };
    if (row.reply && row.reply.outcome === 'later') return { kind: 'review', text: 'Not this quarter. Move the close date in your CRM.' };
    if (row.brief.state === 'waiting') return { kind: 'approve', text: 'A brief is waiting for your approval.' };
    if (row.missing_roles.length) return { kind: 'people', text: `Find the ${row.missing_roles.map((r) => r.replace(/_/g, ' ')).join(' and the ')}.` };
    if (row.brief.state === 'approved' && !row.reply) return { kind: 'reply', text: 'Outreach approved. Log the reply when it comes.' };
    if (row.brief.state === 'none') return { kind: 'brief', text: 'Everyone is covered. Prepare the outreach brief.' };
    return { kind: 'deal', text: row.next_step || 'Agree the next step with the buyer.' };
  }

  /**
   * @param input  {config, closed, deals}        quota inputs
   * @param ctx    {queue, flows, events}         Orbit's ranked queue, recent brief runs, logged quota events
   */
  function compute(input, ctx) {
    const c = input.config;
    const queue = (ctx && ctx.queue) || [], flows = (ctx && ctx.flows) || [], events = (ctx && ctx.events) || [];
    const byKey = Object.fromEntries(queue.map((r) => [r.ACCOUNT_KEY, r]));
    const replies = latestReplies(events), plan = latestPlan(events);

    const closed = input.closed.filter((d) => d.close_date >= c.quarter_start && d.close_date <= c.as_of);
    const closedTotal = sum(closed, (d) => d.new_revenue);
    const gap = Math.max(0, c.quota - closedTotal);

    const working = [], excluded = [];
    for (const d of input.deals) {
      const amt = newRevenue(d), reply = replies[d.account_key] || null;
      const item = { deal_id: d.id, account_key: d.account_key, account: d.account, deal: d.name, amount: d.amount,
        new_revenue: amt, close_date: d.close_date, ref_id: d.ref_id };
      if (d.stage === 'Closed Lost') { excluded.push({ ...item, reason: 'lost', why: 'Marked closed lost in the CRM.' }); continue; }
      if (d.close_date > c.quarter_end) { excluded.push({ ...item, reason: 'next_quarter', why: 'Closes after this quarter ends.' }); continue; }
      if (d.close_date < c.as_of) { excluded.push({ ...item, reason: 'overdue', why: 'Close date has passed. Update it in the CRM.' }); continue; }
      if (!(d.stage in c.stage_rates)) { excluded.push({ ...item, reason: 'unknown_stage', why: `No rate is set for stage "${d.stage}".` }); continue; }
      const q = byKey[d.account_key] || {};
      const stopped = reply && reply.outcome !== 'forward';
      const rate = stopped ? 0 : c.stage_rates[d.stage];
      const row = { ...item, stage: d.stage, rate, stage_rate: c.stage_rates[d.stage], expected: Math.round(amt * rate),
        is_renewal: !!d.is_renewal, renewal_base: d.renewal_base || 0, days_to_close: days(c.as_of, d.close_date),
        next_step: d.next_step || null, priority_score: q.PRIORITY_SCORE == null ? null : q.PRIORITY_SCORE,
        freshness: q.SCORE_FRESHNESS || 'unscored', roles_covered: q.ROLES_COVERED == null ? null : q.ROLES_COVERED,
        missing_roles: q.MISSING_ROLES || [], brief: briefFor(flows, d.account_key),
        reply: reply && { outcome: reply.outcome, label: OUTCOMES[reply.outcome], text: reply.text, ts: reply.ts } };
      row.next_move = nextMove(row);
      working.push(row);
    }
    // Most new revenue first; a deal the buyer has stopped drops to the end. Orbit's priority score is shown, never changed.
    working.sort((a, b) => (a.rate === 0) - (b.rate === 0) || b.new_revenue - a.new_revenue || a.close_date.localeCompare(b.close_date));

    const withDeal = new Set(input.deals.map((d) => d.account_key));
    const unknown = queue.filter((r) => !withDeal.has(r.ACCOUNT_KEY))
      .map((r) => ({ account_key: r.ACCOUNT_KEY, account: r.ACCOUNT_NAME, why: 'No open deal, so the amount is unknown.' }));

    const expected = sum(working, (r) => r.expected);
    const live = working.filter((r) => r.rate > 0);
    const total = days(c.quarter_start, c.quarter_end) + 1, gone = days(c.quarter_start, c.as_of) + 1;
    const planKeys = plan ? plan.deal_ids.filter((id) => live.some((r) => r.deal_id === id)) : null;
    const planned = planKeys ? sum(live.filter((r) => planKeys.includes(r.deal_id)), (r) => r.new_revenue) : null;

    return {
      seller: c.seller, quarter: c.quarter, as_of: c.as_of, quarter_end: c.quarter_end,
      quota: c.quota, closed: closedTotal, gap, days_left: days(c.as_of, c.quarter_end),
      attainment_pct: Math.round((closedTotal / c.quota) * 100), quarter_gone_pct: Math.round((gone / total) * 100),
      open_total: sum(live, (r) => r.new_revenue), expected, uncovered: Math.max(0, gap - expected),
      headline_pipeline: sum(working, (r) => r.amount),
      working, excluded, unknown, closed_deals: closed,
      plan: plan && { deal_ids: planKeys, total: planned, left: Math.max(0, gap - planned), saved_at: plan.ts,
        dropped: plan.deal_ids.filter((id) => !planKeys.includes(id)) },
      stage_rates: c.stage_rates, stage_rates_note: c.stage_rates_note, outcomes: OUTCOMES,
    };
  }

  // ---- input checks shared by the server, Slack and the browser demo
  function checkPlan(view, body) {
    const ids = body && body.deal_ids;
    if (!Array.isArray(ids)) throw bad('deal_ids must be a list');
    const ok = new Set(view.working.filter((r) => r.rate > 0).map((r) => r.deal_id));
    const unknown = ids.filter((id) => !ok.has(id));
    if (unknown.length) throw bad(`not an open deal this quarter: ${unknown.join(', ')}`);
    return { kind: 'plan', deal_ids: [...new Set(ids)] };
  }
  function checkReply(view, body) {
    const b = body || {};
    if (!view.working.some((r) => r.account_key === b.account)) throw bad('account has no open deal this quarter');
    if (!Object.prototype.hasOwnProperty.call(OUTCOMES, b.outcome)) throw bad(`outcome must be ${Object.keys(OUTCOMES).join(', ')}`);
    const text = String(b.text || '').trim();
    if (!text) throw bad("the buyer's words are required");
    if (text.length > 2000) throw bad('keep the reply under 2,000 characters');
    return { kind: 'reply', account_key: b.account, outcome: b.outcome, text };
  }

  return { compute, checkPlan, checkReply, OUTCOMES };
});

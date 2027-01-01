/*
 * Revenue Context Engine. Pure and deterministic: no model, no network, no clock.
 * Runs in Node (web console, benchmark) and in the browser demo.
 *
 * One rule shapes it: a number without an approved definition is not an answer.
 *   - Every answer carries its definition, the records behind it and what was left out.
 *   - Any word the engine doesn't understand stops the answer. It never drops a word and answers a different question.
 *   - Old data is withheld. A missing amount is reported as unknown, never counted as zero.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OrbitContext = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ROLES = 4, DAY = 864e5;
  const sum = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
  const ratio = (top, bottom, unit) => (bottom > 0 ? Math.round((top / bottom) * (unit === 'x' ? 100 : 1000)) / (unit === 'x' ? 100 : 10) : null);
  const rec = (id, label, amount, note) => ({ id, label, amount, note });

  // Each returns {top, bottom, shortcut: [top, bottom], used, left_out}
  const CALC = {
    pipeline_coverage(d, quota) {
      const live = quota.working.filter((r) => r.rate > 0), stopped = quota.working.filter((r) => r.rate === 0);
      return { top: sum(live, (r) => r.new_revenue), bottom: quota.gap, shortcut: [sum(quota.working, (r) => r.amount), quota.gap],
        used: live.map((r) => rec(r.ref_id, r.account, r.new_revenue, r.is_renewal ? 'Growth in the renewal only' : 'New revenue')),
        left_out: [...live.filter((r) => r.renewal_base).map((r) => rec(r.ref_id, r.account, r.renewal_base, 'Existing revenue in the renewal')),
          ...stopped.map((r) => rec(r.ref_id, r.account, r.new_revenue, `Buyer replied: ${r.reply.label.toLowerCase()}`)),
          ...quota.excluded.filter((r) => r.reason !== 'lost').map((r) => rec(r.ref_id, r.account, r.new_revenue, r.why))] };
    },
    win_rate(d) {
      const inYear = d.closed_deals.filter((x) => x.close_date > d.year_ago && x.close_date <= d.as_of);
      const why = (x) => (x.duplicate_of ? `Duplicate of ${x.duplicate_of}` : x.type === 'renewal' ? `Renewal, ${x.result}` : null);
      const used = inYear.filter((x) => !why(x)), won = (xs) => xs.filter((x) => x.result === 'won').length;
      const row = (x, note) => rec(x.id, `${x.account}, ${x.name}`, x.amount, note);
      return { top: won(used), bottom: used.length, shortcut: [won(inYear), inYear.length],
        used: used.map((x) => row(x, x.result === 'won' ? 'Won' : 'Lost')), left_out: inYear.filter(why).map((x) => row(x, why(x))) };
    },
    nrr(d) {
      const had = d.customer_revenue.filter((c) => c.customer_since <= d.year_ago), unknown = (c) => c.today == null || c.year_ago == null;
      const used = had.filter((c) => !unknown(c)), k = (n) => '$' + Math.round(n / 1000) + 'K';
      return { top: sum(used, (c) => c.today), bottom: sum(used, (c) => c.year_ago),
        shortcut: [sum(d.customer_revenue, (c) => c.today || 0), sum(d.customer_revenue, (c) => c.year_ago || 0)],
        used: used.map((c) => rec(null, c.account, c.today, c.today === 0 ? `Left. Paid ${k(c.year_ago)}` : c.today === c.year_ago ? 'No change' : `${c.today > c.year_ago ? 'Up' : 'Down'} from ${k(c.year_ago)}`)),
        left_out: [...had.filter(unknown).map((c) => rec(null, c.account, null, 'Amount missing, so unknown')),
          ...d.customer_revenue.filter((c) => c.customer_since > d.year_ago).map((c) => rec(null, c.account, c.today, 'Joined in the last 12 months'))] };
    },
    buying_group_coverage(d, quota) {
      const live = quota.working.filter((r) => r.rate > 0 && r.roles_covered != null), rest = quota.working.filter((r) => !live.includes(r));
      const names = (r) => r.missing_roles.map((x) => x.replace(/_/g, ' ')).join(', ');
      return { top: sum(live, (r) => r.roles_covered), bottom: live.length * ROLES, shortcut: [live.filter((r) => r.roles_covered > 0).length, live.length],
        used: live.map((r) => rec(r.ref_id, r.account, null, `${r.roles_covered} of ${ROLES} roles${r.missing_roles.length ? `. Missing ${names(r)}` : ''}`)),
        left_out: rest.map((r) => rec(r.ref_id, r.account, null, r.rate === 0 ? `Buyer replied: ${r.reply.label.toLowerCase()}` : 'Contacts not loaded')) };
    },
  };

  const age = (s, asOf) => Math.round((Date.parse(asOf) - Date.parse(s.loaded_on)) / DAY);

  function metric(data, quota, def) {
    const c = CALC[def.id](data, quota);
    const sources = def.sources.map((id) => data.sources.find((s) => s.id === id)).map((s) => ({ name: s.name, loaded_on: s.loaded_on, stale: age(s, data.as_of) > s.max_age_days }));
    const old = sources.filter((s) => s.stale);
    const value = old.length ? null : ratio(c.top, c.bottom, def.unit);
    return { id: def.id, name: def.name, unit: def.unit, value, top: c.top, bottom: c.bottom,
      withheld: old.length ? `${old.map((s) => s.name).join(' and ')} data is too old to use.` : value === null ? 'There is nothing to divide by yet.' : null,
      shortcut: { value: ratio(c.shortcut[0], c.shortcut[1], def.unit), label: def.shortcut, why: def.shortcut_why },
      definition: def.definition, formula: def.formula, leaves_out: def.leaves_out, question: def.question, owner: def.owner, version: def.version,
      as_of: data.as_of, sources, used: c.used, left_out: c.left_out };
  }
  const metrics = (data, quota) => data.definitions.metrics.map((d) => metric(data, quota, d));

  // ---- questions
  // Words that carry no meaning of their own. Everything else must belong to the metric, or the engine stops.
  const FILLER = new Set(('a an the is are was be our my we us i you it its s of for to in on at and or me do does did have has can could please show tell give what whats how hows much many '
    + 'right now today current currently this that number figure metric rate calculated calculate defined definition define mean means work worked out').split(' '));
  const clean = (t) => ' ' + String(t).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim() + ' ';

  function read(defs, text) {
    let t = clean(text);
    const hits = [];
    for (const d of defs) {
      const p = d.phrases.slice().sort((a, b) => b.length - a.length).find((x) => t.includes(` ${x} `));
      if (p) { hits.push(d); t = t.replace(` ${p} `, ' '); }
    }
    if (hits.length === 1) for (const p of hits[0].periods || []) t = t.replace(` ${p} `, ' ');
    // "last quarter" and "last year" ask for another period, not for the words in them.
    const other = t.match(/ (last|next|previous|prior) (quarter|year|month|week) /);
    if (other) t = t.replace(other[0], ' ');
    const own = new Set(hits.length === 1 ? hits[0].words : []);
    const left = t.trim().split(' ').filter((w) => w && !FILLER.has(w) && !own.has(w));
    return { hits, unknown: other ? [`${other[1]} ${other[2]}`, ...left] : left, words: t };
  }

  function ask(data, quota, text) {
    const question = String(text || '').trim();
    if (!question) throw Object.assign(new Error('ask a question'), { status: 400 });
    if (question.length > 300) throw Object.assign(new Error('keep the question under 300 characters'), { status: 400 });
    const defs = data.definitions.metrics, { hits, unknown } = read(defs, question), names = defs.map((d) => d.name);
    const out = (status, message, extra) => ({ question, status, message, metric: null, options: [], ...extra });
    if (hits.length > 1) return out('which_one', 'That covers more than one number. Ask for one at a time, so each comes with its own records.', { options: hits.map((d) => d.name) });
    if (!hits.length) {
      const near = defs.filter((d) => d.name.toLowerCase().split(/[\s-]+/).some((w) => unknown.includes(w) && !['net', 'revenue', 'retention'].includes(w)));
      if (near.length > 1 && unknown.length === 1) return out('which_one', `There is more than one kind of ${unknown[0]}. Which do you mean?`, { options: near.map((d) => d.name) });
      return out('not_defined', 'No approved definition covers that, so there is no number to give.', { options: names });
    }
    const def = hits[0];
    if (unknown.length) return out('not_defined', `${def.name} is approved, but not for "${unknown.map((w) => (question.match(new RegExp(`\\b${w}\\b`, 'i')) || [w])[0]).join(' ')}". Here is the nearest approved question.`, { near: def.id, options: [def.name] });
    const m = metric(data, quota, def);
    return m.value === null ? out('withheld', m.withheld, { metric: m }) : out('answered', def.definition, { metric: m });
  }

  // ---- benchmark: pass `answers` to grade another assistant on the same questions
  function grade(data, quota, answers) {
    const rows = data.benchmark.questions.map((b) => {
      let got;
      if (answers) got = answers.find((a) => a.id === b.id) || { status: 'missing' };
      else { const a = ask(data, quota, b.ask); got = { status: a.status, metric: a.metric ? a.metric.id : a.near || null, value: a.metric ? a.metric.value : undefined }; }
      const tol = b.metric === 'pipeline_coverage' ? 0.005 : 0.05;
      const ok = got.status === b.status && (b.status !== 'answered' || (got.metric === b.metric && Math.abs(got.value - b.value) <= tol));
      return { ...b, got_status: got.status, got_value: got.value == null ? null : got.value, ok };
    });
    return { passed: rows.filter((r) => r.ok).length, total: rows.length, rows };
  }

  return { metrics, ask, grade };
});

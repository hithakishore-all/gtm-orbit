// GTM Orbit · Quota gap: the opening screen. Uses the helpers in app.js at call time.
const Gap = (() => {
  let data = null, picked = new Set(), replyKey = null;
  const usd = (n) => '$' + Math.round(n / 1000).toLocaleString('en-US') + 'K';
  const shortDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const pct = (n) => (n / Math.max(data.quota, data.closed) * 100).toFixed(2) + '%';
  const live = () => data.working.filter((r) => r.rate > 0);

  function show(view) {
    Gap.view = view;
    $('#gapView').hidden = view !== 'gap';
    $('#accountsView').hidden = view !== 'accounts';
    $('#contextView').hidden = view !== 'context';
    document.querySelectorAll('.views button').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    history.replaceState(null, '', view === 'accounts' ? '#' + (S.key || '') : '#' + view);
    window.scrollTo(0, 0);
  }
  async function load() {
    data = await api('/api/quota');
    picked = new Set(data.plan ? data.plan.deal_ids : live().map((r) => r.deal_id));
    render();
  }

  function bar() {
    const exp = Math.min(data.expected, data.gap);
    return `<div class="gap-bar" role="img" aria-label="${usd(data.closed)} closed, ${usd(data.expected)} expected from open deals, ${usd(data.uncovered)} with nothing behind it, out of a ${usd(data.quota)} quota">
        <span class="seg closed" style="width:${pct(data.closed)}"></span><span class="seg expected" style="width:${pct(exp)}"></span><span class="seg uncovered" style="width:${pct(data.uncovered)}"></span></div>
      <dl class="gap-key">
        <div><dt><i class="closed"></i>Closed</dt><dd>${usd(data.closed)}</dd></div>
        <div><dt><i class="expected"></i>Expected from open deals</dt><dd>${usd(data.expected)}</dd></div>
        <div><dt><i class="uncovered"></i>Nothing behind it yet</dt><dd>${usd(data.uncovered)}</dd></div>
      </dl>`;
  }

  const BRIEF = { none: 'Not started', running: 'In progress', waiting: 'Waiting for you', approved: 'Approved, not sent by Orbit', rejected: 'Rejected', no_contact: 'Stopped: no permitted contact' };
  const ACTION = { people: 'See who is missing', brief: 'Prepare brief', approve: 'Review brief', reply: 'Log reply', deal: 'Open account', review: 'Open account' };

  function row(r) {
    const people = r.missing_roles.length ? `Missing ${r.missing_roles.map((x) => ROLE[x].toLowerCase()).join(', ')}` : 'All four roles covered';
    const reply = r.reply ? `<q>${esc(r.reply.text)}</q><span class="outcome ${r.reply.outcome}">${esc(r.reply.label)}</span>` : 'None logged';
    const off = r.rate === 0;
    return `<li class="deal ${off ? 'off' : ''}">
      <label class="pick"><input type="checkbox" data-pick="${r.deal_id}" ${picked.has(r.deal_id) && !off ? 'checked' : ''} ${off ? 'disabled' : ''}><span class="sr">Include ${esc(r.account)} in my plan</span></label>
      <div class="deal-main">
        <h3>${esc(r.account)}</h3>
        <p class="deal-sub">${esc(r.deal.replace(/^.*? - /, ''))}, closes ${shortDate(r.close_date)}</p>
        <p class="move">${esc(r.next_move.text)}</p>
      </div>
      <div class="deal-money"><strong>${usd(r.new_revenue)}</strong>
        <span>${off ? `Now expected: $0` : `${usd(r.expected)} expected at ${Math.round(r.rate * 100)}%`}</span>
        ${r.is_renewal ? `<span>New revenue only. ${usd(r.renewal_base)} of this ${usd(r.amount)} renewal is existing.</span>` : ''}</div>
      <dl class="chain">
        <div class="${r.missing_roles.length ? 'todo' : 'ok'}"><dt>People</dt><dd>${people}</dd></div>
        <div class="${r.brief.state === 'approved' ? 'ok' : r.brief.state === 'none' ? '' : 'todo'}"><dt>Outreach brief</dt><dd>${BRIEF[r.brief.state]}</dd></div>
        <div class="${r.reply ? (off ? 'bad' : 'ok') : ''}"><dt>Buyer's reply</dt><dd>${reply}</dd></div>
      </dl>
      <div class="deal-actions"><button type="button" class="primary small" data-gap="${r.next_move.kind}" data-key="${r.account_key}">${ACTION[r.next_move.kind]}</button>
        ${r.next_move.kind === 'reply' ? '' : `<button type="button" class="ghost" data-gap="reply" data-key="${r.account_key}">Log reply</button>`}</div>
    </li>`;
  }

  function planText() {
    const rows = live().filter((r) => picked.has(r.deal_id)), total = rows.reduce((t, r) => t + r.new_revenue, 0), left = data.gap - total;
    if (!rows.length) return 'Tick the deals you plan to close this quarter.';
    const names = rows.length === 1 ? 'that deal closes' : rows.length === 2 ? 'both ticked deals close' : `all ${rows.length} ticked deals close`;
    return left > 0 ? `If ${names}, you add ${usd(total)} and still need ${usd(left)}.` : `If ${names}, you add ${usd(total)} and ${left < 0 ? `finish ${usd(-left)} over quota` : 'reach quota exactly'}.${rows.length > 1 ? ' Every one would have to close in full.' : ''}`;
  }
  function planSaved() {
    if (!data.plan) return 'Saving a plan records your choice. It never changes the gap.';
    const gone = data.plan.dropped.map((id) => (data.working.find((r) => r.deal_id === id) || {}).account).filter(Boolean);
    return `Plan saved: ${usd(data.plan.total)}. Your gap is still ${usd(data.gap)}, because only closed deals change it.${gone.length ? ` ${gone.join(', ')} dropped out after the buyer's reply.` : ''}`;
  }

  function render() {
    const d = data;
    const list = (items) => items.map((x) => `<li><b>${esc(x.account)}</b><span>${x.new_revenue != null ? usd(x.new_revenue) : 'Unknown'}</span><span>${esc(x.reason === 'next_quarter' ? `Closes ${shortDate(x.close_date)}, after the quarter ends.` : x.why)}</span></li>`).join('');
    $('#gapView').innerHTML = `
      <section class="gap-hero">
        <p class="gap-who">${esc(d.seller)}, ${esc(d.quarter)}</p>
        <h1>${d.gap ? `${usd(d.gap)} to go, ${d.days_left} days left` : 'Quota reached'}</h1>
        <p class="gap-lead">You've closed ${usd(d.closed)} of a ${usd(d.quota)} quota. That's ${d.attainment_pct}% of the number with ${d.quarter_gone_pct}% of the quarter gone.</p>
        ${bar()}
      </section>
      <section class="gap-work">
        <div class="gap-work-head"><h2>Work these today</h2><p class="sub">Open deals that can close by ${shortDate(d.quarter_end)}, most new revenue first. Expected amounts use illustrative stage rates.</p></div>
        <ol class="deals">${d.working.map(row).join('') || '<li class="empty">No open deal closes this quarter.</li>'}</ol>
        <div class="plan"><div><p id="planText">${planText()}</p><p class="sub" id="planSaved">${planSaved()}</p></div><button type="button" class="ghost" data-gap="save">Save plan</button></div>
      </section>
      <div class="gap-more">
        <details open><summary>Not counted this quarter (${d.excluded.length + d.unknown.length})</summary><ul class="notcounted">${list(d.excluded)}${list(d.unknown)}</ul></details>
        <details><summary>How this is worked out</summary>
          <ul class="how"><li><b>Gap</b> is quota minus deals closed in the CRM this quarter: ${usd(d.quota)} − ${usd(d.closed)} = ${usd(d.gap)}.</li>
            <li><b>Expected</b> multiplies each deal's new revenue by a rate for its stage. ${esc(d.stage_rates_note)}</li>
            <li><b>Only new revenue counts.</b> The same deals add up to ${usd(d.headline_pipeline)} if you include renewals of existing revenue and ignore buyer replies.</li>
            <li><b>Good news adds nothing.</b> Plans, approved briefs and positive replies don't move the number. A "no" or "not this quarter" lowers it.</li></ul>
          <table class="people"><thead><tr><th>Stage</th><th>Rate</th></tr></thead><tbody>${Object.entries(d.stage_rates).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${Math.round(v * 100)}%</td></tr>`).join('')}</tbody></table>
          <p class="sub">Records: ${[...d.closed_deals, ...d.working].map((x) => `<span class="mono">${esc(x.ref_id)}</span>`).join(', ')}</p></details>
      </div>`;
  }

  async function openAccount(key, tab) { S.tab = tab || 'signals'; show('accounts'); await selectAccount(key); }

  // returns true when the click belonged to this screen
  async function onClick(t) {
    if (t.dataset.view) { if (t.dataset.view === 'gap') await load(); if (t.dataset.view === 'context') await Context.load(); show(t.dataset.view); return true; }
    const kind = t.dataset.gap; if (!kind) return false;
    const key = t.dataset.key;
    if (kind === 'save') { data = await api('/api/quota/plan', { method: 'POST', body: { deal_ids: [...picked] } }); render(); toast('Plan saved. The gap has not changed.'); return true; }
    if (kind === 'reply') {
      replyKey = key; const f = $('#replyDialog form'); f.reset();
      $('#replyTitle').textContent = `Log the reply from ${data.working.find((r) => r.account_key === key).account}`;
      $('#replyDialog').showModal(); return true;
    }
    await openAccount(key, kind === 'people' ? 'buying' : 'signals');
    if (kind === 'brief') await runBrief();
    return true;
  }

  document.addEventListener('change', (e) => {
    const id = e.target.dataset && e.target.dataset.pick; if (!id) return;
    if (e.target.checked) picked.add(id); else picked.delete(id);
    $('#planText').textContent = planText();
  });
  document.addEventListener('DOMContentLoaded', () => {
    $('#replyDialog').addEventListener('close', async () => {
      const out = document.querySelector('input[name=outcome]:checked'), text = $('#replyText').value.trim();
      if ($('#replyDialog').returnValue !== 'ok' || !out || !text) return;
      const before = data.uncovered;
      try {
        data = await api('/api/quota/replies', { method: 'POST', body: { account: replyKey, outcome: out.value, text } });
        picked = new Set([...picked].filter((id) => live().some((r) => r.deal_id === id)));
        render();
        const diff = data.uncovered - before;
        toast(diff > 0 ? `Reply logged. ${usd(diff)} more of your gap is now uncovered.` : 'Reply logged. The gap has not changed.');
      } catch (err) { toast(err.message); }
      $('#replyDialog').returnValue = '';
    });
  });
  return { view: 'gap', show, load, onClick };
})();

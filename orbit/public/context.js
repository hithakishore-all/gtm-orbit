// GTM Orbit · Revenue context: four approved numbers, a question box that answers only from them, and its test set.
const Context = (() => {
  let data = null, answer = null, bench = null;
  const val = (v, unit) => (v == null ? 'Withheld' : unit === 'x' ? v.toFixed(2) + 'x' : v + '%');
  const usd = (n) => '$' + Math.round(n / 1000).toLocaleString('en-US') + 'K';
  const day = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const SAMPLES = ["What's our win rate?", 'What is net revenue retention?', "What's our win rate in EMEA?", "What's our coverage?"];
  const WORD = { answered: 'Answered', not_defined: 'No approved answer', which_one: 'Which one?', withheld: 'Withheld' };

  async function load() { data = await api('/api/context'); render(); }

  const parts = (m) => (m.unit === 'x' || m.id === 'nrr' ? `${usd(m.top)} / ${usd(m.bottom)}` : `${m.top} / ${m.bottom}`);
  const rows = (xs) => `<ul class="notcounted">${xs.map((r) => `<li><b>${esc(r.label)}</b><span>${r.amount == null ? '' : usd(r.amount)}</span><span>${esc(r.note)}${r.id ? ` <span class="mono">${esc(r.id)}</span>` : ''}</span></li>`).join('') || '<li><b>Nothing</b><span></span><span></span></li>'}</ul>`;

  const proof = (m, open) => `<details ${open ? 'open' : ''}><summary>Show the definition and records</summary>
      <p>${esc(m.definition)}</p><p class="ctx-formula mono">${esc(m.formula)}<br>${parts(m)} = ${val(m.value, m.unit)}</p>
      <p class="sub">Owner: ${esc(m.owner)}. Definition ${esc(m.version)}. Sources: ${m.sources.map((s) => `${esc(s.name)}, loaded ${day(s.loaded_on)}${s.stale ? ' (too old)' : ''}`).join('; ')}.</p>
      <h4>Counted (${m.used.length})</h4>${rows(m.used)}<h4>Left out (${m.left_out.length})</h4>${rows(m.left_out)}</details>`;

  const card = (m) => `<article class="ctx-card"><h3>${esc(m.name)}</h3><p class="sub">${esc(m.question)}</p>
      <div class="ctx-pair"><div><strong>${val(m.value, m.unit)}</strong><span>Approved</span></div><div class="quick"><strong>${val(m.shortcut.value, m.unit)}</strong><span>Quick math</span></div></div>
      <p>${m.withheld ? esc(m.withheld) : `Quick math uses ${esc(m.shortcut.label[0].toLowerCase() + m.shortcut.label.slice(1))}. ${esc(m.shortcut.why)}`}</p>${proof(m)}</article>`;

  function answerCard() {
    if (!answer) return '';
    const m = answer.metric;
    return `<div class="ctx-answer ${answer.status}" role="status"><p class="ctx-state">${WORD[answer.status]}</p>
      ${m && m.value != null ? `<p class="ctx-big">${esc(m.name)}: ${val(m.value, m.unit)}</p>` : ''}<p>${esc(answer.message)}</p>
      ${answer.options.length ? `<div class="ctx-chips">${answer.options.map((o) => `<button type="button" class="ghost" data-ask="What is our ${esc(o.toLowerCase())}?">${esc(o)}</button>`).join('')}</div>` : ''}
      ${m ? proof(m) : ''}</div>`;
  }

  const benchTable = () => `<p><b>${bench.passed} of ${bench.total} correct.</b> The expected answers are kept apart from the engine, and the numbers also match plain SQL.</p>
      <div class="ctx-bench"><table class="trail-table"><thead><tr><th>Question</th><th>Expected</th><th>Result</th></tr></thead><tbody>
      ${bench.rows.map((r) => `<tr><td>${esc(r.ask)}</td><td>${r.status === 'answered' ? val(r.value, r.metric === 'pipeline_coverage' ? 'x' : '%') : `${WORD[r.status]}${WORD[r.status].endsWith('?') ? '' : '.'} ${esc(r.why)}`}</td><td class="${r.ok ? 'ctx-pass' : 'ctx-fail'}">${r.ok ? 'Pass' : 'Fail'}</td></tr>`).join('')}</tbody></table></div>`;

  function render() {
    const nrr = data.metrics.find((m) => m.id === 'nrr');
    const typed = $('#ctxQ') ? $('#ctxQ').value : '';
    $('#contextView').innerHTML = `
      <section class="gap-hero"><p class="gap-who">Revenue context, as of ${day(data.as_of)}</p>
        <h1>${nrr.value == null ? 'One agreed meaning for every number' : `Is revenue retention ${Math.round(nrr.shortcut.value)}% or ${Math.round(nrr.value)}%?`}</h1>
        <p class="gap-lead">Both come from the same records. Only one matches the definition finance approved. Ask a question here and you get the approved number, with its records, or a plain "no approved answer".</p>
        <form class="ctx-ask" id="ctxForm"><label class="sr" for="ctxQ">Ask about a revenue number</label><input id="ctxQ" maxlength="300" autocomplete="off" placeholder="What's our win rate?"><button class="primary" type="submit">Ask</button></form>
        <div class="ctx-chips">${SAMPLES.map((s) => `<button type="button" class="ghost" data-ask="${esc(s)}">${esc(s)}</button>`).join('')}</div>
        <div id="ctxAnswer">${answerCard()}</div></section>
      <section><h2>The four approved numbers</h2><div class="ctx-grid">${data.metrics.map(card).join('')}</div></section>
      <section><h2>Does it know when not to answer?</h2><p class="sub">18 test questions: 8 have an answer, and 10 should be turned down or sent back.</p>
        <div id="ctxBench">${bench ? benchTable() : '<button type="button" class="primary" data-ctx="bench">Run the test questions</button>'}</div></section>`;
    $('#ctxQ').value = typed;
  }
  async function ask(q) { answer = await api('/api/context/ask', { method: 'POST', body: { question: q } }); $('#ctxQ').value = q; $('#ctxAnswer').innerHTML = answerCard(); }

  async function onClick(t) {
    if (t.dataset.ask) { await ask(t.dataset.ask); return true; }
    if (t.dataset.ctx === 'bench') { bench = await api('/api/context/benchmark'); $('#ctxBench').innerHTML = benchTable(); return true; }
    return false;
  }
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'ctxForm') return;
    e.preventDefault(); const q = $('#ctxQ').value.trim(); if (q) ask(q).catch((err) => toast(err.message));
  });
  return { load: async () => { answer = null; await load(); }, onClick };
})();

// Quota Gap rules, then the same workflow through the real server offline.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const Q = require('../lib/quota');
const ui = require('../lib/slack-blocks');
const root = path.join(__dirname, '..', '..');
const input = JSON.parse(fs.readFileSync(path.join(root, 'orbit/mock/quota.json'), 'utf8'));
const queue = JSON.parse(fs.readFileSync(path.join(root, 'orbit/mock/fixtures.json'), 'utf8')).queue;
const view = (events = [], data = input, flows = []) => Q.compute(data, { queue, flows, events });
const reply = (account_key, outcome) => ({ kind: 'reply', account_key, outcome, text: 'words', ts: 't' });
const edit = (fn) => { const d = structuredClone(input); fn(d); return d; };
const money = (v) => [v.closed, v.gap, v.open_total, v.expected, v.uncovered];

test('the demo numbers add up', () => {
  const v = view();
  assert.deepEqual(money(v), [120000, 480000, 565000, 237000, 243000]);
  assert.equal(v.closed + v.expected + v.uncovered, v.quota);
  assert.equal(v.days_left, 69);
  assert.deepEqual(v.working.map((r) => r.account_key), ['GTM-0009', 'GTM-0001', 'GTM-0004']);
});
test('a renewal counts only its growth', () => {
  const h = view().working.find((r) => r.account_key === 'GTM-0004');
  assert.equal(h.amount, 520000); assert.equal(h.new_revenue, 40000);
  const shrink = view([], edit((d) => { d.deals.find((x) => x.account_key === 'GTM-0004').amount = 400000; }));
  assert.equal(shrink.working.find((r) => r.account_key === 'GTM-0004').new_revenue, 0, 'a smaller renewal never counts as negative or positive new revenue');
});
test('next-quarter, lost, overdue and unknown-stage deals are listed, not counted', () => {
  const why = Object.fromEntries(view().excluded.map((x) => [x.account_key, x.reason]));
  assert.equal(why['GTM-0002'], 'next_quarter'); assert.equal(why['GTM-0008'], 'lost');
  const v = view([], edit((d) => { d.deals[0].close_date = '2026-10-01'; d.deals.find((x) => x.account_key === 'GTM-0009').stage = 'Made Up'; }));
  assert.deepEqual(v.excluded.filter((x) => ['overdue', 'unknown_stage'].includes(x.reason)).length, 2);
});
test('accounts with no open deal are unknown, never zero, and appear once', () => {
  const v = view();
  assert.deepEqual(v.unknown.map((u) => u.account_key).sort(), ['GTM-0003', 'GTM-0005']);
  assert.ok(v.unknown.every((u) => !('new_revenue' in u)));
  const all = [...v.working, ...v.excluded, ...v.unknown].map((x) => x.account_key);
  assert.equal(new Set(all).size, 10); assert.equal(all.length, 10);
});
test('good news changes no money: plan, approved brief and positive reply', () => {
  const base = money(view());
  const flows = [{ ACCOUNT_KEY: 'GTM-0009', STATE: 'approved', FLOW_ID: 'f1' }];
  const v = view([{ kind: 'plan', deal_ids: ['GTM-0009-1'], ts: 't' }, reply('GTM-0009', 'forward')], input, flows);
  assert.deepEqual(money(v), base);
  assert.equal(v.plan.total, 340000); assert.equal(v.plan.left, 140000);
});
test('bad news takes the deal out of expected revenue and out of the plan', () => {
  for (const outcome of ['no', 'later']) {
    const v = view([{ kind: 'plan', deal_ids: ['GTM-0009-1', 'GTM-0001-1'], ts: 't' }, reply('GTM-0009', outcome)]);
    assert.equal(v.gap, 480000); assert.equal(v.expected, 67000); assert.equal(v.uncovered, 413000);
    assert.deepEqual(v.plan.deal_ids, ['GTM-0001-1']); assert.deepEqual(v.plan.dropped, ['GTM-0009-1']);
    assert.equal(v.working.at(-1).account_key, 'GTM-0009'); assert.equal(v.working.at(-1).next_move.kind, 'review');
  }
  assert.deepEqual(money(view([reply('GTM-0009', 'no'), reply('GTM-0009', 'forward')])), money(view()), 'a correction restores the CRM stage rate, never more');
});
test('only a closed deal shrinks the gap; over quota shows zero left', () => {
  const won = { id: 'x', account: 'X', name: 'X', amount: 1, new_revenue: 340000, close_date: '2026-10-22', ref_id: 'r' };
  assert.equal(view([], edit((d) => d.closed.push(won))).gap, 140000);
  const over = view([], edit((d) => d.closed.push({ ...won, new_revenue: 900000 })));
  assert.equal(over.gap, 0); assert.equal(over.uncovered, 0);
  assert.equal(view([], edit((d) => d.closed.push({ ...won, close_date: '2026-09-30' }))).gap, 480000, 'last quarter does not count');
});
test('the next move follows the chain', () => {
  const move = (flows, events) => view(events, input, flows).working.find((r) => r.account_key === 'GTM-0009').next_move.kind;
  const f = (STATE) => [{ ACCOUNT_KEY: 'GTM-0009', STATE, FLOW_ID: 'f' }];
  assert.equal(move([], []), 'brief'); assert.equal(move(f('awaiting_ae'), []), 'approve'); assert.equal(move(f('approved'), []), 'reply');
  assert.equal(move(f('approved'), [reply('GTM-0009', 'forward')]), 'deal');
  assert.equal(view().working.find((r) => r.account_key === 'GTM-0001').next_move.kind, 'people');
});
test('Slack card shows the same numbers within Slack limits', () => {
  const m = ui.gapMessage(view([reply('GTM-0009', 'no')])); const s = JSON.stringify(m);
  assert.match(s, /\$480K to go, 69 days left/); assert.match(s, /\$413K has nothing behind it/); assert.match(s, /Said no/);
  assert.ok(m.blocks.length <= 50); assert.match(JSON.stringify(ui.helpMessage()), /orbit gap/);
});

// ---- through the server
let proc, base;
before(async () => {
  const env = { ...process.env, ORBIT_MOCK: '1', ORBIT_PORT: '0', SLACK_BOT_TOKEN: '', SLACK_APP_TOKEN: '', QUOTA_DATABASE_URL: '' };
  proc = spawn(process.execPath, [path.join(root, 'orbit/server.js')], { env });
  base = await new Promise((ok, no) => { let o = ''; const f = (b) => { o += b; const m = o.match(/localhost:(\d+)/); if (m) ok('http://127.0.0.1:' + m[1]); }; proc.stdout.on('data', f); proc.stderr.on('data', f); proc.on('exit', () => no(new Error(o))); });
});
after(() => proc && proc.kill('SIGTERM'));
const call = async (p, body) => { const r = await fetch(base + p, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };

test('API: plan, reply, events, errors and reset', async () => {
  assert.equal((await call('/api/status')).j.quota, 'offline');
  assert.equal((await call('/api/quota')).j.gap, 480000);
  assert.equal((await call('/api/quota/plan', { deal_ids: ['GTM-0001-1', 'GTM-0001-1'] })).j.plan.total, 185000, 'duplicates count once');
  const no = await call('/api/quota/replies', { account: 'GTM-0009', outcome: 'no', text: 'We signed with someone else.' });
  assert.equal(no.j.uncovered, 413000);
  assert.equal((await call('/api/quota/events')).j.length, 2);
  for (const [p, b] of [['plan', {}], ['plan', { deal_ids: ['nope'] }], ['plan', { deal_ids: ['GTM-0002-1'] }], ['plan', { deal_ids: ['GTM-0009-1'] }],
    ['replies', { account: 'GTM-0009', outcome: 'toString', text: 'x' }], ['replies', { account: 'GTM-0009', outcome: 'no', text: ' ' }], ['replies', { account: 'GTM-9999', outcome: 'no', text: 'x' }]]) {
    assert.equal((await call('/api/quota/' + p, b)).status, 400, JSON.stringify(b));
  }
  await call('/api/reset', {});
  const v = (await call('/api/quota')).j; assert.equal(v.plan, null); assert.equal(v.uncovered, 243000);
});

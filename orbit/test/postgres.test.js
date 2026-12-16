// Runs only when TEST_DATABASE_URL points at a THROWAWAY Postgres database: it drops and recreates the quota_gap schema.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const path = require('node:path');
const url = process.env.TEST_DATABASE_URL;
const root = path.join(__dirname, '..', '..');

test('Postgres: same numbers as offline, least privilege, plan and reply survive a restart', { skip: !url && 'set TEST_DATABASE_URL to run' }, async () => {
  const { Client } = require('pg');
  const db = new Client({ connectionString: url }); await db.connect();
  await db.query('DROP SCHEMA IF EXISTS quota_gap CASCADE');
  const setup = () => execFileSync(process.execPath, [path.join(root, 'scripts/quota_db_setup.js'), '--app-role'], { env: { ...process.env, QUOTA_ADMIN_DATABASE_URL: url }, encoding: 'utf8' });
  assert.match(setup(), /gap 480000, uncovered 243000/);

  await db.query('SET ROLE orbit_quota_app');
  for (const sql of ["UPDATE quota_gap.config SET data = data", 'DELETE FROM quota_gap.open_deal', 'DELETE FROM quota_gap.event', "UPDATE quota_gap.event SET actor = 'x'", "INSERT INTO quota_gap.closed_deal VALUES (99, '{}')"]) {
    await assert.rejects(db.query(sql), /permission denied/, sql);
  }
  await assert.rejects(db.query("INSERT INTO quota_gap.event (kind, account_key, data, actor) VALUES ('reply', 'GTM-0009', '{}', 'x')"), /check constraint/);
  await db.query('RESET ROLE');

  const app = new URL(url); app.searchParams.set('options', '-c role=orbit_quota_app');   // the app runs with the app role's rights
  const start = () => new Promise((ok, no) => {
    const p = spawn(process.execPath, [path.join(root, 'orbit/server.js'), '--offline'], { env: { ...process.env, ORBIT_PORT: '0', SLACK_BOT_TOKEN: '', SLACK_APP_TOKEN: '', QUOTA_DATABASE_URL: app.href } });
    let o = ''; const f = (b) => { o += b; const m = o.match(/localhost:(\d+)/); if (m) ok({ p, o, base: 'http://127.0.0.1:' + m[1] }); }; p.stdout.on('data', f); p.stderr.on('data', f); p.on('exit', () => no(new Error(o)));
  });
  const call = async (s, p, body) => (await fetch(s.base + p, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const stop = (s) => new Promise((r) => { s.p.on('exit', r); s.p.kill('SIGTERM'); });

  let s = await start();
  assert.match(s.o, /Quota Gap:\s+Postgres/);
  const live = await call(s, '/api/quota');
  const Q = require('../lib/quota'), queue = require('../mock/fixtures.json').queue;
  assert.deepEqual(live, JSON.parse(JSON.stringify(Q.compute(require('../mock/quota.json'), { queue, flows: [], events: [] }))), 'Postgres equals offline');
  await call(s, '/api/quota/plan', { deal_ids: ['GTM-0009-1', 'GTM-0001-1'] });
  await call(s, '/api/quota/replies', { account: 'GTM-0009', outcome: 'no', text: "We don't have budget." });
  await stop(s);
  setup();                                  // re-running setup keeps plans and replies
  s = await start();
  const again = await call(s, '/api/quota');
  assert.equal(again.uncovered, 413000); assert.deepEqual(again.plan.dropped, ['GTM-0009-1']);
  await call(s, '/api/reset', {});
  assert.equal((await call(s, '/api/quota')).uncovered, 243000);
  assert.equal((await db.query('SELECT count(*)::int n FROM quota_gap.event')).rows[0].n, 3, 'history is kept after a reset');
  await stop(s);
  await db.query('DROP SCHEMA quota_gap CASCADE'); await db.end();
});

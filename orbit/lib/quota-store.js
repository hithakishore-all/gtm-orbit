// Where quota inputs and decisions live.
//   offline   orbit/mock/quota.json, with plans and replies kept in memory
//   postgres  the quota_gap schema, when QUOTA_DATABASE_URL is set (see docs/SETUP_POSTGRES.md)
// Independent of the account store, so Quota Gap can run on Postgres while the accounts stay offline.
const fs = require('fs');
const path = require('path');

function offline() {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mock', 'quota.json'), 'utf8'));
  let events = [];
  return {
    mode: 'offline',
    async init() {},
    async input() { return data; },
    async events() { return events.slice(); },
    async add(e, actor) { events.push({ ...e, actor, ts: new Date().toISOString() }); },
    async reset() { events = []; },
    async close() {},
  };
}

function postgres(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 4 });
  pool.on('error', (e) => console.error('[quota] Postgres connection lost:', e.message));
  const list = async (view) => (await pool.query(`SELECT data FROM quota_gap.${view} ORDER BY ord`)).rows.map((r) => r.data);
  return {
    mode: 'postgres',
    async init() {
      const r = await pool.query('SELECT count(*)::int AS n FROM quota_gap.config');
      if (!r.rows[0].n) throw new Error('quota_gap.config is empty. Run: npm run quota:setup');
    },
    async input() {
      const [cfg, closed, deals] = await Promise.all([
        pool.query('SELECT data FROM quota_gap.config WHERE id = 1'), list('closed_deal'), list('open_deal')]);
      return { config: cfg.rows[0].data, closed, deals };
    },
    async events() {
      const { rows } = await pool.query('SELECT kind, account_key, data, actor, ts FROM quota_gap.current_event_v ORDER BY id');
      return rows.map((r) => ({ ...r.data, kind: r.kind, account_key: r.account_key || undefined, actor: r.actor, ts: r.ts.toISOString() }));
    },
    async add(e, actor) {
      const { kind, account_key, ...data } = e;
      await pool.query('INSERT INTO quota_gap.event (kind, account_key, data, actor) VALUES ($1, $2, $3, $4)',
        [kind, account_key || null, JSON.stringify(data), actor]);
    },
    // Append-only: a reset is one more row, and the view reads only what came after it.
    async reset() { await pool.query("INSERT INTO quota_gap.event (kind, actor) VALUES ('reset', 'web:ae')"); },
    async close() { await pool.end(); },
  };
}

module.exports = process.env.QUOTA_DATABASE_URL ? postgres(process.env.QUOTA_DATABASE_URL) : offline();

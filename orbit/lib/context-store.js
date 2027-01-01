// Where the Revenue Context Engine's definitions and records live.
//   offline   orbit/mock/context.json
//   postgres  the revenue_context schema, in the same database as Quota Gap (QUOTA_DATABASE_URL)
const fs = require('fs');
const path = require('path');

function offline() {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mock', 'context.json'), 'utf8'));
  return { mode: 'offline', async init() {}, async input() { return data; }, async close() {} };
}

function postgres(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 2 });
  pool.on('error', (e) => console.error('[context] Postgres connection lost:', e.message));
  const rows = async (sql) => (await pool.query(sql)).rows;
  return {
    mode: 'postgres',
    async init() {
      const [r] = await rows("SELECT to_regclass('revenue_context.config') IS NOT NULL AS ok");
      if (!r.ok) throw new Error('the revenue_context tables are missing. Run: npm run quota:setup -- --app-role');
      if (!(await rows('SELECT 1 FROM revenue_context.config')).length) throw new Error('revenue_context.config is empty. Run: npm run quota:setup -- --app-role');
    },
    async input() {
      const [[c], defs, bench, sources, closed_deals, customer_revenue] = await Promise.all([
        rows('SELECT as_of::text, year_ago::text, definitions_meta, benchmark_meta FROM revenue_context.config WHERE id = 1'),
        rows('SELECT data FROM revenue_context.definition ORDER BY ord'),
        rows('SELECT data FROM revenue_context.benchmark ORDER BY id'),
        rows('SELECT id, name, loaded_on::text, max_age_days FROM revenue_context.source ORDER BY ord'),
        rows('SELECT id, account, name, type, result, amount, close_date::text, duplicate_of FROM revenue_context.closed_deal ORDER BY id'),
        rows('SELECT account, customer_since::text, year_ago, today FROM revenue_context.customer_revenue ORDER BY ord')]);
      return { as_of: c.as_of, year_ago: c.year_ago, definitions: { ...c.definitions_meta, metrics: defs.map((d) => d.data) },
        benchmark: { ...c.benchmark_meta, questions: bench.map((b) => b.data) }, sources, closed_deals, customer_revenue };
    },
    async close() { await pool.end(); },
  };
}

module.exports = process.env.QUOTA_DATABASE_URL ? postgres(process.env.QUOTA_DATABASE_URL) : offline();

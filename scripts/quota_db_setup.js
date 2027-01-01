// Creates the quota_gap and revenue_context schemas, views and demo data in Postgres.   cd orbit && npm run quota:setup [-- --app-role]
// Uses QUOTA_ADMIN_DATABASE_URL (the owner). The app itself uses QUOTA_DATABASE_URL.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const dep = (m) => require(require.resolve(m, { paths: [path.join(root, 'orbit')] }));
dep('dotenv').config({ path: path.join(root, '.env'), quiet: true });

(async () => {
  const url = process.env.QUOTA_ADMIN_DATABASE_URL;
  if (!url) { console.error('QUOTA_ADMIN_DATABASE_URL is empty in .env (see docs/SETUP_POSTGRES.md, step 2)'); process.exit(1); }
  const files = ['01_schema.sql', '02_views.sql', '03_seed.sql', '06_context_schema.sql', '07_context_views.sql', '08_context_seed.sql'];
  if (process.argv.includes('--app-role')) files.push('04_app_role.sql', '09_context_role.sql');
  const db = new (dep('pg').Client)({ connectionString: url });
  try {
    await db.connect();
    for (const f of files) { await db.query(fs.readFileSync(path.join(root, 'postgres', f), 'utf8')); console.log('ran  postgres/' + f); }
    const g = (await db.query('SELECT * FROM quota_gap.gap_v')).rows[0];
    console.log(`ok   quota ${g.quota}, closed ${g.closed}, gap ${g.gap}, uncovered ${g.uncovered}`);
    for (const m of (await db.query('SELECT * FROM revenue_context.metric_v')).rows) console.log(`ok   ${m.id} ${m.value} (${m.top} / ${m.bottom})`);
  } catch (e) { console.error('Setup failed: ' + e.message); process.exitCode = 1; } finally { await db.end().catch(() => {}); }
})();

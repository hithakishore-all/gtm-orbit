# Quota Gap and revenue context on Postgres

Optional. Without it, Quota Gap uses the offline data in `orbit/mock/quota.json` and forgets plans and replies when you
restart. With it, they are kept. Accounts and briefs still come from the offline snapshot or Snowflake.

You need any Postgres 14 or newer. [Neon](https://neon.com) and [Supabase](https://supabase.com) are hosted options;
[Postgres.app](https://postgresapp.com) runs on a Mac.

## Steps

1. **Create an empty database** and copy its owner connection string. Keep `?sslmode=require` for hosted databases.
2. **Add it to `.env`** in the project root (copy `.env.example` first) as `QUOTA_ADMIN_DATABASE_URL`.
3. **Create the tables, demo data and app login:**

   ```bash
   cd orbit
   npm ci
   npm run quota:setup -- --app-role
   ```

   It should end with `ok   quota 600000, closed 120000, gap 480000, uncovered 243000`, followed by the four revenue context numbers.
4. **Set the app login's password yourself** (the script never sees it):

   ```bash
   psql "<owner connection string>" -c "\password orbit_quota_app"
   ```
5. **Add the app's connection string** to `.env` as `QUOTA_DATABASE_URL`, with the user `orbit_quota_app`.
6. **Start Orbit** with `npm run offline`. The terminal prints `Quota Gap:    Postgres`.

## What the app login can do

It can read the quota, deals and history, and add plans, replies and resets. It can't change the quota, change a deal, or
edit or delete history. It can read revenue context definitions and records, and change none of them. **Reset demo runs** adds a reset row; earlier rows stay.

## Use your own numbers

Edit `CONFIG` in `data/generate_quota.py` (quota, dates and stage rates), run `python3 data/generate_quota.py`, then run
`npm run quota:setup` again. Saved plans and replies are kept.

## Check and remove

`psql "<owner string>" -f postgres/05_checks.sql` prints the gap and the three deals that count.
To remove everything: `DROP SCHEMA revenue_context CASCADE; DROP SCHEMA quota_gap CASCADE; DROP ROLE orbit_quota_app;`

| Symptom | Fix |
| --- | --- |
| `QUOTA_ADMIN_DATABASE_URL is empty` | Step 2 |
| `quota_gap.config is empty` or `relation does not exist` | Step 3 |
| `password authentication failed` | Step 4, then check step 5 |
| `the revenue_context tables are missing` | Run step 3 again. Plans and replies are kept |
| `permission denied for schema quota_gap` | Run step 3 with `-- --app-role` |

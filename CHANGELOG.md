# Changelog

## 1.2.0 (2027-01-01)

- **Revenue Context Engine**, a new screen: pipeline coverage, win rate, net revenue retention and buying-group coverage,
  each with one approved definition, the records behind it and what was left out.
- Ask a question and get the approved number, or a plain "no approved answer". Any word the engine doesn't understand stops it.
- 18 benchmark questions with expected answers, 10 of which should be turned down or sent back. `npm run benchmark` runs them,
  and `--answers` grades another assistant on the same set.
- Postgres: a `revenue_context` schema with the four metrics as SQL views, read-only for the app login. **If you already use
  Postgres for Quota Gap, run `npm run quota:setup -- --app-role` again.** Saved plans and replies are kept.

## 1.1.0 (2026-12-16)

- **Quota gap**, the new opening screen: what is left to close, the open deals that count, who is missing, the outreach
  brief and the buyer's reply.
- Save a plan and log buyer replies. Only closed deals shrink the gap; a "no" or "not this quarter" takes the deal out of
  expected revenue.
- Slack: `/orbit gap`.
- Optional Postgres storage for quota data, plans and replies, with a limited app login (`npm run quota:setup`).
- Version 2 walkthrough video with chapters (`watch.html`), next to the original version 1 video.
- Fixed: switching accounts no longer shows the previous account's finished steps.
- Added the missing `.gitignore` and `.env.example`, and corrected the download steps and license notices.

## 1.0.0 (2026-10-29)

First public release.

- Web console: ranked queue with freshness, signals, buying group, score inputs, brief with cited claims,
  edit/approve/reject, audit trail, demo reset.
- Slack bot: `/orbit` queue, account, contacts, brief, reset and help; mentions; approve, edit and reject in
  Slack; audit trail in thread.
- Snowflake: `GTM_DEMO` database, governed `ACCOUNT_CONTEXT_V`, Discover → Research → Compose → Validate flow
  with up to 2 validator retries, owner check, idempotent actions, full audit trail.
- Offline mode that replays the deployed flow, with no accounts needed.
- Sample Salesforce records for Snowflake, so a Salesforce org is optional.
- Configuration checks with clear messages, `/api/health`, clean shutdown, end-to-end smoke test.

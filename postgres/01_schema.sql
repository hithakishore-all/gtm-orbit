-- GTM Orbit · Quota Gap on Postgres 14+. Safe to re-run: existing plans and replies are kept.
CREATE SCHEMA IF NOT EXISTS quota_gap;

-- Inputs, owned by revenue operations. The app can read these and never change them.
CREATE TABLE IF NOT EXISTS quota_gap.config (
  id   int PRIMARY KEY CHECK (id = 1),
  data jsonb NOT NULL CHECK ((data->>'quota')::numeric > 0)
);
CREATE TABLE IF NOT EXISTS quota_gap.closed_deal (ord int PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS quota_gap.open_deal   (ord int PRIMARY KEY, data jsonb NOT NULL);

-- Plans, buyer replies and resets. Append-only: rows are added, never edited or deleted.
CREATE TABLE IF NOT EXISTS quota_gap.event (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ts          timestamptz NOT NULL DEFAULT now(),
  kind        text  NOT NULL CHECK (kind IN ('plan', 'reply', 'reset')),
  account_key text,
  data        jsonb NOT NULL DEFAULT '{}',
  actor       text  NOT NULL,
  CHECK (kind <> 'reply' OR (account_key IS NOT NULL
         AND COALESCE(data->>'outcome', '') IN ('forward', 'later', 'no') AND length(COALESCE(data->>'text', '')) > 0)),
  CHECK (kind <> 'plan' OR COALESCE(jsonb_typeof(data->'deal_ids'), '') = 'array')
);

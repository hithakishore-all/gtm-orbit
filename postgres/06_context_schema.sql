-- GTM Orbit · Revenue Context Engine on Postgres 14+. Safe to re-run. Needs the quota_gap schema (01 and 02).
CREATE SCHEMA IF NOT EXISTS revenue_context;

CREATE TABLE IF NOT EXISTS revenue_context.config (
  id int PRIMARY KEY CHECK (id = 1), as_of date NOT NULL, year_ago date NOT NULL CHECK (year_ago < as_of),
  definitions_meta jsonb NOT NULL, benchmark_meta jsonb NOT NULL
);
-- What each number means, and the questions that test it. Owned by revenue operations and finance.
CREATE TABLE IF NOT EXISTS revenue_context.definition (ord int PRIMARY KEY, id text UNIQUE NOT NULL, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS revenue_context.benchmark  (id text PRIMARY KEY, data jsonb NOT NULL);
-- When each source was last loaded. Numbers from a source older than max_age_days are withheld.
CREATE TABLE IF NOT EXISTS revenue_context.source (
  ord int PRIMARY KEY, id text UNIQUE NOT NULL, name text NOT NULL, loaded_on date NOT NULL, max_age_days int NOT NULL CHECK (max_age_days >= 0)
);
CREATE TABLE IF NOT EXISTS revenue_context.closed_deal (
  id text PRIMARY KEY, account text NOT NULL, name text NOT NULL,
  type text NOT NULL CHECK (type IN ('new', 'expansion', 'renewal')), result text NOT NULL CHECK (result IN ('won', 'lost')),
  amount int NOT NULL CHECK (amount >= 0), close_date date NOT NULL, duplicate_of text
);
-- NULL means the amount is missing. It is never read as zero; a customer who left has 0.
CREATE TABLE IF NOT EXISTS revenue_context.customer_revenue (
  ord int PRIMARY KEY, account text UNIQUE NOT NULL, customer_since date NOT NULL, year_ago int CHECK (year_ago >= 0), today int CHECK (today >= 0)
);
CREATE TABLE IF NOT EXISTS revenue_context.buying_group (
  account_key text PRIMARY KEY, roles_covered int NOT NULL, roles_total int NOT NULL CHECK (roles_total > 0 AND roles_covered BETWEEN 0 AND roles_total)
);

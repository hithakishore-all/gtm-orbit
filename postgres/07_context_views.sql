-- The four governed metrics as plain SQL. orbit/lib/context.js gives the same numbers; test/postgres.test.js compares them.

-- Open deals that can close this quarter and that the buyer hasn't stopped.
CREATE OR REPLACE VIEW revenue_context.live_deal_v AS
SELECT d.account_key, d.account, d.amount, d.new_revenue
FROM quota_gap.deal_v d
LEFT JOIN LATERAL (SELECT e.data->>'outcome' AS outcome FROM quota_gap.current_event_v e
                    WHERE e.kind = 'reply' AND e.account_key = d.account_key ORDER BY e.id DESC LIMIT 1) r ON true
WHERE d.in_quarter AND d.stage_rate IS NOT NULL AND COALESCE(r.outcome, 'forward') = 'forward';

CREATE OR REPLACE VIEW revenue_context.pipeline_coverage_v AS
SELECT (SELECT COALESCE(sum(new_revenue), 0) FROM revenue_context.live_deal_v) AS top, g.gap AS bottom FROM quota_gap.gap_v g;

CREATE OR REPLACE VIEW revenue_context.win_rate_v AS
SELECT count(*) FILTER (WHERE d.result = 'won') AS top, count(*) AS bottom
FROM revenue_context.closed_deal d CROSS JOIN revenue_context.config c
WHERE d.type <> 'renewal' AND d.duplicate_of IS NULL AND d.close_date > c.year_ago AND d.close_date <= c.as_of;

CREATE OR REPLACE VIEW revenue_context.nrr_v AS
SELECT sum(r.today) AS top, sum(r.year_ago) AS bottom
FROM revenue_context.customer_revenue r CROSS JOIN revenue_context.config c
WHERE r.customer_since <= c.year_ago AND r.today IS NOT NULL AND r.year_ago IS NOT NULL;

CREATE OR REPLACE VIEW revenue_context.buying_group_coverage_v AS
SELECT COALESCE(sum(b.roles_covered), 0) AS top, COALESCE(sum(b.roles_total), 0) AS bottom
FROM revenue_context.live_deal_v d JOIN revenue_context.buying_group b USING (account_key);

CREATE OR REPLACE VIEW revenue_context.metric_v AS
SELECT 'pipeline_coverage' AS id, top, bottom, round(top::numeric / NULLIF(bottom, 0), 2) AS value FROM revenue_context.pipeline_coverage_v
UNION ALL SELECT 'win_rate', top, bottom, round(100 * top::numeric / NULLIF(bottom, 0), 1) FROM revenue_context.win_rate_v
UNION ALL SELECT 'nrr', top, bottom, round(100 * top::numeric / NULLIF(bottom, 0), 1) FROM revenue_context.nrr_v
UNION ALL SELECT 'buying_group_coverage', top, bottom, round(100 * top::numeric / NULLIF(bottom, 0), 1) FROM revenue_context.buying_group_coverage_v;

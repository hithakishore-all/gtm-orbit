-- Events since the last reset: what the engine reads.
CREATE OR REPLACE VIEW quota_gap.current_event_v AS
SELECT id, ts, kind, account_key, data, actor
FROM quota_gap.event
WHERE kind <> 'reset'
  AND id > COALESCE((SELECT max(id) FROM quota_gap.event WHERE kind = 'reset'), 0);

-- New revenue per open deal, for checks and reporting. The app's engine is the source of the on-screen numbers.
CREATE OR REPLACE VIEW quota_gap.deal_v AS
SELECT d.ord, d.data->>'account_key' AS account_key, d.data->>'account' AS account, d.data->>'name' AS deal,
       d.data->>'stage' AS stage, (d.data->>'close_date')::date AS close_date,
       (d.data->>'amount')::numeric AS amount,
       GREATEST(0, (d.data->>'amount')::numeric - COALESCE((d.data->>'renewal_base')::numeric, 0)) AS new_revenue,
       (c.data->'stage_rates'->>(d.data->>'stage'))::numeric AS stage_rate,
       (d.data->>'close_date')::date BETWEEN (c.data->>'as_of')::date AND (c.data->>'quarter_end')::date
         AND d.data->>'stage' <> 'Closed Lost' AS in_quarter,
       d.data->>'ref_id' AS ref_id
FROM quota_gap.open_deal d CROSS JOIN quota_gap.config c;

CREATE OR REPLACE VIEW quota_gap.gap_v AS
SELECT (c.data->>'quota')::numeric AS quota, cw.closed, GREATEST(0, (c.data->>'quota')::numeric - cw.closed) AS gap,
       p.open_total, p.expected, GREATEST(0, (c.data->>'quota')::numeric - cw.closed - p.expected) AS uncovered
FROM quota_gap.config c
CROSS JOIN (SELECT COALESCE(sum((x.data->>'new_revenue')::numeric), 0) AS closed
              FROM quota_gap.closed_deal x CROSS JOIN quota_gap.config k
             WHERE (x.data->>'close_date')::date BETWEEN (k.data->>'quarter_start')::date AND (k.data->>'as_of')::date) cw
CROSS JOIN (SELECT COALESCE(sum(new_revenue), 0) AS open_total, COALESCE(round(sum(new_revenue * stage_rate)), 0) AS expected
              FROM quota_gap.deal_v WHERE in_quarter) p;

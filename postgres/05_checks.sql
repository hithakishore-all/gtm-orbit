-- Expected for the demo data: 600000 | 120000 | 480000 | 565000 | 237000 | 243000
SELECT quota, closed, gap, open_total, expected, uncovered FROM quota_gap.gap_v;
-- Expected: 3 rows (Northstar 185000, Harborline 40000, Brightwater 340000)
SELECT account, deal, amount, new_revenue, stage_rate, close_date, ref_id FROM quota_gap.deal_v WHERE in_quarter ORDER BY ord;

-- The app login reads the Revenue Context Engine and can't change a definition, a record or a benchmark answer.
GRANT USAGE ON SCHEMA revenue_context TO orbit_quota_app;
GRANT SELECT ON ALL TABLES IN SCHEMA revenue_context TO orbit_quota_app;

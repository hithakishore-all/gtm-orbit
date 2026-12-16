-- The login the app uses. It reads inputs and adds events. It cannot change quota, deals or history.
-- Created without a password; set one yourself:  psql "<owner string>" -c "\password orbit_quota_app"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orbit_quota_app') THEN CREATE ROLE orbit_quota_app LOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA quota_gap TO orbit_quota_app;
GRANT SELECT ON ALL TABLES IN SCHEMA quota_gap TO orbit_quota_app;
GRANT INSERT ON quota_gap.event TO orbit_quota_app;

-- =====================================================================
-- 005: explicit privileges for the server-side role (Edge Functions, backups).
-- Needed on projects where "Grant API access to new tables automatically" is OFF.
-- On projects where it is ON (production) these grants already exist → no-op.
-- ADDITIVE ONLY. No data is read, changed or deleted. Safe to run more than once.
-- =====================================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

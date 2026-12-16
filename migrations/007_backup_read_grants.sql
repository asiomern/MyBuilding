-- 007: READ-ONLY access for the backup (service_role) to every table in schema public.
--
-- Why: in production the backup key is refused (403) on at least app_feedback: some tables never got
-- privileges for service_role (the project's automatic grants did not cover them). The TEST project got
-- them from migration 005 (full access); production needs only SELECT for the backup.
--
-- What this does NOT change:
--   * no data is changed, deleted or added;
--   * residents (authenticated) and visitors (anon) keep exactly their current privileges;
--   * RLS policies are untouched and stay enabled;
--   * service_role gets SELECT only (no insert/update/delete).
-- service_role is used only with the secret key (never in the app); it already bypasses RLS.
-- Idempotent: safe to run more than once.

grant usage on schema public to service_role;
grant select on all tables in schema public to service_role;

-- tables created later by the same owner will also be readable by the backup
alter default privileges in schema public grant select on tables to service_role;

-- check (read-only): must return 0 rows
select c.relname as table_without_backup_read
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and not has_table_privilege('service_role', c.oid, 'select');

-- =====================================================================
-- ROLLBACK of 007: removes ONLY what 007 added (recorded in backup_meta.m007_granted):
-- the SELECT grants and, if 007 added it, USAGE on schema public. Pre-existing privileges are kept.
-- Then removes 007's own bookkeeping schema. Does not touch data, residents' privileges or RLS.
-- One transaction. After this the encrypted backup can no longer read those tables.
-- =====================================================================
begin;

do $rb$
declare r record;
begin
  if to_regclass('backup_meta.m007_granted') is null then
    raise exception 'ABORT: 007 is not applied here (no backup_meta.m007_granted). Nothing was changed.';
  end if;
  for r in select kind, name from backup_meta.m007_granted where kind = 'table_select' loop
    execute format('revoke select on public.%I from service_role', r.name);
  end loop;
  if exists (select 1 from backup_meta.m007_granted where kind = 'schema_usage') then
    execute 'revoke usage on schema public from service_role';
  end if;
end $rb$;

drop table backup_meta.m007_granted;
drop schema backup_meta;

commit;

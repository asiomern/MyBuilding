-- =====================================================================
-- ROLLBACK of 007: removes ONLY the SELECT privileges that 007 added (listed in backup_meta.m007_granted),
-- then removes the bookkeeping schema. Privileges that existed before 007 are kept.
-- Does not touch data, residents' privileges or RLS. One transaction.
-- Note: after this the encrypted backup can no longer read those tables.
-- =====================================================================
begin;

do $rb$
declare t text;
begin
  if to_regclass('backup_meta.m007_granted') is null then
    raise exception 'ABORT: 007 is not applied here (no backup_meta.m007_granted). Nothing was changed.';
  end if;
  for t in select table_name from backup_meta.m007_granted loop
    execute format('revoke select on public.%I from service_role', t);
  end loop;
end $rb$;

drop table backup_meta.m007_granted;
drop schema backup_meta;

commit;

-- =====================================================================
-- 007: READ-ONLY access for the backup key (service_role) - only where it is missing.
-- Run ONLY in the PRODUCTION project. Undo: migrations/007_backup_read_grants_rollback.sql
--
-- Changes:     SELECT for service_role only on those of the 24 tables that lack it today,
--              and USAGE on schema public only if it is missing. Each addition is recorded in
--              backup_meta.m007_granted (private schema, not reachable through the app's API),
--              so the rollback removes exactly what was added and nothing that existed before.
-- Unchanged:   data; residents' (authenticated) and visitors' (anon) privileges; RLS and policies;
--              future tables (no default privileges); no insert/update/delete for anyone.
-- One transaction: if any check fails - including the final readability check - nothing is changed.
-- =====================================================================
begin;

-- 1. Safety: is this the PRODUCTION project? Five independent checks, all must pass.
do $guard$
declare
  expected text[] := array['app_feedback','audit_log','buildings','comments','committee_tasks','documents',
    'events','finance_entries','group_buy_members','group_buys','issues','memberships','messages',
    'notifications','parking_offers','poll_votes','polls','post_requests','posts','pro_reviews',
    'profiles','pros','push_outbox','push_subscriptions'];
  missing text[];
begin
  -- a. it is a MyBuilding database (all 24 tables exist)
  select array_agg(t) into missing from unnest(expected) t where to_regclass('public.' || t) is null;
  if missing is not null then
    raise exception 'ABORT: not a MyBuilding database (missing tables: %). Nothing was changed.', missing;
  end if;
  -- b. schema state of production: migration 006 (TEST only so far) is absent
  if to_regprocedure('public.get_invite_code(uuid)') is not null then
    raise exception 'ABORT: migration 006 is present - this is the TEST project. Nothing was changed.';
  end if;
  -- c. schema state of production: migration 005 (TEST only) is absent - service_role cannot write
  if has_table_privilege('service_role', 'public.buildings', 'insert') then
    raise exception 'ABORT: service_role has write grants (migration 005) - this is the TEST project. Nothing was changed.';
  end if;
  -- d. real residents exist: at least one account outside the fictional test domains
  if not exists (select 1 from auth.users where email is not null
                 and lower(email) !~ '@(example\.(com|org|net)|test\.local)$') then
    raise exception 'ABORT: no real resident accounts - this is not production. Nothing was changed.';
  end if;
  -- e. no fictional test content
  if exists (select 1 from public.buildings where name like '[דוגמה]%') then
    raise exception 'ABORT: fictional "[דוגמה]" buildings found - this is the TEST project. Nothing was changed.';
  end if;
  -- f. not applied before
  if exists (select 1 from pg_namespace where nspname = 'backup_meta') then
    raise exception 'ABORT: 007 was already applied (schema backup_meta exists). Nothing was changed.';
  end if;
end $guard$;

-- 2. Bookkeeping (private schema, closed to residents and visitors)
create schema backup_meta;
revoke all on schema backup_meta from public, anon, authenticated;
create table backup_meta.m007_granted (
  kind       text not null check (kind in ('schema_usage', 'table_select')),
  name       text not null,
  granted_at timestamptz not null default now(),
  primary key (kind, name));
revoke all on backup_meta.m007_granted from public, anon, authenticated;

-- 3. Record what is missing today, then grant exactly that - nothing more
insert into backup_meta.m007_granted (kind, name)
select 'schema_usage', 'public' where not has_schema_privilege('service_role', 'public', 'usage');

insert into backup_meta.m007_granted (kind, name)
select 'table_select', t from unnest(array['app_feedback','audit_log','buildings','comments','committee_tasks','documents',
    'events','finance_entries','group_buy_members','group_buys','issues','memberships','messages',
    'notifications','parking_offers','poll_votes','polls','post_requests','posts','pro_reviews',
    'profiles','pros','push_outbox','push_subscriptions']) t
where not has_table_privilege('service_role', ('public.' || t)::regclass, 'select');

do $grant$
declare r record;
begin
  for r in select kind, name from backup_meta.m007_granted loop
    if r.kind = 'schema_usage' then execute 'grant usage on schema public to service_role';
    else execute format('grant select on public.%I to service_role', r.name);
    end if;
  end loop;
end $grant$;

-- 4. Final check BEFORE commit: every one of the 24 tables must now be readable, else everything is undone
do $verify$
declare bad text[];
begin
  select array_agg(t) into bad from unnest(array['app_feedback','audit_log','buildings','comments','committee_tasks','documents',
    'events','finance_entries','group_buy_members','group_buys','issues','memberships','messages',
    'notifications','parking_offers','poll_votes','polls','post_requests','posts','pro_reviews',
    'profiles','pros','push_outbox','push_subscriptions']) t
  where not has_table_privilege('service_role', ('public.' || t)::regclass, 'select')
     or not has_schema_privilege('service_role', 'public', 'usage');
  if bad is not null then
    raise exception 'ABORT: still unreadable after grant: %. Everything was rolled back.', bad;
  end if;
end $verify$;

commit;

-- 5. Report (read-only)
select
  (select count(*) from backup_meta.m007_granted where kind = 'table_select') as tables_granted_now,
  (select count(*) from backup_meta.m007_granted where kind = 'schema_usage') as schema_usage_added,
  'ok: all 24 tables readable by the backup' as result;

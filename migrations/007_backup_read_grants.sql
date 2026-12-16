-- =====================================================================
-- 007: READ-ONLY access for the backup key (service_role) to the 24 existing tables.
-- Run ONLY in the PRODUCTION project. Undo: migrations/007_backup_read_grants_rollback.sql
--
-- Changes:     SELECT for service_role on exactly the 24 tables listed below. Nothing else.
-- Unchanged:   data; residents' (authenticated) and visitors' (anon) privileges; RLS and policies;
--              future tables (no default privileges); no insert/update/delete for anyone.
-- Bookkeeping: the tables that really LACKED select are recorded in backup_meta.m007_granted
--              (a private schema, not reachable through the app's API), so the rollback removes
--              exactly what this migration added and keeps anything that existed before.
-- Everything runs in one transaction: if any check fails, nothing is changed.
-- =====================================================================
begin;

-- 1. Safety: is this the right project?
do $guard$
declare
  expected text[] := array['app_feedback','audit_log','buildings','comments','committee_tasks','documents',
    'events','finance_entries','group_buy_members','group_buys','issues','memberships','messages',
    'notifications','parking_offers','poll_votes','polls','post_requests','posts','pro_reviews',
    'profiles','pros','push_outbox','push_subscriptions'];
  missing text[];
begin
  select array_agg(t) into missing from unnest(expected) t where to_regclass('public.' || t) is null;
  if missing is not null then
    raise exception 'ABORT: not the MyBuilding production DB (missing tables: %). Nothing was changed.', missing;
  end if;
  if exists (select 1 from public.buildings where name like '[דוגמה]%') then
    raise exception 'ABORT: this is the TEST project (fictional "[דוגמה]" buildings found). Nothing was changed.';
  end if;
  if to_regprocedure('public.get_invite_code(uuid)') is not null then
    raise exception 'ABORT: migration 006 is present - this looks like the TEST project. Nothing was changed.';
  end if;
  if exists (select 1 from pg_namespace where nspname = 'backup_meta') then
    raise exception 'ABORT: 007 was already applied (schema backup_meta exists). Nothing was changed.';
  end if;
end $guard$;

-- 2. Record which of the 24 tables lack SELECT today (for an exact rollback)
create schema backup_meta;
revoke all on schema backup_meta from public, anon, authenticated;
create table backup_meta.m007_granted (table_name text primary key, granted_at timestamptz not null default now());
revoke all on backup_meta.m007_granted from public, anon, authenticated;

insert into backup_meta.m007_granted (table_name)
select t from unnest(array['app_feedback','audit_log','buildings','comments','committee_tasks','documents',
    'events','finance_entries','group_buy_members','group_buys','issues','memberships','messages',
    'notifications','parking_offers','poll_votes','polls','post_requests','posts','pro_reviews',
    'profiles','pros','push_outbox','push_subscriptions']) t
where not has_table_privilege('service_role', ('public.' || t)::regclass, 'select');

-- 3. The change itself: SELECT only, only the 24 named tables
grant usage on schema public to service_role;
grant select on
  public.app_feedback, public.audit_log, public.buildings, public.comments, public.committee_tasks,
  public.documents, public.events, public.finance_entries, public.group_buy_members, public.group_buys,
  public.issues, public.memberships, public.messages, public.notifications, public.parking_offers,
  public.poll_votes, public.polls, public.post_requests, public.posts, public.pro_reviews,
  public.profiles, public.pros, public.push_outbox, public.push_subscriptions
to service_role;

commit;

-- 4. Result (read-only). Expect: still_unreadable = 0, granted_now = how many tables were fixed.
select
  (select count(*) from backup_meta.m007_granted) as granted_now,
  (select count(*) from unnest(array['app_feedback','audit_log','buildings','comments','committee_tasks','documents',
    'events','finance_entries','group_buy_members','group_buys','issues','memberships','messages',
    'notifications','parking_offers','poll_votes','polls','post_requests','posts','pro_reviews',
    'profiles','pros','push_outbox','push_subscriptions']) t
   where not has_table_privilege('service_role', ('public.' || t)::regclass, 'select')) as still_unreadable;

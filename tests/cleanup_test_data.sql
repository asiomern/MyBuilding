-- Removes ONLY data created by the automated tests.
-- Test user  = email that exactly matches  mybuilding.test.<run>.<tag>@example.com
-- Test building = created by a test user AND named "[TEST] ..."
-- Safety: the script ABORTS (deletes nothing) if:
--   * a test building has a member who is not a test user, or
--   * a test user created a building whose name does not start with [TEST], or
--   * a test user wrote content (post/issue/comment) in a non-test building.
-- Run in Supabase → SQL Editor. Uploaded test images are removed by the tests through the Storage API.
begin;

create temp table _t on commit drop as
  select id from auth.users
  where email ~* '^mybuilding\.test\.[a-z0-9]+\.[a-z0-9]+@example\.com$';

create temp table _b on commit drop as
  select id from public.buildings
  where created_by in (select id from _t) and name like '[TEST]%';

do $$
declare n int;
begin
  select count(*) into n from public.memberships
   where building_id in (select id from _b) and user_id not in (select id from _t);
  if n > 0 then raise exception 'ABORT: % real member(s) inside a test building — nothing deleted', n; end if;

  select count(*) into n from public.buildings
   where created_by in (select id from _t) and id not in (select id from _b);
  if n > 0 then raise exception 'ABORT: a test user created % non-[TEST] building(s) — nothing deleted', n; end if;

  select count(*) into n from (
    select 1 from public.posts    where author_id   in (select id from _t) and building_id not in (select id from _b)
    union all
    select 1 from public.issues   where reporter_id in (select id from _t) and building_id not in (select id from _b)
    union all
    select 1 from public.memberships where user_id  in (select id from _t) and building_id not in (select id from _b)
  ) x;
  if n > 0 then raise exception 'ABORT: test users have % item(s) in real buildings — nothing deleted', n; end if;
end $$;

-- Preview of what will be removed
select (select count(*) from _t) as test_users_to_delete,
       (select count(*) from _b) as test_buildings_to_delete;

delete from public.audit_log where building_id in (select id from _b) or actor_id in (select id from _t);
delete from public.buildings where id in (select id from _b);   -- cascades building content
delete from auth.users      where id in (select id from _t);   -- cascades profiles, notifications

select (select count(*) from auth.users
         where email ~* '^mybuilding\.test\.[a-z0-9]+\.[a-z0-9]+@example\.com$') as remaining_test_users;
commit;

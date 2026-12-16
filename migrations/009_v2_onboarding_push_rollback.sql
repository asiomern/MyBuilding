-- =====================================================================
-- ROLLBACK of 009_v2_onboarding_push.sql
-- Removes only what 009 added and restores the two functions it replaced, exactly as in migration 004.
-- Does not delete any row from any table.
-- Fits every installed state: the first version of 009 (column profiles.onboarded_v2_at), the current one
-- (table onboarding_v2), or both (between 009 and 009a).
-- Removing them removes only the "finished the V2 welcome guide" marks.
-- Rows that 009's triggers created while it was active (e.g. notifications) are kept.
-- The pg_net extension is left installed (it is a standard Supabase extension; other things may use it).
-- Safe to run more than once. Migration 009 can be run again afterwards.
-- =====================================================================
begin;

-- 0. DROP TRIGGER needs ACCESS EXCLUSIVE on the three tables. Take them up front with NOWAIT in a retry
--    loop, so the script never waits while holding a lock (no deadlock with readers); gives up after ~20 s.
do $$
declare tries int := 0;
begin
  loop
    begin
      lock table public.parking_offers, public.posts, public.push_outbox in access exclusive mode nowait;
      if exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'profiles' and column_name = 'onboarded_v2_at') then
        lock table public.profiles in access exclusive mode nowait;   -- only when the old column must go
      end if;
      exit;
    exception when lock_not_available then
      tries := tries + 1;
      if tries >= 100 then raise exception 'הטבלאות עסוקות כרגע. שום דבר לא שונה. נסו שוב בעוד דקה.'; end if;
      perform pg_sleep(0.2);
    end;
  end loop;
end $$;

-- 1. triggers added by 009
drop trigger if exists notify_parking_free on public.parking_offers;
drop trigger if exists notify_new_post on public.posts;
drop trigger if exists push_dispatch on public.push_outbox;

-- 2. functions added by 009
drop function if exists public.notify_parking_free();
drop function if exists public.notify_new_post();
drop function if exists public.push_dispatch();
drop function if exists public.send_test_push();
drop function if exists public.my_push_devices();
drop function if exists public.jlm_when(timestamptz);

-- 3. functions replaced by 009 -> exact text from migration 004
create or replace function public.notif_category(t text) returns text
language sql immutable as $$
  select case
    when t in ('announcement','document','event_meeting','event_maintenance','event_outage') then 'building'
    when t in ('poll','group_buy') then 'community'
    when t = 'message' then 'messages'
    else 'personal' end $$;

create or replace function public.queue_push(p_user uuid, p_type text, p_title text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.push_subscriptions where user_id = p_user) then return; end if;
  if coalesce((select (push_prefs ->> public.notif_category(p_type))::boolean from public.profiles where id = p_user), true) = false then
    return;                                                          -- resident turned this category off
  end if;
  insert into public.push_outbox(user_id, title, link) values (p_user, left(p_title, 140), p_link);
end $$;
revoke all on function public.queue_push(uuid,text,text,text) from public, anon, authenticated;

-- 4. what 009 added for the welcome-guide marks (current: table; first version: column)
drop table if exists public.onboarding_v2;
alter table public.profiles drop column if exists onboarded_v2_at;

commit;

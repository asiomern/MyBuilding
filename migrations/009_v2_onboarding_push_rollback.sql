-- =====================================================================
-- ROLLBACK of 009_v2_onboarding_push.sql
-- Removes only what 009 added and restores the two functions it replaced, exactly as in migration 004.
-- Does not delete any row from any table.
-- Removing the column onboarded_v2_at removes only the "finished the V2 welcome guide" marks.
-- Rows that 009's triggers created while it was active (e.g. notifications) are kept.
-- The pg_net extension is left installed (it is a standard Supabase extension; other things may use it).
-- Safe to run more than once. Migration 009 can be run again afterwards.
-- =====================================================================
begin;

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

-- 4. column added by 009
alter table public.profiles drop column if exists onboarded_v2_at;

commit;

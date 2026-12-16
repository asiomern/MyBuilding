-- =====================================================================
-- 009 (V2): onboarding marker, notification categories, "spot available" + new help/give notifications,
-- "send me a test notification", and push dispatch (pg_net -> send-push) driven by Vault secrets.
-- ADDITIVE: new nullable column, new/updated functions and triggers. No row is changed or deleted.
-- The dispatch trigger does NOTHING until the Vault secrets 'push_function_url' and 'push_webhook_secret'
-- exist (they are set separately, per project, never in Git).
-- TEST project now. Production only with the V2 release, after emptying push_outbox (no old notifications).
-- =====================================================================

-- One transaction: either everything is applied or nothing.
-- All four tables are locked up front, in one statement, so a parallel reader (open app, Realtime,
-- the dashboard) cannot cause a deadlock halfway. If they are busy, wait at most 15 s and fail cleanly.
begin;
set local lock_timeout = '15s';
lock table public.profiles, public.parking_offers, public.posts, public.push_outbox in access exclusive mode;

-- 1. V2 welcome tour shown once per resident (existing residents see it once as "what's new")
alter table public.profiles add column if not exists onboarded_v2_at timestamptz;

-- 2. Categories. 'always' = about MY parking or a test I asked for: cannot be switched off.
create or replace function public.notif_category(t text) returns text
language sql immutable as $$
  select case
    when t in ('test_push','parking_booked','parking_released','parking_approved','parking_declined','parking_request') then 'always'
    when t = 'parking_free' then 'parking_free'
    when t = 'help_new' then 'help'
    when t = 'give_new' then 'give'
    when t in ('announcement','document','event_meeting','event_maintenance','event_outage') then 'building'
    when t in ('poll','group_buy') then 'community'
    when t = 'message' then 'messages'
    else 'personal' end $$;

-- default ON for everything except give/sell (default OFF, as agreed)
create or replace function public.queue_push(p_user uuid, p_type text, p_title text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
declare cat text := public.notif_category(p_type);
begin
  if not exists (select 1 from public.push_subscriptions where user_id = p_user) then return; end if;
  if cat <> 'always' and coalesce((select (push_prefs ->> cat)::boolean from public.profiles where id = p_user), cat <> 'give') = false then
    return;
  end if;
  insert into public.push_outbox(user_id, title, link) values (p_user, left(p_title, 140), p_link);
end $$;
revoke all on function public.queue_push(uuid,text,text,text) from public, anon, authenticated;

-- 3. "A spot became available" -> every approved neighbour except the owner (in-app + push by preference)
create or replace function public.jlm_when(t timestamptz) returns text language sql stable as $$
  select case (t at time zone 'Asia/Jerusalem')::date - (now() at time zone 'Asia/Jerusalem')::date
           when 0 then 'היום' when 1 then 'מחר' when 2 then 'מחרתיים'
           else to_char(t at time zone 'Asia/Jerusalem', 'DD.MM') end
         || ' ' || to_char(t at time zone 'Asia/Jerusalem', 'HH24:MI') $$;

create or replace function public.notify_parking_free() returns trigger
language plpgsql security definer set search_path = public as $$
declare prev uuid;
begin
  if tg_op = 'UPDATE' then prev := old.requested_by; end if;
  if new.status = 'available' and new.ends_at > now()
     and (tg_op = 'INSERT' or old.status is distinct from 'available') then
    insert into public.notifications(user_id, building_id, type, title, link)
    select m.user_id, new.building_id, 'parking_free',
           'חניה פנויה: ' || new.spot_label || ', ' || public.jlm_when(new.starts_at) || ' עד ' || to_char(new.ends_at at time zone 'Asia/Jerusalem', 'HH24:MI'),
           '#/parking'
      from public.memberships m
     where m.building_id = new.building_id and m.status = 'approved' and m.user_id <> new.owner_id
       and m.user_id is distinct from prev;
  end if;
  return new;
end $$;
drop trigger if exists notify_parking_free on public.parking_offers;
create trigger notify_parking_free after insert or update of status on public.parking_offers
  for each row execute function public.notify_parking_free();

-- 4. New help / give posts -> neighbours (category decides push; give is OFF by default)
create or replace function public.notify_new_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text := case when new.kind in ('help','lend') then 'help_new' when new.kind = 'give' then 'give_new' end;
begin
  if t is null then return new; end if;
  insert into public.notifications(user_id, building_id, type, title, link)
  select m.user_id, new.building_id, t,
         case when t = 'help_new' then 'בקשת עזרה: ' else 'למסירה או למכירה: ' end || left(new.title, 80),
         case when t = 'help_new' then '#/s/help?id=' else '#/s/give?id=' end || new.id
    from public.memberships m
   where m.building_id = new.building_id and m.status = 'approved' and m.user_id <> new.author_id;
  return new;
end $$;
drop trigger if exists notify_new_post on public.posts;
create trigger notify_new_post after insert on public.posts for each row execute function public.notify_new_post();

-- 5. "Send me a test notification": only to my own devices, at most once per 30 seconds
create or replace function public.send_test_push() returns text
language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.push_subscriptions where user_id = auth.uid()) then return 'no_device'; end if;
  if exists (select 1 from public.notifications where user_id = auth.uid() and type = 'test_push' and created_at > now() - interval '30 seconds') then
    return 'too_soon';
  end if;
  select building_id into b from public.memberships where user_id = auth.uid() and status = 'approved' limit 1;
  insert into public.notifications(user_id, building_id, type, title, link)
  values (auth.uid(), b, 'test_push', 'התראת ניסיון: ההתראות עובדות 🎉', '#/notify');
  return 'queued';
end $$;
revoke all on function public.send_test_push() from public, anon;
grant execute on function public.send_test_push() to authenticated;

-- how many devices are registered for me (honest status on screen)
create or replace function public.my_push_devices() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.push_subscriptions where user_id = auth.uid() $$;
revoke all on function public.my_push_devices() from public, anon;
grant execute on function public.my_push_devices() to authenticated;

-- 6. Dispatch: every new push_outbox row -> POST to send-push (only when the Vault secrets exist)
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
end $$;
create or replace function public.push_dispatch() returns trigger
language plpgsql security definer set search_path = public as $$
declare u text; s text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return new; end if;
  execute $q$select (select decrypted_secret from vault.decrypted_secrets where name = 'push_function_url'),
                    (select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret')$q$ into u, s;
  if u is null or s is null then return new; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using u, jsonb_build_object('content-type', 'application/json', 'x-push-secret', s),
          jsonb_build_object('type', 'INSERT', 'table', 'push_outbox', 'record', jsonb_build_object('id', new.id));
  return new;
end $$;
revoke all on function public.push_dispatch() from public, anon, authenticated;
drop trigger if exists push_dispatch on public.push_outbox;
create trigger push_dispatch after insert on public.push_outbox for each row execute function public.push_dispatch();

commit;

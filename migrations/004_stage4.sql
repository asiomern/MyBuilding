-- =====================================================================
-- MyBuilding – stage 4: push notifications, notification preferences,
-- search, profile pictures, onboarding tour, in-app feedback.
-- ADDITIVE ONLY: new columns have defaults, new tables, new functions.
-- No existing row is changed or deleted. Safe to run more than once.
-- =====================================================================

-- ---------- profiles: tour + push preferences ----------
alter table public.profiles add column if not exists onboarded_at timestamptz;
-- {"personal":false,...} turns a category off; missing key = on
alter table public.profiles add column if not exists push_prefs jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.profiles add constraint profiles_avatar_own
    check (avatar_path is null or avatar_path like id::text || '/%') not valid;
exception when duplicate_object then null; end $$;

-- notification type → preference category (shared by DB and app)
create or replace function public.notif_category(t text) returns text
language sql immutable as $$
  select case
    when t in ('announcement','document','event_meeting','event_maintenance','event_outage') then 'building'
    when t in ('poll','group_buy') then 'community'
    when t = 'message' then 'messages'
    else 'personal' end $$;

-- ---------- push subscriptions (one row per device/browser) ----------
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique check (endpoint like 'https://%' and char_length(endpoint) < 1000),
  p256dh     text not null check (char_length(p256dh) < 200),
  auth       text not null check (char_length(auth) < 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
drop policy if exists push_subs_own_select on public.push_subscriptions;
create policy push_subs_own_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subs_own_delete on public.push_subscriptions;
create policy push_subs_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- register this device for the signed-in user (a device that changed hands moves to the new user)
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth);
end $$;
revoke all on function public.save_push_subscription(text,text,text) from public, anon;
grant execute on function public.save_push_subscription(text,text,text) to authenticated;

-- ---------- push outbox: filled by triggers, drained by the send-push Edge Function ----------
create table if not exists public.push_outbox (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  title      text not null,
  link       text,
  created_at timestamptz not null default now()
);
alter table public.push_outbox enable row level security;      -- no policies: clients have no access
revoke all on public.push_outbox from anon, authenticated;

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

create or replace function public.push_on_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.queue_push(new.user_id, new.type, new.title, new.link); return new; end $$;
drop trigger if exists push_on_notification on public.notifications;
create trigger push_on_notification after insert on public.notifications
  for each row execute function public.push_on_notification();

-- private messages: push the sender name only, never the message text
create or replace function public.push_on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  select display_name into n from public.memberships where building_id = new.building_id and user_id = new.sender_id;
  perform public.queue_push(new.recipient_id, 'message', 'הודעה חדשה מ' || coalesce(n, 'דייר'), '#/messages/' || new.sender_id);
  return new;
end $$;
drop trigger if exists push_on_message on public.messages;
create trigger push_on_message after insert on public.messages
  for each row execute function public.push_on_message();

-- called only by the Edge Function (service role): takes one outbox row (once) and returns where to send it
create or replace function public.push_claim(p_id bigint)
returns table(endpoint text, p256dh text, auth text, title text, link text)
language plpgsql security definer set search_path = public as $$
declare o public.push_outbox;
begin
  delete from public.push_outbox where push_outbox.created_at < now() - interval '1 day';
  delete from public.push_outbox where push_outbox.id = p_id and push_outbox.created_at > now() - interval '15 minutes'
    returning * into o;
  if o.id is null then return; end if;
  return query select s.endpoint, s.p256dh, s.auth, o.title, o.link
    from public.push_subscriptions s where s.user_id = o.user_id;
end $$;
revoke all on function public.push_claim(bigint) from public, anon, authenticated;
grant execute on function public.push_claim(bigint) to service_role;

-- ---------- search (security invoker → RLS decides what each resident sees) ----------
create or replace function public.search_community(p_building uuid, p_q text)
returns table(kind text, id uuid, title text, snippet text, created_at timestamptz, link text)
language sql stable security invoker set search_path = public as $$
  with q as (select lower(btrim(p_q)) as s where char_length(btrim(coalesce(p_q, ''))) >= 2)
  select * from (
    select 'post', p.id, p.title, left(p.body, 120), p.created_at, '#/post/' || p.id
      from public.posts p, q where p.building_id = p_building and strpos(lower(p.title || ' ' || p.body), q.s) > 0
    union all
    select 'issue', i.id, i.title, left(coalesce(i.description, ''), 120), i.created_at, '#/issue/' || i.id
      from public.issues i, q where i.building_id = p_building
       and strpos(lower(i.title || ' ' || coalesce(i.description, '') || ' ' || coalesce(i.location, '')), q.s) > 0
    union all
    select 'event', e.id, e.title, left(coalesce(e.description, ''), 120), e.starts_at, '#/calendar'
      from public.events e, q where e.building_id = p_building
       and strpos(lower(e.title || ' ' || coalesce(e.description, '') || ' ' || coalesce(e.location, '')), q.s) > 0
    union all
    select 'pro', r.id, r.name, r.trade || coalesce(' · ' || r.notes, ''), r.created_at, '#/pros'
      from public.pros r, q where r.building_id = p_building
       and strpos(lower(r.name || ' ' || r.trade || ' ' || coalesce(r.notes, '')), q.s) > 0
    union all
    select 'group_buy', g.id, g.title, left(coalesce(g.description, ''), 120), g.created_at, '#/group-buys'
      from public.group_buys g, q where g.building_id = p_building
       and strpos(lower(g.title || ' ' || coalesce(g.description, '')), q.s) > 0
    union all
    select 'poll', o.id, o.question, '', o.created_at, '#/polls'
      from public.polls o, q where o.building_id = p_building and strpos(lower(o.question), q.s) > 0
    union all
    select 'document', d.id, d.title, '', d.created_at, '#/committee'
      from public.documents d, q where d.building_id = p_building and strpos(lower(d.title), q.s) > 0
  ) r order by 5 desc limit 40 $$;
revoke all on function public.search_community(uuid, text) from public, anon;
grant execute on function public.search_community(uuid, text) to authenticated;

-- ---------- in-app feedback / bug reports ----------
create table if not exists public.app_feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  building_id uuid references public.buildings(id) on delete set null,
  kind        text not null check (kind in ('bug','idea','other')),
  message     text not null check (char_length(message) between 3 and 2000),
  page        text check (char_length(page) <= 200),
  user_agent  text check (char_length(user_agent) <= 400),
  created_at  timestamptz not null default now()
);
alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
grant insert on public.app_feedback to authenticated;
grant select on public.app_feedback to authenticated;
drop policy if exists feedback_insert on public.app_feedback;
create policy feedback_insert on public.app_feedback for insert to authenticated
  with check (user_id = auth.uid() and (building_id is null or public.is_member(building_id)));
drop policy if exists feedback_select on public.app_feedback;
create policy feedback_select on public.app_feedback for select to authenticated using (public.is_platform_admin());

-- ---------- profile pictures: private bucket, visible to neighbours only ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
            then public.shares_building(((storage.foldername(name))[1])::uuid) else false end));
drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

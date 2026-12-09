-- =====================================================================
-- MyBuilding – Database schema (PostgreSQL / Supabase)
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query
-- It is idempotent where practical (safe to re-run on an empty project).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------
do $$ begin
  create type member_role   as enum ('resident', 'committee', 'admin');
  create type member_status as enum ('pending', 'approved', 'rejected');
  create type post_kind     as enum ('general', 'announcement', 'lend', 'give', 'help', 'lost_found');
  create type issue_status  as enum ('new', 'in_progress', 'done');
  create type request_status as enum ('pending', 'approved', 'declined', 'returned', 'cancelled');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------

-- Public profile per auth user (1:1 with auth.users)
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  full_name         text not null default '' check (char_length(full_name) <= 80),
  avatar_path       text,
  is_platform_admin boolean not null default false,   -- "מנהל מערכת"
  created_at        timestamptz not null default now()
);

create table if not exists public.buildings (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 80),
  address     text not null default '' check (char_length(address) <= 160),
  invite_code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  created_by  uuid not null references auth.users(id),
  created_at  timestamptz not null default now()
);

-- Building membership = the permission unit. role is per building.
create table if not exists public.memberships (
  building_id  uuid not null references public.buildings(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         member_role   not null default 'resident',
  status       member_status not null default 'pending',
  display_name text not null check (char_length(display_name) between 1 and 60),
  apartment    text not null check (char_length(apartment) between 1 and 10),
  created_at   timestamptz not null default now(),
  approved_by  uuid references auth.users(id),
  approved_at  timestamptz,
  primary key (building_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships(user_id);

-- Posts: community board, lending, give/sell, help, lost&found, announcements
create table if not exists public.posts (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  author_id   uuid not null references auth.users(id) on delete cascade,
  kind        post_kind not null default 'general',
  category    text not null default '' check (char_length(category) <= 40),  -- e.g. help: packages/shopping/pets/tech; lost_found: lost/found
  title       text not null check (char_length(title) between 2 and 120),
  body        text not null default '' check (char_length(body) <= 5000),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 6),
  price       numeric(10,2) check (price is null or price >= 0),
  -- free-form status per kind: 'open' | 'closed' (given/sold/resolved/found) | 'available' | 'lent'
  status      text not null default 'open' check (status in ('open','closed','available','lent')),
  pinned      boolean not null default false,
  is_shared   boolean not null default false,  -- shared posts may be edited by every approved member
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id)
);
create index if not exists posts_building_idx on public.posts(building_id, created_at desc);

-- Fault reports
create table if not exists public.issues (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 120),
  description text not null default '' check (char_length(description) <= 5000),
  location    text not null default '' check (char_length(location) <= 120),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 6),
  status      issue_status not null default 'new',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id)
);
create index if not exists issues_building_idx on public.issues(building_id, created_at desc);

-- Comments on a post OR an issue
create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  post_id     uuid references public.posts(id)  on delete cascade,
  issue_id    uuid references public.issues(id) on delete cascade,
  author_id   uuid not null references auth.users(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now(),
  check ((post_id is null) <> (issue_id is null))
);
create index if not exists comments_post_idx  on public.comments(post_id, created_at);
create index if not exists comments_issue_idx on public.comments(issue_id, created_at);

-- Requests on a post: borrow an item (lend) / offer help (help) / interest in item (give)
create table if not exists public.post_requests (
  id           uuid primary key default gen_random_uuid(),
  building_id  uuid not null references public.buildings(id) on delete cascade,
  post_id      uuid not null references public.posts(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  message      text not null default '' check (char_length(message) <= 1000),
  from_date    date,
  to_date      date,
  status       request_status not null default 'pending',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (to_date is null or from_date is null or to_date >= from_date)
);
create index if not exists post_requests_post_idx on public.post_requests(post_id);

-- In-app notifications (written only by triggers)
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  building_id uuid references public.buildings(id) on delete cascade,
  type        text not null,
  title       text not null,
  link        text,
  is_read     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);

-- Change history / audit log (written only by triggers)
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  building_id uuid,
  actor_id    uuid,
  table_name  text not null,
  row_id      text not null,
  action      text not null,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_building_idx on public.audit_log(building_id, created_at desc);
create index if not exists audit_row_idx on public.audit_log(table_name, row_id);

-- ---------------------------------------------------------------------
-- 3. Permission helpers (SECURITY DEFINER to avoid RLS recursion)
-- ---------------------------------------------------------------------
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from profiles where id = auth.uid()), false);
$$;

create or replace function public.is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships
                 where building_id = b and user_id = auth.uid() and status = 'approved');
$$;

create or replace function public.is_manager(b uuid) returns boolean   -- committee or admin
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from memberships
    where building_id = b and user_id = auth.uid() and status = 'approved'
      and role in ('committee','admin'));
$$;

create or replace function public.is_building_admin(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from memberships
    where building_id = b and user_id = auth.uid() and status = 'approved' and role = 'admin');
$$;

-- Do the two users share an approved building? (lets residents see neighbours' profiles)
create or replace function public.shares_building(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships a join memberships b on a.building_id = b.building_id
    where a.user_id = auth.uid() and a.status = 'approved'
      and b.user_id = other      and b.status = 'approved');
$$;

-- ---------------------------------------------------------------------
-- 4. RPCs (the only way to create / join a building)
-- ---------------------------------------------------------------------
create or replace function public.create_building(p_name text, p_address text,
                                                  p_display_name text, p_apartment text)
returns public.buildings
language plpgsql security definer set search_path = public as $$
declare b public.buildings;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into buildings(name, address, created_by)
       values (trim(p_name), trim(coalesce(p_address,'')), auth.uid()) returning * into b;
  insert into memberships(building_id, user_id, role, status, display_name, apartment, approved_by, approved_at)
       values (b.id, auth.uid(), 'admin', 'approved', trim(p_display_name), trim(p_apartment), auth.uid(), now());
  return b;
end $$;

-- Join with invite code → pending membership awaiting manager approval.
-- Returns only the building name, so the code can't be used to read building data.
create or replace function public.request_join(p_code text, p_display_name text, p_apartment text)
returns text
language plpgsql security definer set search_path = public as $$
declare b public.buildings;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into b from buildings where invite_code = upper(trim(p_code));
  if not found then raise exception 'קוד הזמנה שגוי'; end if;
  insert into memberships(building_id, user_id, display_name, apartment)
       values (b.id, auth.uid(), trim(p_display_name), trim(p_apartment))
  on conflict (building_id, user_id) do update
       set display_name = excluded.display_name, apartment = excluded.apartment,
           status = case when memberships.status = 'rejected' then 'pending'::member_status
                         else memberships.status end;
  return b.name;
end $$;

create or replace function public.regenerate_invite_code(p_building uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_building_admin(p_building) then raise exception 'forbidden'; end if;
  c := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8));
  update buildings set invite_code = c where id = p_building;
  return c;
end $$;

-- ---------------------------------------------------------------------
-- 5. Integrity triggers (column-level rules RLS can't express)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_platform_admin is distinct from old.is_platform_admin
     and auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'cannot change platform admin flag';
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles
  for each row execute function public.guard_profile();

create or replace function public.guard_membership() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;  -- service role / SQL editor
  if new.building_id <> old.building_id or new.user_id <> old.user_id then
    raise exception 'immutable columns';
  end if;
  -- role / status changes need a building admin (committee may approve residents only)
  if new.role is distinct from old.role and not public.is_building_admin(new.building_id) then
    raise exception 'only a building admin can change roles';
  end if;
  if new.status is distinct from old.status then
    if not public.is_manager(new.building_id) then
      raise exception 'only committee/admin can approve members';
    end if;
    if new.status = 'approved' then
      new.approved_by := auth.uid(); new.approved_at := now();
    end if;
  end if;
  -- a manager cannot demote/reject themselves into a building with no admin
  if old.role = 'admin' and (new.role <> 'admin' or new.status <> 'approved') and not exists (
       select 1 from memberships where building_id = old.building_id and user_id <> old.user_id
         and role = 'admin' and status = 'approved') then
    raise exception 'building must keep at least one admin';
  end if;
  return new;
end $$;
drop trigger if exists guard_membership on public.memberships;
create trigger guard_membership before update on public.memberships
  for each row execute function public.guard_membership();

create or replace function public.guard_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := auth.uid();
    new.updated_by := auth.uid();
    if (new.kind = 'announcement' or new.pinned) and not public.is_manager(new.building_id) then
      raise exception 'only committee can publish announcements or pin';
    end if;
    return new;
  end if;
  if new.building_id <> old.building_id or new.author_id <> old.author_id
     or new.created_at <> old.created_at then
    raise exception 'immutable columns';
  end if;
  if (new.pinned is distinct from old.pinned
      or (new.kind is distinct from old.kind and 'announcement' in (new.kind, old.kind)))
     and not public.is_manager(new.building_id) then
    raise exception 'only committee can pin or change announcements';
  end if;
  -- shared flag only by author/manager
  if new.is_shared is distinct from old.is_shared
     and old.author_id <> auth.uid() and not public.is_manager(new.building_id) then
    raise exception 'only the author can change sharing';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists guard_post on public.posts;
create trigger guard_post before insert or update on public.posts
  for each row execute function public.guard_post();

create or replace function public.guard_issue() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.reporter_id := auth.uid(); new.status := 'new'; new.updated_by := auth.uid();
    return new;
  end if;
  if new.building_id <> old.building_id or new.reporter_id <> old.reporter_id then
    raise exception 'immutable columns';
  end if;
  if new.status is distinct from old.status and not public.is_manager(new.building_id) then
    raise exception 'only committee can change fault status';
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists guard_issue on public.issues;
create trigger guard_issue before insert or update on public.issues
  for each row execute function public.guard_issue();

create or replace function public.guard_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  new.author_id := auth.uid();
  if new.post_id is not null then select building_id into b from posts where id = new.post_id;
  else select building_id into b from issues where id = new.issue_id; end if;
  if b is null or b <> new.building_id then raise exception 'building mismatch'; end if;
  return new;
end $$;
drop trigger if exists guard_comment on public.comments;
create trigger guard_comment before insert on public.comments
  for each row execute function public.guard_comment();

create or replace function public.guard_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.posts;
begin
  select * into p from posts where id = new.post_id;
  if p.id is null or p.building_id <> new.building_id then raise exception 'building mismatch'; end if;
  if tg_op = 'INSERT' then
    new.requester_id := auth.uid(); new.status := 'pending';
    if p.author_id = auth.uid() then raise exception 'cannot request your own post'; end if;
    return new;
  end if;
  if new.post_id <> old.post_id or new.requester_id <> old.requester_id then
    raise exception 'immutable columns';
  end if;
  if new.status is distinct from old.status then
    -- requester may only cancel; owner approves/declines/marks returned
    if auth.uid() = old.requester_id and auth.uid() <> p.author_id then
      if new.status <> 'cancelled' then raise exception 'requester can only cancel'; end if;
    elsif auth.uid() <> p.author_id and not public.is_manager(p.building_id) then
      raise exception 'forbidden';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_request on public.post_requests;
create trigger guard_request before insert or update on public.post_requests
  for each row execute function public.guard_request();

-- Keep lend-post availability in sync with its requests
create or replace function public.sync_lend_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' then
    update posts set status = 'lent' where id = new.post_id and kind = 'lend';
  elsif new.status = 'returned' then
    update posts set status = 'available' where id = new.post_id and kind = 'lend';
  end if;
  return new;
end $$;
drop trigger if exists sync_lend_status on public.post_requests;
create trigger sync_lend_status after update of status on public.post_requests
  for each row when (new.status is distinct from old.status)
  execute function public.sync_lend_status();

-- ---------------------------------------------------------------------
-- 6. Notifications
-- ---------------------------------------------------------------------
create or replace function public.notify_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; t text; lnk text;
begin
  if tg_table_name = 'comments' then
    if new.post_id is not null then
      select author_id, title into owner, t from posts where id = new.post_id; lnk := '#/post/' || new.post_id;
    else
      select reporter_id, title into owner, t from issues where id = new.issue_id; lnk := '#/issue/' || new.issue_id;
    end if;
    if owner <> new.author_id then
      insert into notifications(user_id, building_id, type, title, link)
      values (owner, new.building_id, 'comment', 'תגובה חדשה על: ' || t, lnk);
    end if;
  elsif tg_table_name = 'post_requests' then
    select author_id, title into owner, t from posts where id = new.post_id;
    if tg_op = 'INSERT' then
      insert into notifications(user_id, building_id, type, title, link)
      values (owner, new.building_id, 'request', 'בקשה חדשה עבור: ' || t, '#/post/' || new.post_id);
    elsif new.status in ('approved','declined') then
      insert into notifications(user_id, building_id, type, title, link)
      values (new.requester_id, new.building_id, 'request_' || new.status,
              case when new.status = 'approved' then 'הבקשה שלך אושרה: ' else 'הבקשה שלך נדחתה: ' end || t,
              '#/post/' || new.post_id);
    end if;
  elsif tg_table_name = 'issues' then
    if new.status is distinct from old.status and new.reporter_id <> coalesce(auth.uid(), new.reporter_id) then
      insert into notifications(user_id, building_id, type, title, link)
      values (new.reporter_id, new.building_id, 'issue_status',
              'עדכון סטטוס לתקלה: ' || new.title, '#/issue/' || new.id);
    end if;
  elsif tg_table_name = 'memberships' then
    if tg_op = 'INSERT' and new.status = 'pending' then
      insert into notifications(user_id, building_id, type, title, link)
      select m.user_id, new.building_id, 'join_request',
             'בקשת הצטרפות: ' || new.display_name || ' (דירה ' || new.apartment || ')', '#/admin'
      from memberships m where m.building_id = new.building_id and m.status = 'approved'
        and m.role in ('committee','admin');
    elsif tg_op = 'UPDATE' and new.status = 'approved' and old.status <> 'approved' then
      insert into notifications(user_id, building_id, type, title, link)
      values (new.user_id, new.building_id, 'join_approved', 'ההצטרפות שלך לבניין אושרה', '#/home');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists notify_comment on public.comments;
create trigger notify_comment after insert on public.comments
  for each row execute function public.notify_events();
drop trigger if exists notify_request on public.post_requests;
create trigger notify_request after insert or update on public.post_requests
  for each row execute function public.notify_events();
drop trigger if exists notify_issue on public.issues;
create trigger notify_issue after update on public.issues
  for each row execute function public.notify_events();
drop trigger if exists notify_membership on public.memberships;
create trigger notify_membership after insert or update on public.memberships
  for each row execute function public.notify_events();

-- ---------------------------------------------------------------------
-- 7. Audit log / change history
-- ---------------------------------------------------------------------
create or replace function public.audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into audit_log(building_id, actor_id, table_name, row_id, action, old_data, new_data)
  values ((r->>'building_id')::uuid, auth.uid(), tg_table_name,
          coalesce(r->>'id', (r->>'building_id') || ':' || (r->>'user_id')), lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['posts','issues','memberships','post_requests'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s
                    for each row execute function public.audit()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 8. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.buildings     enable row level security;
alter table public.memberships   enable row level security;
alter table public.posts         enable row level security;
alter table public.issues        enable row level security;
alter table public.comments      enable row level security;
alter table public.post_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log     enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_building(id) or public.is_platform_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_platform_admin()) with check (id = auth.uid() or public.is_platform_admin());

-- buildings (insert only via create_building RPC)
drop policy if exists buildings_select on public.buildings;
create policy buildings_select on public.buildings for select to authenticated
  using (public.is_member(id) or public.is_platform_admin());
drop policy if exists buildings_update on public.buildings;
create policy buildings_update on public.buildings for update to authenticated
  using (public.is_building_admin(id)) with check (public.is_building_admin(id));
drop policy if exists buildings_delete on public.buildings;
create policy buildings_delete on public.buildings for delete to authenticated
  using (public.is_platform_admin());

-- memberships (insert only via RPCs)
drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = auth.uid()
         or (status = 'approved' and public.is_member(building_id))
         or public.is_manager(building_id));
drop policy if exists memberships_update on public.memberships;
create policy memberships_update on public.memberships for update to authenticated
  using (user_id = auth.uid() or public.is_manager(building_id))
  with check (user_id = auth.uid() or public.is_manager(building_id));
drop policy if exists memberships_delete on public.memberships;
create policy memberships_delete on public.memberships for delete to authenticated
  using ((user_id = auth.uid() and role <> 'admin') or public.is_building_admin(building_id));

-- posts
drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts for select to authenticated
  using (public.is_member(building_id));
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated
  with check (public.is_member(building_id));
drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update to authenticated
  using (public.is_member(building_id)
         and (author_id = auth.uid() or is_shared or public.is_manager(building_id)))
  with check (public.is_member(building_id));
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete to authenticated
  using (author_id = auth.uid() or public.is_manager(building_id));

-- issues
drop policy if exists issues_select on public.issues;
create policy issues_select on public.issues for select to authenticated
  using (public.is_member(building_id));
drop policy if exists issues_insert on public.issues;
create policy issues_insert on public.issues for insert to authenticated
  with check (public.is_member(building_id));
drop policy if exists issues_update on public.issues;
create policy issues_update on public.issues for update to authenticated
  using (public.is_member(building_id) and (reporter_id = auth.uid() or public.is_manager(building_id)))
  with check (public.is_member(building_id));
drop policy if exists issues_delete on public.issues;
create policy issues_delete on public.issues for delete to authenticated
  using (public.is_manager(building_id));

-- comments
drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments for select to authenticated
  using (public.is_member(building_id));
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert to authenticated
  with check (public.is_member(building_id));
drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.is_manager(building_id));

-- post_requests: visible to requester, post owner and managers
drop policy if exists requests_select on public.post_requests;
create policy requests_select on public.post_requests for select to authenticated
  using (public.is_member(building_id) and (
         requester_id = auth.uid() or public.is_manager(building_id)
         or exists (select 1 from posts p where p.id = post_id and p.author_id = auth.uid())));
drop policy if exists requests_insert on public.post_requests;
create policy requests_insert on public.post_requests for insert to authenticated
  with check (public.is_member(building_id));
drop policy if exists requests_update on public.post_requests;
create policy requests_update on public.post_requests for update to authenticated
  using (public.is_member(building_id) and (
         requester_id = auth.uid() or public.is_manager(building_id)
         or exists (select 1 from posts p where p.id = post_id and p.author_id = auth.uid())))
  with check (public.is_member(building_id));

-- notifications: own only; rows are created by triggers
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- audit log: managers see their building's history; members see history of posts (shared editing)
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using (public.is_manager(building_id)
         or (table_name = 'posts' and public.is_member(building_id)));

-- Table privileges: explicit, so we don't depend on project defaults.
-- anon (signed-out) gets nothing; authenticated gets DML, filtered by RLS above.
grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
revoke insert, update, delete on public.audit_log, public.notifications from authenticated;
grant update (is_read) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;
revoke insert on public.buildings, public.memberships from authenticated;

-- ---------------------------------------------------------------------
-- 9. Realtime
-- ---------------------------------------------------------------------
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['posts','issues','comments','post_requests','notifications','memberships'] loop
      begin execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null; end;
    end loop;
  end if;
end $$;
-- deliver old row on DELETE so clients can remove it
alter table public.posts    replica identity full;
alter table public.issues   replica identity full;
alter table public.comments replica identity full;

-- ---------------------------------------------------------------------
-- 10. Storage: private bucket, path = <building_id>/<user_id>/<file>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('building-media', 'building-media', false, 5242880,
        array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists media_select on storage.objects;
create policy media_select on storage.objects for select to authenticated
  using (bucket_id = 'building-media'
         and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists media_insert on storage.objects;
create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'building-media'
              and public.is_member(((storage.foldername(name))[1])::uuid)
              and (storage.foldername(name))[2] = auth.uid()::text);
drop policy if exists media_delete on storage.objects;
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'building-media'
         and ((storage.foldername(name))[2] = auth.uid()::text
              or public.is_manager(((storage.foldername(name))[1])::uuid)));

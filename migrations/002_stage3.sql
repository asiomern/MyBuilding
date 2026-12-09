-- =====================================================================
-- MyBuilding – Stage 3 migration
-- Parking sharing · Professionals directory · Group purchases · Polls & official votes
-- Shared calendar · Committee documents / finance / tasks · Private messages · Notifications
-- Run ONCE in Supabase → SQL Editor after DATABASE_SCHEMA.sql. Safe to re-run.
-- =====================================================================

-- ---------- membership: apartment owner flag (for official votes) ----------
alter table public.memberships add column if not exists is_owner boolean not null default false;
-- building setting: may all residents see income/expenses?
alter table public.buildings add column if not exists finance_public boolean not null default false;

-- only building admins may set is_owner
create or replace function public.guard_membership_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.is_owner is distinct from old.is_owner
     and not public.is_manager(new.building_id) then
    raise exception 'only committee can mark apartment owners';
  end if;
  return new;
end $$;
drop trigger if exists guard_membership_owner on public.memberships;
create trigger guard_membership_owner before update on public.memberships
  for each row execute function public.guard_membership_owner();

-- helper: notify every approved member of a building (except the actor)
create or replace function public.notify_building(b uuid, t text, ttl text, lnk text, managers_only boolean default false)
returns void language sql security definer set search_path = public as $$
  insert into notifications(user_id, building_id, type, title, link)
  select m.user_id, b, t, ttl, lnk from memberships m
  where m.building_id = b and m.status = 'approved' and m.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')
    and (not managers_only or m.role in ('committee','admin'));
$$;
revoke execute on function public.notify_building(uuid, text, text, text, boolean) from public, anon, authenticated;

-- notify everyone on official announcements
create or replace function public.notify_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'announcement' then
    perform notify_building(new.building_id, 'announcement', 'הודעת ועד: ' || new.title, '#/post/' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists notify_announcement on public.posts;
create trigger notify_announcement after insert on public.posts
  for each row execute function public.notify_announcement();

-- =====================================================================
-- 1. Parking sharing
-- =====================================================================
create table if not exists public.parking_offers (
  id           uuid primary key default gen_random_uuid(),
  building_id  uuid not null references public.buildings(id) on delete cascade,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  spot_label   text not null check (char_length(spot_label) between 1 and 40),
  note         text not null default '' check (char_length(note) <= 300),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  status       text not null default 'available' check (status in ('available','pending','booked','cancelled')),
  requested_by uuid references auth.users(id) on delete set null,
  request_note text not null default '' check (char_length(request_note) <= 300),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists parking_building_idx on public.parking_offers(building_id, starts_at);

-- Flow: owner offers → any resident requests (status pending) → owner approves (booked) or declines (available).
create or replace function public.guard_parking() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.owner_id := uid; new.status := 'available'; new.requested_by := null; return new;
  end if;
  if uid is null then return new; end if;
  if new.building_id <> old.building_id or new.owner_id <> old.owner_id then raise exception 'immutable columns'; end if;
  if uid = old.owner_id then
    -- owner: edit, approve (pending→booked), decline (→available, clears requester), cancel
    if new.status = 'available' then new.requested_by := null; new.request_note := ''; end if;
    if new.status = 'booked' and old.status not in ('pending','booked') then raise exception 'nothing to approve'; end if;
  elsif old.status = 'available' and new.status = 'pending' then
    -- any other resident (committee members included) requests the spot
    new.requested_by := uid;
    if new.spot_label <> old.spot_label or new.starts_at <> old.starts_at or new.ends_at <> old.ends_at or new.note <> old.note then
      raise exception 'forbidden';
    end if;
  elsif old.requested_by = uid and old.status in ('pending','booked') and new.status = 'available' then
    new.requested_by := null; new.request_note := '';   -- requester withdraws
  elsif public.is_manager(old.building_id) then
    if new.status = 'available' then new.requested_by := null; new.request_note := ''; end if;   -- committee moderation
  else
    raise exception 'forbidden';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_parking on public.parking_offers;
create trigger guard_parking before insert or update on public.parking_offers
  for each row execute function public.guard_parking();

create or replace function public.notify_parking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pending' and old.status = 'available' then
    insert into notifications(user_id, building_id, type, title, link)
    values (new.owner_id, new.building_id, 'parking_request', 'בקשה לחניה ' || new.spot_label, '#/parking');
  elsif new.status = 'booked' and old.status = 'pending' then
    insert into notifications(user_id, building_id, type, title, link)
    values (new.requested_by, new.building_id, 'parking_approved', 'החניה ' || new.spot_label || ' אושרה עבורך', '#/parking');
  elsif new.status = 'available' and old.status = 'pending' and old.requested_by is not null and old.requested_by <> auth.uid() then
    insert into notifications(user_id, building_id, type, title, link)
    values (old.requested_by, new.building_id, 'parking_declined', 'הבקשה לחניה ' || new.spot_label || ' לא אושרה', '#/parking');
  end if;
  return new;
end $$;
drop trigger if exists notify_parking on public.parking_offers;
create trigger notify_parking after update on public.parking_offers
  for each row execute function public.notify_parking();

-- =====================================================================
-- 2. Professionals directory + reviews
-- =====================================================================
create table if not exists public.pros (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  added_by    uuid not null references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 80),
  trade       text not null check (char_length(trade) between 2 and 40),
  phone       text not null default '' check (phone ~ '^[0-9+\-\s()]{0,20}$'),
  notes       text not null default '' check (char_length(notes) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists pros_building_idx on public.pros(building_id, trade);

create table if not exists public.pro_reviews (
  pro_id      uuid not null references public.pros(id) on delete cascade,
  building_id uuid not null references public.buildings(id) on delete cascade,
  author_id   uuid not null references auth.users(id) on delete cascade,
  rating      smallint not null check (rating between 1 and 5),
  body        text not null default '' check (char_length(body) <= 1000),
  created_at  timestamptz not null default now(),
  primary key (pro_id, author_id)
);

create or replace function public.guard_owner_col() returns trigger
language plpgsql security definer set search_path = public as $$
-- generic: force the "owner" column (TG_ARGV[0]) to auth.uid() on insert, keep it + building immutable on update,
-- and check the parent row (TG_ARGV[1] = parent table, TG_ARGV[2] = fk column) belongs to the same building.
declare col text := tg_argv[0]; r jsonb; o jsonb; pb uuid;
begin
  r := to_jsonb(new);
  if tg_op = 'INSERT' then
    new := jsonb_populate_record(new, jsonb_build_object(col, auth.uid()));
  else
    o := to_jsonb(old);
    if (r->>'building_id') <> (o->>'building_id') or (r->>col) <> (o->>col) then raise exception 'immutable columns'; end if;
    if r ? 'updated_at' then new := jsonb_populate_record(new, jsonb_build_object('updated_at', now())); end if;
  end if;
  if tg_nargs >= 3 then
    execute format('select building_id from public.%I where id = $1', tg_argv[1]) into pb using (r->>tg_argv[2])::uuid;
    if pb is null or pb <> (r->>'building_id')::uuid then raise exception 'building mismatch'; end if;
  end if;
  return new;
end $$;

drop trigger if exists guard_pros on public.pros;
create trigger guard_pros before insert or update on public.pros
  for each row execute function public.guard_owner_col('added_by');
drop trigger if exists guard_pro_reviews on public.pro_reviews;
create trigger guard_pro_reviews before insert or update on public.pro_reviews
  for each row execute function public.guard_owner_col('author_id', 'pros', 'pro_id');

-- =====================================================================
-- 3. Group purchases
-- =====================================================================
create table if not exists public.group_buys (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  creator_id  uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  price_note  text not null default '' check (char_length(price_note) <= 300),   -- "הצעת מחיר" – editable, history kept
  deadline    date,
  status      text not null default 'open' check (status in ('open','closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table if not exists public.group_buy_members (
  group_buy_id uuid not null references public.group_buys(id) on delete cascade,
  building_id  uuid not null references public.buildings(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  quantity     int not null default 1 check (quantity between 1 and 99),
  created_at   timestamptz not null default now(),
  primary key (group_buy_id, user_id)
);
drop trigger if exists guard_group_buys on public.group_buys;
create trigger guard_group_buys before insert or update on public.group_buys
  for each row execute function public.guard_owner_col('creator_id');
drop trigger if exists guard_gb_members on public.group_buy_members;
create trigger guard_gb_members before insert or update on public.group_buy_members
  for each row execute function public.guard_owner_col('user_id', 'group_buys', 'group_buy_id');

create or replace function public.guard_gb_join() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from group_buys where id = new.group_buy_id and status <> 'open') then
    raise exception 'group purchase is closed';
  end if;
  return new;
end $$;
drop trigger if exists guard_gb_join on public.group_buy_members;
create trigger guard_gb_join before insert on public.group_buy_members
  for each row execute function public.guard_gb_join();

create or replace function public.notify_group_buy() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.price_note is distinct from old.price_note then
    insert into notifications(user_id, building_id, type, title, link)
    select m.user_id, new.building_id, 'group_buy', 'עדכון מחיר ברכישה: ' || new.title, '#/group-buys'
    from group_buy_members m where m.group_buy_id = new.id and m.user_id <> auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists notify_group_buy on public.group_buys;
create trigger notify_group_buy after update on public.group_buys
  for each row execute function public.notify_group_buy();

-- =====================================================================
-- 4. Polls (community) and official votes (apartment owners only)
-- =====================================================================
create table if not exists public.polls (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  creator_id  uuid not null references auth.users(id) on delete cascade,
  question    text not null check (char_length(question) between 3 and 200),
  options     text[] not null check (cardinality(options) between 2 and 8),
  kind        text not null default 'community' check (kind in ('community','official')),
  ends_at     timestamptz not null,
  created_at  timestamptz not null default now()
);
create table if not exists public.poll_votes (
  poll_id      uuid not null references public.polls(id) on delete cascade,
  building_id  uuid not null references public.buildings(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  option_index smallint not null check (option_index >= 0),
  created_at   timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create or replace function public.guard_poll() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.creator_id := auth.uid();
    if new.kind = 'official' and not public.is_manager(new.building_id) then
      raise exception 'only committee can open an official vote';
    end if;
    if new.ends_at <= now() then raise exception 'end date must be in the future'; end if;
  else
    if new.building_id <> old.building_id or new.creator_id <> old.creator_id
       or new.kind <> old.kind or new.options <> old.options then
      raise exception 'immutable columns';
    end if;
    if new.tally is distinct from old.tally and pg_trigger_depth() < 2 then
      raise exception 'tally is computed';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_poll on public.polls;
create trigger guard_poll before insert or update on public.polls
  for each row execute function public.guard_poll();

create or replace function public.guard_vote() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.polls;
begin
  select * into p from polls where id = new.poll_id;
  if p.id is null or p.building_id <> new.building_id then raise exception 'building mismatch'; end if;
  new.user_id := auth.uid();
  if p.ends_at <= now() then raise exception 'ההצבעה הסתיימה'; end if;
  if new.option_index >= cardinality(p.options) then raise exception 'invalid option'; end if;
  if p.kind = 'official' and not exists (select 1 from memberships where building_id = p.building_id
       and user_id = auth.uid() and status = 'approved' and is_owner) then
    raise exception 'רק בעלי דירות רשאים להצביע בהצבעה רשמית';
  end if;
  return new;
end $$;
drop trigger if exists guard_vote on public.poll_votes;
create trigger guard_vote before insert or update on public.poll_votes
  for each row execute function public.guard_vote();

-- live tally on the poll row (individual votes stay private; realtime delivers the polls UPDATE to everyone)
alter table public.polls add column if not exists tally int[] not null default '{}';
create or replace function public.update_tally() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid := coalesce(new.poll_id, old.poll_id);
begin
  update polls p set tally = (
    select coalesce(array_agg(coalesce(v.c, 0)::int order by i), '{}')
    from generate_series(0, cardinality(p.options) - 1) i
    left join (select option_index, count(*) c from poll_votes where poll_id = pid group by option_index) v on v.option_index = i)
  where p.id = pid;
  return null;
end $$;
drop trigger if exists update_tally on public.poll_votes;
create trigger update_tally after insert or update or delete on public.poll_votes
  for each row execute function public.update_tally();

-- aggregated results (individual votes stay private)
create or replace function public.poll_results(p_poll uuid)
returns table(option_index smallint, votes bigint)
language sql stable security definer set search_path = public as $$
  select v.option_index, count(*) from poll_votes v join polls p on p.id = v.poll_id
  where v.poll_id = p_poll and public.is_member(p.building_id)
  group by v.option_index;
$$;

create or replace function public.notify_poll() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_building(new.building_id, 'poll',
    case when new.kind = 'official' then 'הצבעה רשמית: ' else 'סקר חדש: ' end || new.question, '#/polls');
  return new;
end $$;
drop trigger if exists notify_poll on public.polls;
create trigger notify_poll after insert on public.polls
  for each row execute function public.notify_poll();

-- =====================================================================
-- 5. Shared calendar
-- =====================================================================
create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  creator_id  uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  kind        text not null default 'event' check (kind in ('event','meeting','maintenance','outage')),
  location    text not null default '' check (char_length(location) <= 120),
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index if not exists events_building_idx on public.events(building_id, starts_at);

create or replace function public.guard_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.creator_id := auth.uid();
  elsif new.building_id <> old.building_id or new.creator_id <> old.creator_id then raise exception 'immutable columns';
  end if;
  -- meetings / maintenance / outages are official → committee only
  if new.kind <> 'event' and not public.is_manager(new.building_id) then
    raise exception 'only committee can schedule meetings, maintenance or outages';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_event on public.events;
create trigger guard_event before insert or update on public.events
  for each row execute function public.guard_event();

create or replace function public.notify_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind <> 'event' then
    perform notify_building(new.building_id, 'event_' || new.kind,
      (case new.kind when 'meeting' then 'אסיפת דיירים: ' when 'maintenance' then 'עבודות תחזוקה: ' else 'הפסקה מתוכננת: ' end)
      || new.title || ' (' || to_char(new.starts_at at time zone 'Asia/Jerusalem', 'DD/MM HH24:MI') || ')', '#/calendar');
  end if;
  return new;
end $$;
drop trigger if exists notify_event on public.events;
create trigger notify_event after insert on public.events
  for each row execute function public.notify_event();

-- =====================================================================
-- 6. Committee: documents, finance, tasks & decisions
-- =====================================================================
create table if not exists public.documents (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 120),
  category    text not null default 'other' check (category in ('protocol','regulation','contract','finance','other')),
  file_path   text not null,
  committee_only boolean not null default false,
  created_at  timestamptz not null default now()
);
create table if not exists public.finance_entries (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  created_by  uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('income','expense')),
  amount      numeric(12,2) not null check (amount > 0),
  description text not null check (char_length(description) between 2 and 200),
  entry_date  date not null default current_date,
  created_at  timestamptz not null default now()
);
create table if not exists public.committee_tasks (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  created_by  uuid not null references auth.users(id) on delete cascade,
  kind        text not null default 'task' check (kind in ('task','decision')),
  title       text not null check (char_length(title) between 2 and 200),
  details     text not null default '' check (char_length(details) <= 2000),
  status      text not null default 'open' check (status in ('open','in_progress','done')),
  due_date    date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
drop trigger if exists guard_documents on public.documents;
create trigger guard_documents before insert or update on public.documents
  for each row execute function public.guard_owner_col('uploaded_by');
drop trigger if exists guard_finance on public.finance_entries;
create trigger guard_finance before insert or update on public.finance_entries
  for each row execute function public.guard_owner_col('created_by');
drop trigger if exists guard_tasks on public.committee_tasks;
create trigger guard_tasks before insert or update on public.committee_tasks
  for each row execute function public.guard_owner_col('created_by');

create or replace function public.notify_document() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_building(new.building_id, 'document', 'מסמך חדש מהוועד: ' || new.title, '#/committee', new.committee_only);
  return new;
end $$;
drop trigger if exists notify_document on public.documents;
create trigger notify_document after insert on public.documents
  for each row execute function public.notify_document();

-- =====================================================================
-- 7. Private messages
-- =====================================================================
create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  building_id  uuid not null references public.buildings(id) on delete cascade,
  sender_id    uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body         text not null check (char_length(body) between 1 and 2000),
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists messages_recipient_idx on public.messages(recipient_id, created_at desc);
create index if not exists messages_sender_idx on public.messages(sender_id, created_at desc);

create or replace function public.guard_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.sender_id := auth.uid(); new.read_at := null;
    if not exists (select 1 from memberships where building_id = new.building_id
                   and user_id = new.recipient_id and status = 'approved') then
      raise exception 'recipient is not a resident of this building';
    end if;
    return new;
  end if;
  -- update: only the recipient, only read_at
  if auth.uid() <> old.recipient_id or new.body <> old.body or new.sender_id <> old.sender_id
     or new.recipient_id <> old.recipient_id or new.building_id <> old.building_id then
    raise exception 'forbidden';
  end if;
  return new;
end $$;
drop trigger if exists guard_message on public.messages;
create trigger guard_message before insert or update on public.messages
  for each row execute function public.guard_message();

-- =====================================================================
-- 8. Audit for new shared tables
-- =====================================================================
do $$ declare t text; begin
  foreach t in array array['parking_offers','pros','group_buys','polls','events','documents','finance_entries','committee_tasks'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s
                    for each row execute function public.audit()', t);
  end loop;
end $$;

-- =====================================================================
-- 9. RLS
-- =====================================================================
do $$ declare t text; begin
  foreach t in array array['parking_offers','pros','pro_reviews','group_buys','group_buy_members','polls','poll_votes',
                           'events','documents','finance_entries','committee_tasks','messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
  end loop;
end $$;

-- parking: everyone in the building sees offers; owner edits/deletes; others "request" via update (trigger-guarded)
create policy parking_offers_select on public.parking_offers for select to authenticated using (public.is_member(building_id));
create policy parking_offers_insert on public.parking_offers for insert to authenticated with check (public.is_member(building_id));
create policy parking_offers_update on public.parking_offers for update to authenticated
  using (public.is_member(building_id)) with check (public.is_member(building_id));
create policy parking_offers_delete on public.parking_offers for delete to authenticated
  using (owner_id = auth.uid() or public.is_manager(building_id));

-- pros: shared directory – any member may add and edit (history in audit_log); delete by adder/committee
create policy pros_select on public.pros for select to authenticated using (public.is_member(building_id));
create policy pros_insert on public.pros for insert to authenticated with check (public.is_member(building_id));
create policy pros_update on public.pros for update to authenticated using (public.is_member(building_id)) with check (public.is_member(building_id));
create policy pros_delete on public.pros for delete to authenticated using (added_by = auth.uid() or public.is_manager(building_id));
create policy pro_reviews_select on public.pro_reviews for select to authenticated using (public.is_member(building_id));
create policy pro_reviews_insert on public.pro_reviews for insert to authenticated with check (public.is_member(building_id));
create policy pro_reviews_update on public.pro_reviews for update to authenticated using (author_id = auth.uid()) with check (public.is_member(building_id));
create policy pro_reviews_delete on public.pro_reviews for delete to authenticated using (author_id = auth.uid() or public.is_manager(building_id));

-- group buys
create policy group_buys_select on public.group_buys for select to authenticated using (public.is_member(building_id));
create policy group_buys_insert on public.group_buys for insert to authenticated with check (public.is_member(building_id));
create policy group_buys_update on public.group_buys for update to authenticated
  using (creator_id = auth.uid() or public.is_manager(building_id)) with check (public.is_member(building_id));
create policy group_buys_delete on public.group_buys for delete to authenticated using (creator_id = auth.uid() or public.is_manager(building_id));
create policy group_buy_members_select on public.group_buy_members for select to authenticated using (public.is_member(building_id));
create policy group_buy_members_insert on public.group_buy_members for insert to authenticated with check (public.is_member(building_id));
create policy group_buy_members_update on public.group_buy_members for update to authenticated using (user_id = auth.uid()) with check (public.is_member(building_id));
create policy group_buy_members_delete on public.group_buy_members for delete to authenticated using (user_id = auth.uid());

-- polls: votes are private (only own vote readable); results via poll_results()
create policy polls_select on public.polls for select to authenticated using (public.is_member(building_id));
create policy polls_insert on public.polls for insert to authenticated with check (public.is_member(building_id));
create policy polls_update on public.polls for update to authenticated
  using (creator_id = auth.uid() or public.is_manager(building_id)) with check (public.is_member(building_id));
create policy polls_delete on public.polls for delete to authenticated using (creator_id = auth.uid() or public.is_manager(building_id));
create policy poll_votes_select on public.poll_votes for select to authenticated using (user_id = auth.uid());
create policy poll_votes_insert on public.poll_votes for insert to authenticated with check (public.is_member(building_id));
create policy poll_votes_update on public.poll_votes for update to authenticated using (user_id = auth.uid()) with check (public.is_member(building_id));

-- events
create policy events_select on public.events for select to authenticated using (public.is_member(building_id));
create policy events_insert on public.events for insert to authenticated with check (public.is_member(building_id));
create policy events_update on public.events for update to authenticated
  using (creator_id = auth.uid() or public.is_manager(building_id)) with check (public.is_member(building_id));
create policy events_delete on public.events for delete to authenticated using (creator_id = auth.uid() or public.is_manager(building_id));

-- committee
create policy documents_select on public.documents for select to authenticated
  using (public.is_member(building_id) and (not committee_only or public.is_manager(building_id)));
create policy documents_insert on public.documents for insert to authenticated with check (public.is_manager(building_id));
create policy documents_update on public.documents for update to authenticated using (public.is_manager(building_id)) with check (public.is_manager(building_id));
create policy documents_delete on public.documents for delete to authenticated using (public.is_manager(building_id));
create policy finance_entries_select on public.finance_entries for select to authenticated
  using (public.is_manager(building_id) or (public.is_member(building_id)
         and exists (select 1 from buildings b where b.id = building_id and b.finance_public)));
create policy finance_entries_insert on public.finance_entries for insert to authenticated with check (public.is_manager(building_id));
create policy finance_entries_update on public.finance_entries for update to authenticated using (public.is_manager(building_id)) with check (public.is_manager(building_id));
create policy finance_entries_delete on public.finance_entries for delete to authenticated using (public.is_manager(building_id));
-- decisions are visible to all residents (transparency); tasks to committee only
create policy committee_tasks_select on public.committee_tasks for select to authenticated
  using (public.is_manager(building_id) or (kind = 'decision' and public.is_member(building_id)));
create policy committee_tasks_insert on public.committee_tasks for insert to authenticated with check (public.is_manager(building_id));
create policy committee_tasks_update on public.committee_tasks for update to authenticated using (public.is_manager(building_id)) with check (public.is_manager(building_id));
create policy committee_tasks_delete on public.committee_tasks for delete to authenticated using (public.is_manager(building_id));

-- messages: only sender and recipient
create policy messages_select on public.messages for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_member(building_id));
create policy messages_update on public.messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
grant execute on function public.poll_results(uuid) to authenticated;

-- =====================================================================
-- 10. Storage: allow PDFs; committee-only documents live under <building>/<user>/private/…
-- =====================================================================
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','application/pdf'],
                           file_size_limit = 10485760
where id = 'building-media';

drop policy if exists media_select on storage.objects;
create policy media_select on storage.objects for select to authenticated
  using (bucket_id = 'building-media'
         and public.is_member(((storage.foldername(name))[1])::uuid)
         and (coalesce((storage.foldername(name))[3], '') <> 'private'
              or public.is_manager(((storage.foldername(name))[1])::uuid)));

-- =====================================================================
-- 11. Realtime
-- =====================================================================
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['parking_offers','pros','pro_reviews','group_buys','group_buy_members','polls','poll_votes',
                             'events','documents','finance_entries','committee_tasks','messages','buildings'] loop
      begin execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null; end;
    end loop;
  end if;
end $$;

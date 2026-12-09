-- Fix: a committee member/admin requesting someone else's parking spot was treated as the owner,
-- so the request had no requester and approval failed. Run once in Supabase → SQL Editor.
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

-- Realtime on buildings: when the committee switches finance transparency, residents' screens update live.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.buildings;
    exception when duplicate_object then null; end;
  end if;
end $$;

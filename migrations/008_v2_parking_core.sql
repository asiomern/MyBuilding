-- =====================================================================
-- 008 (V2): parking core - automatic atomic reservation, early release, 48-hour limit.
-- ADDITIVE: no row is changed or deleted. Existing statuses keep their meaning.
-- Runs in the TEST project now; in production only together with the V2 client (with your approval).
-- =====================================================================

-- 1. New optional columns (nullable: existing rows untouched)
alter table public.parking_offers add column if not exists booked_at   timestamptz;
alter table public.parking_offers add column if not exists released_at timestamptz;

-- 2. Allow two more statuses: 'ended' (released early / finished) and 'expired'. Wider check = old rows stay valid.
alter table public.parking_offers drop constraint if exists parking_offers_status_check;
alter table public.parking_offers add constraint parking_offers_status_check
  check (status in ('available','pending','booked','cancelled','ended','expired'));

-- 3. Guard: same rules as before, plus (a) new offers may start at most 48 hours ahead,
--    (b) the reserve/release functions below are the only way to reach booked/ended as a non-owner.
create or replace function public.guard_parking() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.owner_id := uid; new.status := 'available'; new.requested_by := null; new.booked_at := null; new.released_at := null;
    if uid is not null and new.starts_at > now() + interval '48 hours' then
      raise exception 'אפשר לפרסם חניה עד 48 שעות מראש';
    end if;
    if uid is not null and new.ends_at <= now() then raise exception 'שעת הסיום כבר עברה'; end if;
    return new;
  end if;
  if uid is null or current_setting('mybuilding.parking_rpc', true) = '1' then return new; end if;
  if new.building_id <> old.building_id or new.owner_id <> old.owner_id then raise exception 'immutable columns'; end if;
  if uid = old.owner_id then
    if new.status = 'available' then new.requested_by := null; new.request_note := ''; end if;
    if new.status = 'booked' and old.status not in ('pending','booked') then raise exception 'nothing to approve'; end if;
  elsif old.status = 'available' and new.status = 'pending' then
    new.requested_by := uid;
    if new.spot_label <> old.spot_label or new.starts_at <> old.starts_at or new.ends_at <> old.ends_at or new.note <> old.note then
      raise exception 'forbidden';
    end if;
  elsif old.requested_by = uid and old.status in ('pending','booked') and new.status = 'available' then
    new.requested_by := null; new.request_note := '';
  elsif public.is_manager(old.building_id) then
    if new.status = 'available' then new.requested_by := null; new.request_note := ''; end if;
  else
    raise exception 'forbidden';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- 4. Reserve: one tap, atomic. Two residents at once -> only the first gets the row.
create or replace function public.reserve_parking(p_offer uuid) returns public.parking_offers
language plpgsql security definer set search_path = public as $$
declare r public.parking_offers;
begin
  perform set_config('mybuilding.parking_rpc', '1', true);
  update public.parking_offers set status = 'booked', requested_by = auth.uid(), booked_at = now(), updated_at = now()
   where id = p_offer and status = 'available' and ends_at > now() and owner_id <> auth.uid()
     and public.is_member(building_id)
  returning * into r;
  perform set_config('mybuilding.parking_rpc', '0', true);
  if r.id is null then raise exception 'taken: אופס, מישהו הקדים אותך. החניה כבר נתפסה'; end if;
  insert into public.notifications(user_id, building_id, type, title, link)
  values (r.owner_id, r.building_id, 'parking_booked',
          coalesce((select display_name from public.memberships where building_id = r.building_id and user_id = auth.uid()), 'שכן/ה')
          || ' תפס/ה את החניה שלך (' || r.spot_label || ')', '#/parking');
  return r;
end $$;

-- 5. Early release by the resident who booked: >= 60 min left -> available again, else ended.
create or replace function public.release_parking(p_offer uuid) returns public.parking_offers
language plpgsql security definer set search_path = public as $$
declare r public.parking_offers; reopen boolean;
begin
  select * into r from public.parking_offers where id = p_offer and requested_by = auth.uid() and status = 'booked' for update;
  if r.id is null then raise exception 'not your booking'; end if;
  reopen := r.ends_at - now() >= interval '60 minutes';
  perform set_config('mybuilding.parking_rpc', '1', true);
  update public.parking_offers
     set status = case when reopen then 'available' else 'ended' end,
         requested_by = case when reopen then null else requested_by end,
         booked_at = case when reopen then null else booked_at end,
         released_at = now(), updated_at = now()
   where id = p_offer returning * into r;
  perform set_config('mybuilding.parking_rpc', '0', true);
  insert into public.notifications(user_id, building_id, type, title, link)
  values (r.owner_id, r.building_id, 'parking_released', 'החניה שלך (' || r.spot_label || ') התפנתה', '#/parking');
  return r;
end $$;

revoke all on function public.reserve_parking(uuid), public.release_parking(uuid) from public, anon;
grant execute on function public.reserve_parking(uuid), public.release_parking(uuid) to authenticated, service_role;

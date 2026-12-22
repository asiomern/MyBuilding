-- 011: tell the resident who booked a spot when that booked spot is cancelled (deleted).
-- Additive only: one trigger function + trigger, and one new 'always' type. No data changes.
-- Rollback: 011_parking_cancel_notify_rollback.sql

-- 1. New type 'parking_cancelled' is about MY booking -> 'always' (cannot be switched off)
create or replace function public.notif_category(t text) returns text
language sql immutable as $$
  select case
    when t in ('test_push','parking_booked','parking_released','parking_approved','parking_declined','parking_request','parking_cancelled') then 'always'
    when t = 'parking_free' then 'parking_free'
    when t = 'help_new' then 'help'
    when t = 'give_new' then 'give'
    when t in ('announcement','document','event_meeting','event_maintenance','event_outage') then 'building'
    when t in ('poll','group_buy') then 'community'
    when t = 'message' then 'messages'
    else 'personal' end $$;

-- 2. AFTER DELETE: runs only when the delete really happened (RLS passed, row gone),
--    once per deleted row -> one notification, to the taker only.
--    Silent for: system/maintenance deletes (no signed-in user), expired spots,
--    a taker deleting it themselves, and cascades from a deleted building.
create or replace function public.notify_parking_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or old.status <> 'booked' or old.requested_by is null
     or old.requested_by = uid or old.ends_at <= now() then
    return old;
  end if;
  if not exists (select 1 from public.buildings where id = old.building_id)
     or not exists (select 1 from public.memberships where building_id = old.building_id
                    and user_id = old.requested_by and status = 'approved') then
    return old;
  end if;
  insert into public.notifications(user_id, building_id, type, title, link)
  values (old.requested_by, old.building_id, 'parking_cancelled',
          'החניה שהזמנת (' || old.spot_label || ') בוטלה על ידי '
          || case when uid = old.owner_id then 'בעל החניה' else 'ועד הבית' end,
          '#/parking');
  return old;
end $$;

revoke all on function public.notify_parking_cancelled() from public, anon, authenticated;

drop trigger if exists parking_cancelled_notify on public.parking_offers;
create trigger parking_cancelled_notify after delete on public.parking_offers
  for each row execute function public.notify_parking_cancelled();

-- Rollback of 011: remove the trigger/function, restore the 009 category list. No data touched.
drop trigger if exists parking_cancelled_notify on public.parking_offers;
drop function if exists public.notify_parking_cancelled();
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

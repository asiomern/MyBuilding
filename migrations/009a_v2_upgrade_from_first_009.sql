-- =====================================================================
-- 009a: upgrade from the FIRST version of 009 (mark in profiles.onboarded_v2_at)
--       to the current version (mark in the table public.onboarding_v2).
-- TEST project only (the first version of 009 never ran in production).
-- Run it AFTER the current 009_v2_onboarding_push.sql.
--   1. moves every existing mark from the column into onboarding_v2 (nothing is lost),
--   2. removes the column profiles.onboarded_v2_at (only 009 ever used it).
-- No other column, row or permission is touched.
-- Safe to run more than once: if the column is already gone it does nothing.
-- LOCKS: dropping a column needs ACCESS EXCLUSIVE on profiles. This transaction holds no other lock
-- before it, and asks with NOWAIT (retry every 0.2 s, ~20 s at most), so it never waits while holding
-- a lock: no deadlock with Supabase's Splinter checks or the app. If profiles stays busy: clean error, nothing changed.
-- =====================================================================
begin;
do $$
declare tries int := 0; moved int := 0;
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'profiles' and column_name = 'onboarded_v2_at') then
    raise notice '009a: nothing to do (the old column is not there)';
    return;
  end if;
  if to_regclass('public.onboarding_v2') is null then
    raise exception '009a: run the current 009_v2_onboarding_push.sql first. Nothing was changed.';
  end if;
  loop
    begin
      lock table public.profiles in access exclusive mode nowait;
      exit;
    exception when lock_not_available then
      tries := tries + 1;
      if tries >= 100 then raise exception '009a: profiles is busy right now. Nothing was changed. Try again in a minute.'; end if;
      perform pg_sleep(0.2);
    end;
  end loop;
  execute 'insert into public.onboarding_v2 (user_id, done_at)
           select id, onboarded_v2_at from public.profiles where onboarded_v2_at is not null
           on conflict (user_id) do nothing';
  get diagnostics moved = row_count;
  execute 'alter table public.profiles drop column onboarded_v2_at';
  raise notice '009a: % mark(s) moved, old column removed', moved;
end $$;
commit;

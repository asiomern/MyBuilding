-- 012 – turn the server-side sign-up refusal back on (after 012_privacy_consent_pause_enforcement.sql).
-- Only once the live app has the consent box again (v15 or later). Records are untouched.
begin;
drop trigger if exists on_auth_user_consent_required on auth.users;
create trigger on_auth_user_consent_required before insert on auth.users
  for each row execute function public.require_signup_consent();
commit;

-- 012: record consent to the privacy policy (who, when, which version). Additive only, no data changes.
-- Nobody is marked as having consented: rows are created only by the person's own act –
--   (a) at sign-up, when the sign-up form sent the current version (the box must be ticked to submit), or
--   (b) in the app, by tapping "קראתי ואני מאשר/ת" (accept_privacy_policy()).
-- Clients cannot insert/update/delete rows directly, cannot choose the time, and cannot write for anyone else.
-- Server-side enforcement: a new account cannot be created unless the sign-up carried the current version
-- (on_auth_user_consent_required, BEFORE INSERT). Accounts created by an administrator must carry it as well.
-- Stored per consent: user id, version, time, source – nothing else (no IP, device or e-mail).
-- Rollback: 012_privacy_consent_rollback.sql

create table if not exists public.privacy_consents (
  user_id        uuid        not null references auth.users(id) on delete cascade,
  policy_version text        not null,
  accepted_at    timestamptz not null default now(),
  source         text        not null check (source in ('signup', 'in_app')),
  primary key (user_id, policy_version)
);
alter table public.privacy_consents enable row level security;
revoke all on public.privacy_consents from public, anon, authenticated;
grant select on public.privacy_consents to authenticated;          -- read only, own rows (policy below)
grant select on public.privacy_consents to service_role;           -- weekly backup reads every table
drop policy if exists privacy_consents_select_own on public.privacy_consents;
create policy privacy_consents_select_own on public.privacy_consents
  for select to authenticated using (user_id = auth.uid());

-- The version in force. Publishing a changed policy = a new migration that changes this value.
create or replace function public.privacy_policy_version() returns text
language sql immutable as $$ select '1'::text $$;
grant execute on function public.privacy_policy_version() to anon, authenticated, service_role;

-- (b) in-app acceptance by the signed-in person, for the current version only; the server sets the time.
create or replace function public.accept_privacy_policy(p_version text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t timestamptz;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_version is distinct from public.privacy_policy_version() then
    raise exception 'stale: גרסת המדיניות התעדכנה. רענן/י את המסך ונסה/י שוב';
  end if;
  insert into public.privacy_consents (user_id, policy_version, source) values (uid, p_version, 'in_app')
  on conflict (user_id, policy_version) do nothing;
  select accepted_at into t from public.privacy_consents where user_id = uid and policy_version = p_version;
  return t;
end $$;
revoke all on function public.accept_privacy_policy(text) from public, anon;
grant execute on function public.accept_privacy_policy(text) to authenticated;

-- (a) sign-up: the form sends {privacy_version} only when the box is ticked. Recorded at account creation.
create or replace function public.record_signup_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ->> 'privacy_version' = public.privacy_policy_version() then
    insert into public.privacy_consents (user_id, policy_version, source)
    values (new.id, public.privacy_policy_version(), 'signup')
    on conflict (user_id, policy_version) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.record_signup_consent() from public, anon, authenticated;
drop trigger if exists on_auth_user_consent on auth.users;
create trigger on_auth_user_consent after insert on auth.users
  for each row execute function public.record_signup_consent();

-- Enforcement on the server (not only in the form): refuse to create an account without consent to the current version.
create or replace function public.require_signup_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ->> 'privacy_version' is distinct from public.privacy_policy_version() then
    raise exception 'privacy_consent_required: כדי לפתוח חשבון צריך לאשר את מדיניות הפרטיות';
  end if;
  return new;
end $$;
revoke all on function public.require_signup_consent() from public, anon, authenticated;
drop trigger if exists on_auth_user_consent_required on auth.users;
create trigger on_auth_user_consent_required before insert on auth.users
  for each row execute function public.require_signup_consent();

-- (c) sign-ups made by the new app (v15+) BEFORE this migration ran: the box was ticked and the form stored
-- privacy_version in the account, but there was no table yet. Record them now, at their real sign-up time.
-- Only accounts created from 2026-12-23 (no live version sent privacy_version before that) – existing residents
-- are never marked. Idempotent: re-running adds nothing.
insert into public.privacy_consents (user_id, policy_version, accepted_at, source)
select u.id, public.privacy_policy_version(), u.created_at, 'signup'
from auth.users u
where u.raw_user_meta_data ->> 'privacy_version' = public.privacy_policy_version()
  and u.created_at >= timestamptz '2026-12-23 00:00:00+00'
on conflict (user_id, policy_version) do nothing;

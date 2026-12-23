-- 012: record consent to the privacy policy AND to the terms of use – each document separately, with its own version
-- and time (who, when, which version). Additive and idempotent: re-running never deletes or changes existing records.
-- Nobody is marked as having consented: rows are created only by the person's own act –
--   (a) at sign-up, when the sign-up form sent the current version (the box must be ticked to submit), or
--   (b) in the app, by tapping "קראתי ואני מאשר/ת" (accept_legal_documents(): both documents; accept_privacy_policy()
--       remains for older app versions and records the privacy policy only).
-- Clients cannot insert/update/delete rows directly, cannot choose the time, and cannot write for anyone else.
-- Server-side enforcement: a new account cannot be created unless the sign-up carried BOTH current versions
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

-- Terms of use: same rules, separate table (each document keeps its own version and time).
create table if not exists public.terms_consents (
  user_id       uuid        not null references auth.users(id) on delete cascade,
  terms_version text        not null,
  accepted_at   timestamptz not null default now(),
  source        text        not null check (source in ('signup', 'in_app')),
  primary key (user_id, terms_version)
);
alter table public.terms_consents enable row level security;
revoke all on public.terms_consents from public, anon, authenticated;
grant select on public.terms_consents to authenticated;
grant select on public.terms_consents to service_role;
drop policy if exists terms_consents_select_own on public.terms_consents;
create policy terms_consents_select_own on public.terms_consents
  for select to authenticated using (user_id = auth.uid());
create or replace function public.terms_version() returns text
language sql immutable as $$ select '1'::text $$;
grant execute on function public.terms_version() to anon, authenticated, service_role;

-- In-app acceptance of BOTH documents (current versions only), by the signed-in person; the server sets the times.
-- Idempotent: an existing record keeps its original time.
create or replace function public.accept_legal_documents(p_privacy text, p_terms text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t timestamptz;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_privacy is distinct from public.privacy_policy_version() or p_terms is distinct from public.terms_version() then
    raise exception 'stale: גרסת המסמכים התעדכנה. רענן/י את המסך ונסה/י שוב';
  end if;
  insert into public.privacy_consents (user_id, policy_version, source) values (uid, p_privacy, 'in_app')
  on conflict (user_id, policy_version) do nothing;
  insert into public.terms_consents (user_id, terms_version, source) values (uid, p_terms, 'in_app')
  on conflict (user_id, terms_version) do nothing;
  select accepted_at into t from public.terms_consents where user_id = uid and terms_version = p_terms;
  return t;
end $$;
revoke all on function public.accept_legal_documents(text, text) from public, anon;
grant execute on function public.accept_legal_documents(text, text) to authenticated;

-- (a) sign-up: the form sends {privacy_version, terms_version} only when the box is ticked. Recorded at account
-- creation, from the sign-up itself (each document separately).
create or replace function public.record_signup_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ->> 'privacy_version' = public.privacy_policy_version() then
    insert into public.privacy_consents (user_id, policy_version, source)
    values (new.id, public.privacy_policy_version(), 'signup')
    on conflict (user_id, policy_version) do nothing;
  end if;
  if new.raw_user_meta_data ->> 'terms_version' = public.terms_version() then
    insert into public.terms_consents (user_id, terms_version, source)
    values (new.id, public.terms_version(), 'signup')
    on conflict (user_id, terms_version) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.record_signup_consent() from public, anon, authenticated;
drop trigger if exists on_auth_user_consent on auth.users;
create trigger on_auth_user_consent after insert on auth.users
  for each row execute function public.record_signup_consent();

-- Enforcement on the server (not only in the form): refuse to create an account without consent to BOTH current
-- versions. In production it is paused right after this migration and turned on on the effective date (runbook, plan B).
create or replace function public.require_signup_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ->> 'privacy_version' is distinct from public.privacy_policy_version()
     or new.raw_user_meta_data ->> 'terms_version' is distinct from public.terms_version() then
    raise exception 'privacy_consent_required: כדי לפתוח חשבון צריך לאשר את תנאי השימוש ואת מדיניות הפרטיות';
  end if;
  return new;
end $$;
revoke all on function public.require_signup_consent() from public, anon, authenticated;
drop trigger if exists on_auth_user_consent_required on auth.users;
create trigger on_auth_user_consent_required before insert on auth.users
  for each row execute function public.require_signup_consent();

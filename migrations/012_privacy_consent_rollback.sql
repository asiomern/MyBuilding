-- Rollback of 012 (ONLY with explicit approval). NOTE: drops the consent records themselves (both documents) (export them first if they must be kept).
drop trigger if exists on_auth_user_consent_required on auth.users;
drop function if exists public.require_signup_consent();
drop trigger if exists on_auth_user_consent on auth.users;
drop function if exists public.record_signup_consent();
drop function if exists public.accept_legal_documents(text, text);
drop function if exists public.accept_privacy_policy(text);
drop function if exists public.privacy_policy_version();
drop function if exists public.terms_version();
drop table if exists public.terms_consents;
drop table if exists public.privacy_consents;

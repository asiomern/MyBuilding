-- 012 – SAFE ROLLBACK (preferred): pause ONLY the server-side sign-up refusal. Nothing is deleted.
-- Use when the app must go back to a version without the consent box (e.g. live back to v13) after 012 ran:
-- v13 does not send privacy_version, so with enforcement on, nobody could open an account from it.
-- Kept: the privacy_consents table and EVERY consent record, accept_privacy_policy, and the AFTER INSERT
-- trigger that still records consent for sign-ups that do send the current version.
-- Re-enable later with: migrations/012_privacy_consent_resume_enforcement.sql
-- (012_privacy_consent_rollback.sql removes everything, including records: only with explicit approval.)
begin;
drop trigger if exists on_auth_user_consent_required on auth.users;
commit;

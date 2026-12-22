-- =====================================================================
-- 010: lets the send-push Edge Function remove devices that no longer exist (Apple/Google answer 404/410).
-- Production has no write grants for service_role (migration 005 was never applied there, by design),
-- so without this the cleanup DELETE in send-push fails and dead devices are retried forever.
-- ADDITIVE ONLY: one privilege, on one table, for the server-side role. No data is read, changed or deleted.
-- Safe to run more than once. Production: only together with the Push activation, with approval.
-- Rollback: revoke delete on public.push_subscriptions from service_role;
-- =====================================================================
grant delete on public.push_subscriptions to service_role;

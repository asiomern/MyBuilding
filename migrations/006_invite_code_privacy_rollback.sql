-- =====================================================================
-- Rollback of 006 — ONLY if production must return to the V1 client after V2 went live.
-- Restores the V1 read access to public.buildings (V1 loads buildings(*)); keeps get_invite_code (harmless).
-- No data is changed or deleted. Safe to run more than once. Not run anywhere yet.
-- =====================================================================
grant select on public.buildings to authenticated;

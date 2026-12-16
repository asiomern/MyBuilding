-- =====================================================================
-- 006: the building invite code is visible ONLY to the committee / admin.
-- Before: any approved resident could read buildings.invite_code through the API.
-- After:  column-level privileges hide it; managers get it via get_invite_code().
-- No data is changed or deleted. Safe to run more than once.
-- ⚠ PRODUCTION: apply together with the V2 client (it selects explicit columns).
--   The V1 client uses buildings(*) and would fail to load buildings after this.
-- ⚠ New columns added to public.buildings later must be granted explicitly below.
-- =====================================================================
revoke select on public.buildings from authenticated, anon;
grant select (id, name, address, created_by, created_at, finance_public) on public.buildings to authenticated;

create or replace function public.get_invite_code(p_building uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_manager(p_building) then raise exception 'forbidden'; end if;
  return (select invite_code from public.buildings where id = p_building);
end $$;
revoke all on function public.get_invite_code(uuid) from public, anon;
grant execute on function public.get_invite_code(uuid) to authenticated, service_role;

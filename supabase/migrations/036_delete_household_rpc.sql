-- Hearth migration 036: Member-authorized permanent household deletion RPC
-- Supports Apple App Review Guideline 5.1.1(v) (in-app account/data deletion).
-- Idempotent. Strictly restricted to authenticated members of the target household.

create or replace function private.delete_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_household is null or not private.is_member(p_household) then
    raise exception 'Not a member of this hearth';
  end if;

  delete from public.households where id = p_household;
end;
$$;

revoke all on function private.delete_household(uuid) from public, anon;
grant execute on function private.delete_household(uuid) to authenticated, service_role;

create or replace function public.delete_household(p_household uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.delete_household(p_household);
$$;

revoke all on function public.delete_household(uuid) from public, anon;
grant execute on function public.delete_household(uuid) to authenticated;

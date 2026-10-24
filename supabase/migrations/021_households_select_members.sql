-- Narrow household visibility: direct select on households is restricted to members.
drop policy if exists households_select on public.households;
create policy households_select on public.households
  for select to authenticated
  using ((select private.is_member(id)));

-- Helper function to list all households for family sharing,
-- only accessible when caller is a member of at least one household.
create or replace function public.list_family_households()
returns table (id uuid, name text)
language sql
security definer
set search_path = ''
as $$
  select h.id, h.name
  from public.households h
  where exists (
    select 1
    from public.household_members hm
    where hm.user_id = auth.uid()
  )
  order by h.name;
$$;

revoke all on function public.list_family_households() from public, anon;
grant execute on function public.list_family_households() to authenticated;

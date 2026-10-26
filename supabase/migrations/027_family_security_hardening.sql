-- Hearth migration 027: Family security hardening
-- Idempotent where possible.

-- 1a. Hardcoded family households (Gage & Alexa hearth + Mom hearth)
create or replace function private.family_households()
returns setof uuid
language sql
immutable
set search_path = ''
as $$
  values
    ('f81ab9b2-0de0-4451-afc1-ce767859de41'::uuid),
    ('b26c69c0-5a09-4a6b-b0aa-df640201524a'::uuid);
$$;

revoke all on function private.family_households() from public, anon;
grant execute on function private.family_households() to authenticated;

-- 1b. Check if target household is a family peer of caller
create or replace function private.is_family_peer(p_household uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.family_households() fh
    where fh = p_household
  )
  and exists (
    select 1
    from public.household_members hm
    where hm.user_id = auth.uid()
      and hm.household_id in (select private.family_households())
  );
$$;

revoke all on function private.is_family_peer(uuid) from public, anon;
grant execute on function private.is_family_peer(uuid) to authenticated;

-- 1c. Replace public.list_family_households()
create or replace function public.list_family_households()
returns table (id uuid, name text)
language sql
security definer
set search_path = ''
as $$
  select h.id, h.name
  from public.households h
  where private.is_member(h.id)
  union
  select h.id, h.name
  from public.households h
  where private.is_family_peer(h.id)
  order by name;
$$;

revoke all on function public.list_family_households() from public, anon;
grant execute on function public.list_family_households() to authenticated;

-- 1d. Replace private.reseed_starter(p_household uuid)
create or replace function private.reseed_starter(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (private.is_member(p_household) or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Not a member of this hearth';
  end if;
  perform private.seed_household(p_household);
end;
$$;

revoke all on function private.reseed_starter(uuid) from public, anon;
grant execute on function private.reseed_starter(uuid) to authenticated;

-- 1e. event_shares: drop and recreate policy event_shares_insert
drop policy if exists event_shares_insert on public.event_shares;
create policy event_shares_insert on public.event_shares
  for insert to authenticated
  with check (
    (select private.is_member(private.event_household(event_id)))
    and (
      (select private.is_member(household_id))
      or (select private.is_family_peer(household_id))
    )
  );

-- 1f. events: drop and recreate policies events_insert and events_update
drop policy if exists events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated
  with check (
    (select private.is_member(household_id))
    and (
      shared_with_household_id is null
      or (select private.is_member(shared_with_household_id))
      or (select private.is_family_peer(shared_with_household_id))
    )
  );

drop policy if exists events_update on public.events;
create policy events_update on public.events
  for update to authenticated
  using ((select private.is_member(household_id)))
  with check (
    (select private.is_member(household_id))
    and (
      shared_with_household_id is null
      or (select private.is_member(shared_with_household_id))
      or (select private.is_family_peer(shared_with_household_id))
    )
  );

-- 1g. recipes: drop and recreate recipes_select
drop policy if exists recipes_select on public.recipes;
create policy recipes_select on public.recipes
  for select to authenticated
  using (
    (select private.is_member(household_id))
    or (
      is_shared = true
      and (select private.is_family_peer(household_id))
    )
  );

-- 1h. Revoke permissions
revoke all on public.event_shares from anon;
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- 1i. Display RPCs explicit permissions
revoke execute on function public.get_display_data(text) from public;
grant execute on function public.get_display_data(text) to anon, authenticated;

revoke execute on function public.display_mark_chore_done(text, uuid) from public;
grant execute on function public.display_mark_chore_done(text, uuid) to anon, authenticated;

revoke execute on function public.display_post_message(text, text) from public;
grant execute on function public.display_post_message(text, text) to anon, authenticated;

revoke execute on function public.display_recent_pip_messages(text) from public;
grant execute on function public.display_recent_pip_messages(text) to anon, authenticated;

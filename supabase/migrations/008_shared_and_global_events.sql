-- Hearth Migration: Global Calendar & Cross-Household Event Sharing
-- Idempotent: safe to run in Supabase SQL editor.
-- Path: supabase/migrations/008_shared_and_global_events.sql

-- 1. Add share_scope and shared_with_household_id to public.events
alter table public.events
  add column if not exists share_scope text not null default 'private' check (share_scope in ('private', 'global', 'household')),
  add column if not exists shared_with_household_id uuid references public.households (id) on delete set null;

create index if not exists events_share_idx on public.events (share_scope, shared_with_household_id);

-- 2. Update events_select RLS policy so members can read their own events,
-- global events, or events shared explicitly with their household.
drop policy if exists events_select on public.events;
create policy events_select on public.events for select to authenticated
  using (
    (select private.is_member(household_id))
    or share_scope = 'global'
    or (share_scope = 'household' and (select private.is_member(shared_with_household_id)))
  );

-- Keep insert, update, and delete restricted to the owner household only
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check ((select private.is_member(household_id)));

drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));

drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated
  using ((select private.is_member(household_id)));

-- 3. Allow authenticated users to view household names for cross-family sharing
drop policy if exists households_select on public.households;
create policy households_select on public.households for select to authenticated
  using (true);

-- 4. Helper RPC function to list family households safely
create or replace function public.list_family_households()
returns table (id uuid, name text)
language sql
security definer
set search_path = ''
as $$
  select h.id, h.name from public.households h order by h.name;
$$;

grant execute on function public.list_family_households() to authenticated, service_role;

-- Hearth Migration: Event Shares for Multi-Family Calendar Sharing
-- Idempotent: safe to run in Supabase SQL editor.
-- Path: supabase/migrations/018_event_shares.sql

-- 1. Create public.event_shares join table
create table if not exists public.event_shares (
  event_id uuid references public.events (id) on delete cascade,
  household_id uuid references public.households (id) on delete cascade,
  primary key (event_id, household_id)
);

create index if not exists event_shares_household_idx on public.event_shares (household_id);

-- 2. Helper function to check owning household of an event
create or replace function private.event_household(p_event_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.household_id from public.events e where e.id = p_event_id;
$$;

revoke all on function private.event_household(uuid) from public, anon;
grant execute on function private.event_household(uuid) to authenticated, service_role;

-- 3. Enable RLS and define policies on public.event_shares
alter table public.event_shares enable row level security;

drop policy if exists event_shares_select on public.event_shares;
create policy event_shares_select on public.event_shares for select to authenticated
  using (
    (select private.is_member(household_id))
    or (select private.is_member(private.event_household(event_id)))
  );

drop policy if exists event_shares_insert on public.event_shares;
create policy event_shares_insert on public.event_shares for insert to authenticated
  with check ((select private.is_member(private.event_household(event_id))));

drop policy if exists event_shares_delete on public.event_shares;
create policy event_shares_delete on public.event_shares for delete to authenticated
  using ((select private.is_member(private.event_household(event_id))));

grant select, insert, update, delete on public.event_shares to authenticated, service_role;

-- 4. Replace events_select RLS policy so:
-- - members can read their own events
-- - members can read events shared specifically with their household (share_scope = 'household')
-- - members can read events shared with their household via event_shares
-- Note: 'global' NO LONGER grants access to everyone.
drop policy if exists events_select on public.events;
create policy events_select on public.events for select to authenticated
  using (
    (select private.is_member(household_id))
    or (share_scope = 'household' and (select private.is_member(shared_with_household_id)))
    or exists (
      select 1 from public.event_shares es
      where es.event_id = events.id
        and (select private.is_member(es.household_id))
    )
  );

-- 5. Data migration:
-- Convert any remaining share_scope='global' events to share_scope='private'
-- (visible only to their own household's members). No event_shares rows inserted.
update public.events
set share_scope = 'private'
where share_scope = 'global';

alter table public.events drop constraint if exists events_share_scope_check;
alter table public.events add constraint events_share_scope_check check (share_scope in ('private', 'household', 'multi'));

-- 6. Add event_shares to supabase_realtime publication if events is in it
do $$
begin
  if exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'events'
  ) then
    begin
      alter publication supabase_realtime add table public.event_shares;
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end if;
end $$;

-- Hearth Migration: Calendar sync ignores and device calendar event tracking
-- Idempotent: safe to run multiple times in Supabase SQL editor.
-- Path: supabase/migrations/013_calendar_sync_ignores.sql

-- 1. Add source, external_id, external_calendar_id to public.events
alter table public.events
  add column if not exists source text not null default 'manual' check (source in ('manual', 'device')),
  add column if not exists external_id text,
  add column if not exists external_calendar_id text;

-- 2. Create partial unique index on (household_id, external_id)
create unique index if not exists events_household_external_id_key
  on public.events (household_id, external_id)
  where external_id is not null;

-- 3. Create public.event_sync_ignores table
create table if not exists public.event_sync_ignores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  external_id text not null,
  title text,
  created_at timestamptz not null default now(),
  constraint event_sync_ignores_household_external_id_key unique (household_id, external_id)
);

-- RLS for event_sync_ignores
revoke all on table public.event_sync_ignores from anon, authenticated;
grant select, insert, delete on public.event_sync_ignores to authenticated;
grant select, insert, delete on public.event_sync_ignores to service_role;

alter table public.event_sync_ignores enable row level security;
alter table public.event_sync_ignores force row level security;

drop policy if exists event_sync_ignores_select on public.event_sync_ignores;
create policy event_sync_ignores_select on public.event_sync_ignores for select to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists event_sync_ignores_insert on public.event_sync_ignores;
create policy event_sync_ignores_insert on public.event_sync_ignores for insert to authenticated
  with check ((select private.is_member(household_id)));

drop policy if exists event_sync_ignores_delete on public.event_sync_ignores;
create policy event_sync_ignores_delete on public.event_sync_ignores for delete to authenticated
  using ((select private.is_member(household_id)));

-- 4. Delete event function
create or replace function public.delete_event(p_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_external_id text;
  v_title text;
  v_deleted int := 0;
begin
  select household_id, external_id, title
    into v_household_id, v_external_id, v_title
    from public.events
   where id = p_id;

  if not found or auth.uid() is null or not private.is_member(v_household_id) then
    raise exception 'not allowed';
  end if;

  if v_external_id is not null then
    insert into public.event_sync_ignores (household_id, external_id, title)
    values (v_household_id, v_external_id, v_title)
    on conflict do nothing;
  end if;

  delete from public.events where id = p_id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.delete_event(uuid) from public, anon;
grant execute on function public.delete_event(uuid) to authenticated;

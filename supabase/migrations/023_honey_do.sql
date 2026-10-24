-- Honey-Do list items and details
-- Path: supabase/migrations/023_honey_do.sql

-- 1. Honey-do items table
create table if not exists public.honey_do_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  done boolean not null default false,
  done_at timestamptz,
  created_by uuid references public.people(id) on delete set null,
  created_at timestamptz not null default now(),
  notes text
);

create index if not exists honey_do_items_household_idx
  on public.honey_do_items (household_id, done, created_at);

revoke all on table public.honey_do_items from anon, authenticated;
grant select, insert, update, delete on public.honey_do_items to authenticated;
grant select, insert, update, delete on public.honey_do_items to service_role;

alter table public.honey_do_items enable row level security;
alter table public.honey_do_items force row level security;

drop policy if exists honey_do_items_select on public.honey_do_items;
create policy honey_do_items_select on public.honey_do_items for select to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists honey_do_items_insert on public.honey_do_items;
create policy honey_do_items_insert on public.honey_do_items for insert to authenticated
  with check ((select private.is_member(household_id)));

drop policy if exists honey_do_items_update on public.honey_do_items;
create policy honey_do_items_update on public.honey_do_items for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));

drop policy if exists honey_do_items_delete on public.honey_do_items;
create policy honey_do_items_delete on public.honey_do_items for delete to authenticated
  using ((select private.is_member(household_id)));

-- 2. Honey-do details child table
create table if not exists public.honey_do_details (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  item_id uuid not null references public.honey_do_items(id) on delete cascade,
  kind text not null check (kind in ('note', 'part', 'link')),
  body text,
  part_name text,
  part_number text,
  where_to_buy text,
  link_title text,
  url text,
  added_by_type text not null default 'person' check (added_by_type in ('person', 'assistant')),
  added_by_name text,
  person_id uuid references public.people(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint honey_do_details_kind_checks check (
    (kind = 'note' and body is not null) or
    (kind = 'part' and part_name is not null) or
    (kind = 'link' and url is not null)
  )
);

create index if not exists honey_do_details_item_idx
  on public.honey_do_details (item_id, created_at);

revoke all on table public.honey_do_details from anon, authenticated;
grant select, insert, update, delete on public.honey_do_details to authenticated;
grant select, insert, update, delete on public.honey_do_details to service_role;

alter table public.honey_do_details enable row level security;
alter table public.honey_do_details force row level security;

drop policy if exists honey_do_details_select on public.honey_do_details;
create policy honey_do_details_select on public.honey_do_details for select to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists honey_do_details_insert on public.honey_do_details;
create policy honey_do_details_insert on public.honey_do_details for insert to authenticated
  with check ((select private.is_member(household_id)));

drop policy if exists honey_do_details_update on public.honey_do_details;
create policy honey_do_details_update on public.honey_do_details for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));

drop policy if exists honey_do_details_delete on public.honey_do_details;
create policy honey_do_details_delete on public.honey_do_details for delete to authenticated
  using ((select private.is_member(household_id)));

-- 3. Triggers enforcing household membership
create or replace function private.enforce_honey_do_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null and not exists (
    select 1 from public.people p
    where p.id = new.created_by and p.household_id = new.household_id
  ) then
    raise exception 'Person is not in this hearth';
  end if;
  return new;
end;
$$;

grant execute on function private.enforce_honey_do_item() to authenticated, service_role;

drop trigger if exists honey_do_items_enforce on public.honey_do_items;
create trigger honey_do_items_enforce
  before insert or update on public.honey_do_items
  for each row execute function private.enforce_honey_do_item();

create or replace function private.enforce_honey_do_detail()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.honey_do_items i
    where i.id = new.item_id and i.household_id = new.household_id
  ) then
    raise exception 'Honey-do item is not in this hearth';
  end if;
  if new.person_id is not null and not exists (
    select 1 from public.people p
    where p.id = new.person_id and p.household_id = new.household_id
  ) then
    raise exception 'Person is not in this hearth';
  end if;
  return new;
end;
$$;

grant execute on function private.enforce_honey_do_detail() to authenticated, service_role;

drop trigger if exists honey_do_details_enforce on public.honey_do_details;
create trigger honey_do_details_enforce
  before insert or update on public.honey_do_details
  for each row execute function private.enforce_honey_do_detail();

-- 4. Publication subscription
do $$
begin
  if exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chores'
  ) then
    begin
      alter publication supabase_realtime add table public.honey_do_items;
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.honey_do_details;
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end if;
end $$;

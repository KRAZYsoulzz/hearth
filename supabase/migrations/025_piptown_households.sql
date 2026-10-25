-- Hearth migration 025: Pip Town per-household characters + status (DRAFT — NOT APPLIED; needs Gage's OK)
-- Idempotent. Household-scoped via private.is_member(household_id), same pattern as honey_do (023).
-- Assistants (e.g. Ember) sign in as household members via join_household, so they can write only their own household.

create table if not exists public.piptown_characters (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{1,40}$'),
  name text not null check (char_length(name) between 1 and 40),
  place text not null default 'town-hall' check (char_length(place) <= 40),
  look text not null default 'default' check (char_length(look) <= 40),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  constraint piptown_characters_household_slug_key unique (household_id, slug)
);

create table if not exists public.piptown_status (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  character_id uuid not null references public.piptown_characters (id) on delete cascade,
  activity text not null default '' check (char_length(activity) <= 80),
  status text not null default '' check (char_length(status) <= 280),
  needs_gage boolean not null default false,      -- "needs the household owner"; shows sign at front door
  ask text check (ask is null or char_length(ask) <= 280),
  overnight boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint piptown_status_character_key unique (character_id)
);

create index if not exists piptown_characters_household_idx on public.piptown_characters (household_id);
create index if not exists piptown_status_household_idx on public.piptown_status (household_id);

-- Keep status.household_id equal to its character's household
create or replace function private.piptown_status_household_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select c.household_id into new.household_id from public.piptown_characters c where c.id = new.character_id;
  if new.household_id is null then raise exception 'unknown character'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists piptown_status_household_guard on public.piptown_status;
create trigger piptown_status_household_guard before insert or update on public.piptown_status
  for each row execute function private.piptown_status_household_guard();

revoke all on table public.piptown_characters, public.piptown_status from anon, authenticated;
grant select, insert, update, delete on public.piptown_characters, public.piptown_status to authenticated;
grant select, insert, update, delete on public.piptown_characters, public.piptown_status to service_role;

alter table public.piptown_characters enable row level security;
alter table public.piptown_characters force row level security;
alter table public.piptown_status enable row level security;
alter table public.piptown_status force row level security;

do $$
declare t text;
begin
  foreach t in array array['piptown_characters','piptown_status'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using ((select private.is_member(household_id)))', t);
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check ((select private.is_member(household_id)))', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using ((select private.is_member(household_id))) with check ((select private.is_member(household_id)))', t);
    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using ((select private.is_member(household_id)))', t);
  end loop;
end $$;

do $$ begin
  begin alter publication supabase_realtime add table public.piptown_status; exception when duplicate_object then null; end;
end $$;

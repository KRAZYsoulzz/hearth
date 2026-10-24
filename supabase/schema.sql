-- Hearth schema, row level security, and starter seed.
-- Idempotent: safe to run more than once in the Supabase SQL editor.
-- Path: supabase/schema.sql
--
-- After this script:
--   1. Authentication → Providers → Anonymous sign-ins → enable.
--   2. Open the app, create a hearth, and share the passcode.
-- House Pip uses the service role key from a server, never from the browser.
-- The REST calls are documented in README.md.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- Tables -----------------------------------------------------------------

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  passcode_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.households add column if not exists honey_do_label text not null default 'Honey-Do List' check (length(btrim(honey_do_label)) between 1 and 40);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  avatar text not null check (avatar in ('gage', 'alexa', 'lilah', 'bear', 'cat', 'star', 'flower', 'sun', 'sprout')),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.chores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  times_per_week int not null check (times_per_week between 1 and 14),
  duration_minutes int not null check (duration_minutes between 1 and 480),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.chore_instances (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  chore_id uuid not null references public.chores (id) on delete cascade,
  scheduled_date date not null,
  assignee_id uuid references public.people (id) on delete set null,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  created_at timestamptz not null default now()
);

create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  meal_date date not null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  notes text not null default '',
  recipe_url text not null default '' check (recipe_url = '' or recipe_url ~ '^https?://'),
  cook_id uuid references public.people (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  done boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  person_id uuid references public.people (id) on delete set null,
  start_time time,
  end_time time,
  leave_time time,
  notes text not null default '',
  days_of_week smallint[] not null default '{}',
  event_date date,
  created_at timestamptz not null default now(),
  constraint events_days_check check (days_of_week <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[])
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  author_kind text not null check (author_kind in ('person', 'assistant')),
  person_id uuid references public.people (id) on delete set null,
  author_label text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  status text not null default 'new' check (status in ('new', 'seen', 'handled')),
  created_at timestamptz not null default now()
);

create table if not exists public.assistant_notes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  note_type text not null check (note_type in ('debrief', 'conflict', 'info')),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  note_date date not null,
  dismissed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  due_at timestamptz not null,
  person_id uuid references public.people (id) on delete set null,
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly')),
  done boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

do $$
begin
  alter table public.chore_instances
    add constraint chore_instances_chore_date_key unique (chore_id, scheduled_date);
exception
  when duplicate_object then null;
end $$;

create index if not exists people_household_idx on public.people (household_id, sort_order);
create index if not exists chores_household_idx on public.chores (household_id, sort_order);
create index if not exists instances_household_date_idx on public.chore_instances (household_id, scheduled_date);
create index if not exists meals_household_date_idx on public.meals (household_id, meal_date);
create index if not exists groceries_household_idx on public.grocery_items (household_id, sort_order);
create index if not exists events_household_idx on public.events (household_id);
create index if not exists messages_household_idx on public.messages (household_id, created_at);
create index if not exists messages_new_person_idx on public.messages (household_id, created_at) where author_kind = 'person' and status = 'new';
create index if not exists notes_household_date_idx on public.assistant_notes (household_id, note_date);
create index if not exists reminders_household_due_idx on public.reminders (household_id, done, due_at);
create index if not exists members_user_idx on public.household_members (user_id);

-- Helpers ----------------------------------------------------------------

create or replace function private.is_member(p_household uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members m
    where m.household_id = p_household
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.seed_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  gage_id uuid;
  alexa_id uuid;
  lilah_id uuid;
  bedrooms_id uuid;
  bathrooms_id uuid;
  kitchen_id uuid;
  litter_id uuid;
  laundry_id uuid;
begin
  if not exists (select 1 from public.households h where h.id = p_household) then
    raise exception 'Hearth not found';
  end if;

  select p.id into gage_id from public.people p
  where p.household_id = p_household and p.name = 'Gage' limit 1;
  if gage_id is null then
    insert into public.people (household_id, name, color, avatar, sort_order)
    values (p_household, 'Gage', '#2f6f62', 'gage', 0)
    returning id into gage_id;
  end if;

  select p.id into alexa_id from public.people p
  where p.household_id = p_household and p.name = 'Alexa' limit 1;
  if alexa_id is null then
    insert into public.people (household_id, name, color, avatar, sort_order)
    values (p_household, 'Alexa', '#e07a4c', 'alexa', 1)
    returning id into alexa_id;
  end if;

  select p.id into lilah_id from public.people p
  where p.household_id = p_household and p.name = 'Lilah' limit 1;
  if lilah_id is null then
    insert into public.people (household_id, name, color, avatar, sort_order)
    values (p_household, 'Lilah', '#f4a3c2', 'lilah', 2)
    returning id into lilah_id;
  end if;

  delete from public.chore_instances ci where ci.household_id = p_household;
  delete from public.chores c where c.household_id = p_household;
  delete from public.events e where e.household_id = p_household;

  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Clean Bedrooms', 1, 45, 0)
  returning id into bedrooms_id;
  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Clean Bathrooms', 1, 45, 1)
  returning id into bathrooms_id;
  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Clean Kitchen & Living Room', 1, 60, 2)
  returning id into kitchen_id;
  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Cat Litter', 3, 10, 3)
  returning id into litter_id;
  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Laundry', 4, 30, 4)
  returning id into laundry_id;

  insert into public.chore_instances (household_id, chore_id, scheduled_date, assignee_id, status)
  values
    (p_household, laundry_id, '2026-10-17', null, 'todo'),
    (p_household, litter_id, '2026-10-17', null, 'todo'),
    (p_household, bathrooms_id, '2026-10-18', null, 'todo'),
    (p_household, laundry_id, '2026-10-19', null, 'todo'),
    (p_household, litter_id, '2026-10-19', null, 'todo'),
    (p_household, bedrooms_id, '2026-10-19', null, 'todo'),
    (p_household, kitchen_id, '2026-10-20', null, 'todo'),
    (p_household, laundry_id, '2026-10-21', null, 'todo'),
    (p_household, litter_id, '2026-10-22', null, 'todo'),
    (p_household, laundry_id, '2026-10-23', null, 'todo');

  insert into public.events (
    household_id, title, person_id, start_time, end_time, leave_time, notes, days_of_week, event_date
  )
  values
    (p_household, 'School', lilah_id, '08:00', '15:35', null, '', array[1, 2, 3, 4, 5]::smallint[], null),
    (p_household, 'Gymnastics', lilah_id, '18:00', '20:00', null, '', array[4]::smallint[], null),
    (p_household, 'Bedtime', lilah_id, '19:30', null, null, 'Roughly 7:30pm.', array[0, 1, 2, 3, 4, 5, 6]::smallint[], null),
    (p_household, 'Disc golf', gage_id, '07:00', '13:00', null, 'Roughly 7:00am to 1:00pm.', array[0]::smallint[], null),
    (p_household, 'Putt Night', gage_id, '19:00', null, '18:15', 'Leaves around 6:15pm.', array[3]::smallint[], null),
    (p_household, 'Work', alexa_id, '06:00', '20:00', null, 'Alternating 2-day and 3-day weeks, about 6:00am-8:00pm. Days are not set yet.', array[]::smallint[], null);
end;
$$;

create or replace function private.create_household(p_name text, p_passcode text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  uid uuid := auth.uid();
  clean_name text := btrim(p_name);
begin
  if uid is null then
    raise exception 'Sign in before opening a hearth';
  end if;
  if clean_name is null or char_length(clean_name) < 1 or char_length(clean_name) > 80 then
    raise exception 'Household name must be 1-80 characters';
  end if;
  if p_passcode is null or char_length(p_passcode) < 8 or char_length(p_passcode) > 80 then
    raise exception 'Passcode must be 8-80 characters';
  end if;

  insert into public.households (name, passcode_hash)
  values (clean_name, extensions.crypt(p_passcode, extensions.gen_salt('bf', 8)))
  returning id into new_id;

  insert into public.household_members (household_id, user_id)
  values (new_id, uid);

  perform private.seed_household(new_id);
  return new_id;
end;
$$;

create or replace function private.join_household(p_passcode text)
returns table (id uuid, name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  found_id uuid;
  found_name text;
begin
  if uid is null then
    raise exception 'Sign in before joining a hearth';
  end if;
  if p_passcode is null or char_length(p_passcode) < 8 or char_length(p_passcode) > 80 then
    raise exception 'Passcode must be 8-80 characters';
  end if;

  select h.id, h.name into found_id, found_name
  from public.households h
  where h.passcode_hash = extensions.crypt(p_passcode, h.passcode_hash)
  limit 1;

  if found_id is null then
    return;
  end if;

  insert into public.household_members (household_id, user_id)
  values (found_id, uid)
  on conflict do nothing;

  id := found_id;
  name := found_name;
  return next;
end;
$$;

create or replace function private.reseed_starter(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not private.is_member(p_household) then
    raise exception 'Not a member of this hearth';
  end if;
  perform private.seed_household(p_household);
end;
$$;

create or replace function private.enforce_instance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.chores c
    where c.id = new.chore_id and c.household_id = new.household_id
  ) then
    raise exception 'Chore is not in this hearth';
  end if;
  if new.assignee_id is not null and not exists (
    select 1 from public.people p
    where p.id = new.assignee_id and p.household_id = new.household_id
  ) then
    raise exception 'Assignee is not in this hearth';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_meal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cook_id is not null and not exists (
    select 1 from public.people p
    where p.id = new.cook_id and p.household_id = new.household_id
  ) then
    raise exception 'Cook is not in this hearth';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.person_id is not null and not exists (
    select 1 from public.people p
    where p.id = new.person_id and p.household_id = new.household_id
  ) then
    raise exception 'Person is not in this hearth';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_kind = 'assistant' then
    if new.person_id is not null then
      raise exception 'House Pip messages do not have a person author';
    end if;
    if new.author_label is null or btrim(new.author_label) = '' then
      new.author_label := 'House Pip';
    end if;
  elsif new.author_kind = 'person' then
    if new.person_id is null or not exists (
      select 1 from public.people p
      where p.id = new.person_id and p.household_id = new.household_id
    ) then
      raise exception 'Message author is not in this hearth';
    end if;
  else
    raise exception 'Unknown author';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_reminder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.person_id is not null and not exists (
    select 1 from public.people p
    where p.id = new.person_id and p.household_id = new.household_id
  ) then
    raise exception 'Reminder person is not in this hearth';
  end if;
  return new;
end;
$$;

-- Completing a repeating reminder rolls due_at forward by 1 or 7 days
-- and sets done back to false. completed_at records the last completion.
create or replace function private.complete_reminder()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  guard int := 0;
begin
  if (tg_op = 'INSERT' and new.done is true)
     or (tg_op = 'UPDATE' and new.done is true and old.done is false) then
    new.completed_at := now();
    if new.repeat in ('daily', 'weekly') then
      loop
        guard := guard + 1;
        exit when guard > 400;
        new.due_at := new.due_at + case
          when new.repeat = 'daily' then interval '1 day'
          else interval '7 days'
        end;
        exit when new.due_at > now();
      end loop;
      new.done := false;
    end if;
  elsif new.done is true and new.completed_at is null then
    new.completed_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.create_household(p_name text, p_passcode text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.create_household(p_name, p_passcode);
$$;

create or replace function public.join_household(p_passcode text)
returns table (id uuid, name text)
language sql
security invoker
set search_path = ''
as $$
  select * from private.join_household(p_passcode);
$$;

create or replace function public.reseed_starter(p_household uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.reseed_starter(p_household);
$$;

-- Triggers ---------------------------------------------------------------

drop trigger if exists chore_instances_enforce on public.chore_instances;
create trigger chore_instances_enforce
  before insert or update on public.chore_instances
  for each row execute function private.enforce_instance();

drop trigger if exists meals_enforce on public.meals;
create trigger meals_enforce
  before insert or update on public.meals
  for each row execute function private.enforce_meal();

drop trigger if exists events_enforce on public.events;
create trigger events_enforce
  before insert or update on public.events
  for each row execute function private.enforce_event();

drop trigger if exists messages_enforce on public.messages;
create trigger messages_enforce
  before insert or update on public.messages
  for each row execute function private.enforce_message();

drop trigger if exists reminders_enforce on public.reminders;
create trigger reminders_enforce
  before insert or update on public.reminders
  for each row execute function private.enforce_reminder();

drop trigger if exists reminders_complete on public.reminders;
create trigger reminders_complete
  before insert or update on public.reminders
  for each row execute function private.complete_reminder();

-- Grants and RLS ---------------------------------------------------------

revoke all on table public.households from anon, authenticated;
revoke all on table public.household_members from anon, authenticated;
revoke all on table public.people from anon, authenticated;
revoke all on table public.chores from anon, authenticated;
revoke all on table public.chore_instances from anon, authenticated;
revoke all on table public.meals from anon, authenticated;
revoke all on table public.grocery_items from anon, authenticated;
revoke all on table public.events from anon, authenticated;
revoke all on table public.messages from anon, authenticated;
revoke all on table public.assistant_notes from anon, authenticated;
revoke all on table public.reminders from anon, authenticated;

grant select (id, name, created_at) on public.households to authenticated;
grant update (name) on public.households to authenticated;
-- households uses column-level grants (see 012_member_bot_posts.sql), so members/bots need this to read it:
grant select (honey_do_label) on public.households to authenticated;
grant select on public.household_members to authenticated;
grant select, insert, update, delete on public.people to authenticated;
grant select, insert, update, delete on public.chores to authenticated;
grant select, insert, update, delete on public.chore_instances to authenticated;
grant select, insert, update, delete on public.meals to authenticated;
grant select, insert, update, delete on public.grocery_items to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select on public.messages to authenticated;
grant insert (id, household_id, author_kind, person_id, author_label, body, status, created_at) on public.messages to authenticated;
grant update (status) on public.messages to authenticated;
grant delete on public.messages to authenticated;
grant select on public.assistant_notes to authenticated;
grant update (dismissed) on public.assistant_notes to authenticated;
grant select, insert, update, delete on public.reminders to authenticated;

grant select, insert, update, delete on public.households to service_role;
grant select, insert, update, delete on public.household_members to service_role;
grant select, insert, update, delete on public.people to service_role;
grant select, insert, update, delete on public.chores to service_role;
grant select, insert, update, delete on public.chore_instances to service_role;
grant select, insert, update, delete on public.meals to service_role;
grant select, insert, update, delete on public.grocery_items to service_role;
grant select, insert, update, delete on public.events to service_role;
grant select, insert, update, delete on public.messages to service_role;
grant select, insert, update, delete on public.assistant_notes to service_role;
grant select, insert, update, delete on public.reminders to service_role;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.people enable row level security;
alter table public.chores enable row level security;
alter table public.chore_instances enable row level security;
alter table public.meals enable row level security;
alter table public.grocery_items enable row level security;
alter table public.events enable row level security;
alter table public.messages enable row level security;
alter table public.assistant_notes enable row level security;
alter table public.reminders enable row level security;

alter table public.households force row level security;
alter table public.household_members force row level security;
alter table public.people force row level security;
alter table public.chores force row level security;
alter table public.chore_instances force row level security;
alter table public.meals force row level security;
alter table public.grocery_items force row level security;
alter table public.events force row level security;
alter table public.messages force row level security;
alter table public.assistant_notes force row level security;
alter table public.reminders force row level security;

drop policy if exists households_select on public.households;
create policy households_select on public.households
  for select to authenticated
  using ((select private.is_member(id)));

drop policy if exists households_update on public.households;
create policy households_update on public.households
  for update to authenticated
  using ((select private.is_member(id)))
  with check ((select private.is_member(id)));

drop policy if exists members_select on public.household_members;
create policy members_select on public.household_members
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists people_select on public.people;
create policy people_select on public.people for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists people_insert on public.people;
create policy people_insert on public.people for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists people_update on public.people;
create policy people_update on public.people for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists people_delete on public.people;
create policy people_delete on public.people for delete to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists chores_select on public.chores;
create policy chores_select on public.chores for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists chores_insert on public.chores;
create policy chores_insert on public.chores for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists chores_update on public.chores;
create policy chores_update on public.chores for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists chores_delete on public.chores;
create policy chores_delete on public.chores for delete to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists instances_select on public.chore_instances;
create policy instances_select on public.chore_instances for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists instances_insert on public.chore_instances;
create policy instances_insert on public.chore_instances for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists instances_update on public.chore_instances;
create policy instances_update on public.chore_instances for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists instances_delete on public.chore_instances;
create policy instances_delete on public.chore_instances for delete to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists meals_select on public.meals;
create policy meals_select on public.meals for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists meals_insert on public.meals;
create policy meals_insert on public.meals for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists meals_update on public.meals;
create policy meals_update on public.meals for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists meals_delete on public.meals;
create policy meals_delete on public.meals for delete to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists groceries_select on public.grocery_items;
create policy groceries_select on public.grocery_items for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists groceries_insert on public.grocery_items;
create policy groceries_insert on public.grocery_items for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists groceries_update on public.grocery_items;
create policy groceries_update on public.grocery_items for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists groceries_delete on public.grocery_items;
create policy groceries_delete on public.grocery_items for delete to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists events_select on public.events;
create policy events_select on public.events for select to authenticated
  using ((select private.is_member(household_id)));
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

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (
    (select private.is_member(household_id))
    and author_kind = 'person'
  );
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages for delete to authenticated
  using ((select private.is_member(household_id)) and author_kind = 'person');

drop policy if exists notes_select on public.assistant_notes;
create policy notes_select on public.assistant_notes for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists notes_update on public.assistant_notes;
create policy notes_update on public.assistant_notes for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));

drop policy if exists reminders_select on public.reminders;
create policy reminders_select on public.reminders for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists reminders_insert on public.reminders;
create policy reminders_insert on public.reminders for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists reminders_update on public.reminders;
create policy reminders_update on public.reminders for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists reminders_delete on public.reminders;
create policy reminders_delete on public.reminders for delete to authenticated
  using ((select private.is_member(household_id)));

revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.join_household(text) from public, anon;
revoke all on function public.reseed_starter(uuid) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.reseed_starter(uuid) to authenticated;

revoke all on function private.is_member(uuid) from public, anon;
revoke all on function private.create_household(text, text) from public, anon;
revoke all on function private.join_household(text) from public, anon;
revoke all on function private.reseed_starter(uuid) from public, anon;
revoke all on function private.seed_household(uuid) from public, anon, authenticated;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.create_household(text, text) to authenticated;
grant execute on function private.join_household(text) to authenticated;
grant execute on function private.reseed_starter(uuid) to authenticated;

grant execute on function private.enforce_instance() to authenticated, service_role;
grant execute on function private.enforce_meal() to authenticated, service_role;
grant execute on function private.enforce_event() to authenticated, service_role;
grant execute on function private.enforce_message() to authenticated, service_role;
grant execute on function private.enforce_reminder() to authenticated, service_role;
grant execute on function private.complete_reminder() to authenticated, service_role;

-- Realtime ---------------------------------------------------------------

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'people', 'chores', 'chore_instances', 'meals', 'grocery_items',
    'events', 'messages', 'assistant_notes', 'reminders'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;

comment on table public.messages is
  'Family inbox. House Pip reads author_kind=person and status=new with the service role.';
comment on table public.assistant_notes is
  'Morning debrief, conflict, and info notes written by House Pip. The family can dismiss them.';
comment on table public.reminders is
  'Board reminders. Marking a daily or weekly reminder done rolls due_at forward and clears done.';


-- Honey-Do list items and details -----------------------------------------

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

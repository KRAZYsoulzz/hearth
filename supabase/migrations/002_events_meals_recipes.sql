-- Additive migration for events, dinner time, and recipe cards.
-- Idempotent. Does not delete or rewrite existing rows.
-- Path: supabase/migrations/002_events_meals_recipes.sql
-- Run this whole file in the Supabase SQL editor after supabase/schema.sql.

-- Events: all-day, an optional end, and dates to skip.
alter table public.events add column if not exists all_day boolean not null default false;
alter table public.events add column if not exists end_date date;
alter table public.events add column if not exists exception_dates date[] not null default '{}';

do $$
begin
  alter table public.events
    add constraint events_end_after_start
    check (end_date is null or event_date is null or end_date >= event_date);
exception
  when duplicate_object then null;
end $$;

-- Meals: when dinner is, and which recipe card it uses.
alter table public.meals add column if not exists dinner_time time;
alter table public.meals add column if not exists recipe_id uuid;

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  ingredients text[] not null default '{}',
  steps text not null default '',
  prep_minutes int check (prep_minutes is null or prep_minutes between 0 and 1440),
  cook_minutes int check (cook_minutes is null or cook_minutes between 0 and 1440),
  servings int check (servings is null or servings between 1 and 99),
  source_url text not null default '' check (source_url = '' or source_url ~ '^https?://'),
  photo_path text not null default '',
  created_at timestamptz not null default now(),
  constraint recipes_steps_len check (char_length(steps) <= 8000),
  constraint recipes_ingredients_len check (cardinality(ingredients) <= 80)
);

do $$
begin
  alter table public.meals
    add constraint meals_recipe_id_fkey
    foreign key (recipe_id) references public.recipes (id) on delete set null;
exception
  when duplicate_object then null;
end $$;

create index if not exists recipes_household_idx on public.recipes (household_id, title);
create index if not exists meals_recipe_idx on public.meals (recipe_id);

-- Extra checks. Existing enforce_* triggers stay as they are.
create or replace function private.enforce_event_span()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.end_date is not null and new.event_date is not null and new.end_date < new.event_date then
    raise exception 'The end date is before the start';
  end if;
  if new.all_day is true then
    new.start_time := null;
    new.end_time := null;
    new.leave_time := null;
  end if;
  return new;
end;
$$;

create or replace function private.enforce_meal_recipe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.recipe_id is not null and not exists (
    select 1 from public.recipes r
    where r.id = new.recipe_id and r.household_id = new.household_id
  ) then
    raise exception 'Recipe is not in this hearth';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_recipe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.photo_path <> '' and split_part(new.photo_path, '/', 1) <> new.household_id::text then
    raise exception 'Photo is not in this hearth';
  end if;
  return new;
end;
$$;

create or replace function private.recipe_photo_household(object_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  folder text;
begin
  folder := (storage.foldername(object_name))[1];
  if folder is null or folder !~ '^[0-9a-fA-F-]{36}$' then
    return null;
  end if;
  return folder::uuid;
end;
$$;

drop trigger if exists events_span on public.events;
create trigger events_span
  before insert or update on public.events
  for each row execute function private.enforce_event_span();

drop trigger if exists meals_recipe on public.meals;
create trigger meals_recipe
  before insert or update on public.meals
  for each row execute function private.enforce_meal_recipe();

drop trigger if exists recipes_enforce on public.recipes;
create trigger recipes_enforce
  before insert or update on public.recipes
  for each row execute function private.enforce_recipe();

grant execute on function private.enforce_event_span() to authenticated, service_role;
grant execute on function private.enforce_meal_recipe() to authenticated, service_role;
grant execute on function private.enforce_recipe() to authenticated, service_role;
grant execute on function private.recipe_photo_household(text) to authenticated, service_role;

revoke all on table public.recipes from anon, authenticated;
grant select, insert, update, delete on public.recipes to authenticated;
grant select, insert, update, delete on public.recipes to service_role;

alter table public.recipes enable row level security;
alter table public.recipes force row level security;

drop policy if exists recipes_select on public.recipes;
create policy recipes_select on public.recipes for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists recipes_insert on public.recipes;
create policy recipes_insert on public.recipes for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists recipes_update on public.recipes;
create policy recipes_update on public.recipes for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists recipes_delete on public.recipes;
create policy recipes_delete on public.recipes for delete to authenticated
  using ((select private.is_member(household_id)));

-- Private recipe photos. Path: {household_id}/{recipe_id}/{file}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'recipe-photos',
  'recipe-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists recipe_photos_select on storage.objects;
create policy recipe_photos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (select private.is_member(private.recipe_photo_household(name)))
  );
drop policy if exists recipe_photos_insert on storage.objects;
create policy recipe_photos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'recipe-photos'
    and (select private.is_member(private.recipe_photo_household(name)))
  );
drop policy if exists recipe_photos_update on storage.objects;
create policy recipe_photos_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (select private.is_member(private.recipe_photo_household(name)))
  )
  with check (
    bucket_id = 'recipe-photos'
    and (select private.is_member(private.recipe_photo_household(name)))
  );
drop policy if exists recipe_photos_delete on storage.objects;
create policy recipe_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (select private.is_member(private.recipe_photo_household(name)))
  );

do $$
begin
  alter publication supabase_realtime add table public.recipes;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

comment on table public.recipes is
  'Reusable recipe cards for a household. Meals point at one with meals.recipe_id. A recipe book UI can list this table later.';
comment on column public.events.exception_dates is
  'Dates a repeating plan does not occur. Skipping one day appends that date.';
comment on column public.events.end_date is
  'Last day of a one-off range, or the last day a repeating plan still occurs.';
comment on column public.events.all_day is
  'When true, start_time, end_time, and leave_time are cleared.';
comment on column public.meals.dinner_time is
  'Local time dinner is served. Null means no time was set.';

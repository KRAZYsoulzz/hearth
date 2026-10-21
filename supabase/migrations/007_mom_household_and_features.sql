-- Hearth Upgrade: Dynamic Bot Name, Recipe Sharing, Debrief Settings, and Mom Household Seed (Lolly, Pop, Katie, Granny)
-- Idempotent: safe to run in Supabase SQL editor.
-- Path: supabase/migrations/007_mom_household_and_features.sql

-- 1. Household fields for assistant identity and debrief preferences
alter table public.households
  add column if not exists assistant_name text not null default 'House Pip',
  add column if not exists debrief_style text not null default 'detailed' check (debrief_style in ('detailed', 'brief')),
  add column if not exists debrief_include_tomorrow boolean not null default true;

-- 2. Recipe sharing across households
alter table public.recipes
  add column if not exists is_shared boolean not null default false;

-- Allow reading recipes if you're a member of the household OR if the recipe is explicitly shared
drop policy if exists recipes_select on public.recipes;
create policy recipes_select on public.recipes for select to authenticated
  using ((select private.is_member(household_id)) or is_shared = true);

-- 3. Update starter seed function to seed Lolly, Pop, Katie, Granny for new households
create or replace function private.seed_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_original boolean;
  lolly_id uuid;
  pop_id uuid;
  katie_id uuid;
  granny_id uuid;
  gage_id uuid;
  alexa_id uuid;
  lilah_id uuid;
  kitchen_id uuid;
  bathrooms_id uuid;
  laundry_id uuid;
  trash_id uuid;
  vacuum_id uuid;
  bedrooms_id uuid;
  litter_id uuid;
  today_date date := current_date;
begin
  if not exists (select 1 from public.households h where h.id = p_household) then
    raise exception 'Hearth not found';
  end if;

  -- Check if this is Gage's original hearth
  select exists (
    select 1 from public.people p
    where p.household_id = p_household and p.name = 'Gage'
  ) into is_original;

  if is_original then
    -- Original Gage household logic (preserve untouched)
    select p.id into gage_id from public.people p where p.household_id = p_household and p.name = 'Gage' limit 1;
    select p.id into alexa_id from public.people p where p.household_id = p_household and p.name = 'Alexa' limit 1;
    select p.id into lilah_id from public.people p where p.household_id = p_household and p.name = 'Lilah' limit 1;
    return;
  end if;

  -- Seed new household with Lolly, Pop, Katie, Granny
  insert into public.people (household_id, name, color, avatar, sort_order)
  values (p_household, 'Lolly', '#e07a4c', 'flower', 0)
  returning id into lolly_id;

  insert into public.people (household_id, name, color, avatar, sort_order)
  values (p_household, 'Pop', '#e2b043', 'sun', 1)
  returning id into pop_id;

  insert into public.people (household_id, name, color, avatar, sort_order)
  values (p_household, 'Katie', '#6a8fce', 'star', 2)
  returning id into katie_id;

  insert into public.people (household_id, name, color, avatar, sort_order)
  values (p_household, 'Granny', '#f4a3c2', 'bear', 3)
  returning id into granny_id;

  -- Starter chores
  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Clean Kitchen', 1, 45, 0)
  returning id into kitchen_id;

  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Clean Bathrooms', 1, 45, 1)
  returning id into bathrooms_id;

  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Laundry', 3, 30, 2)
  returning id into laundry_id;

  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Trash & Recycling', 2, 15, 3)
  returning id into trash_id;

  insert into public.chores (household_id, name, times_per_week, duration_minutes, sort_order)
  values (p_household, 'Vacuum & Dust', 1, 30, 4)
  returning id into vacuum_id;

  -- Starter chore schedule instances for the current week
  insert into public.chore_instances (household_id, chore_id, scheduled_date, assignee_ids, status)
  values
    (p_household, kitchen_id, today_date, '{}', 'todo'),
    (p_household, laundry_id, today_date + 1, '{}', 'todo'),
    (p_household, trash_id, today_date + 2, '{}', 'todo'),
    (p_household, bathrooms_id, today_date + 3, '{}', 'todo'),
    (p_household, vacuum_id, today_date + 4, '{}', 'todo');

  -- Starter welcome message from the house assistant
  insert into public.assistant_notes (household_id, note_type, title, body, note_date, dismissed)
  values (
    p_household,
    'debrief',
    'Welcome to your Hearth! 🏡',
    'I am your house assistant. I can help coordinate chores, plan dinners, and manage the week for Lolly, Pop, Katie, and Granny. Say hi in the inbox whenever you need anything!',
    today_date,
    false
  );
end;
$$;

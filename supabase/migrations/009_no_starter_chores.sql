-- Hearth: Remove starter chores preloading for new households
-- Path: supabase/migrations/009_no_starter_chores.sql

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
    return;
  end if;

  -- Seed new household with people only (no preloaded chores)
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

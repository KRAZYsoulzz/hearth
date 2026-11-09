-- 031_recipe_nutrition_chore_assignees.sql
-- Hearth: per-serving recipe nutrition, household nutrition toggle, chore usual assignees,
-- and server-side creation of today's recurring chore instances (display poll + push sweep).
--
-- Numbered 031 because 025-030 already exist on main and in the live database.
-- Idempotent: safe to re-run.

-- 1. Recipe per-serving nutrition (all nullable, sane bounds)
alter table public.recipes
  add column if not exists calories integer check (calories is null or (calories >= 0 and calories <= 10000)),
  add column if not exists protein_g numeric(6,1) check (protein_g is null or (protein_g >= 0 and protein_g <= 1000)),
  add column if not exists carbs_g numeric(6,1) check (carbs_g is null or (carbs_g >= 0 and carbs_g <= 1000)),
  add column if not exists fat_g numeric(6,1) check (fat_g is null or (fat_g >= 0 and fat_g <= 1000)),
  add column if not exists fiber_g numeric(6,1) check (fiber_g is null or (fiber_g >= 0 and fiber_g <= 1000)),
  add column if not exists sugar_g numeric(6,1) check (sugar_g is null or (sugar_g >= 0 and sugar_g <= 1000)),
  add column if not exists sodium_mg integer check (sodium_mg is null or (sodium_mg >= 0 and sodium_mg <= 50000));

-- 2. Household nutrition display toggle
alter table public.households
  add column if not exists show_nutrition boolean not null default true;

-- 3. Recurring chore usual assignees
alter table public.chores
  add column if not exists assignee_ids uuid[] not null default '{}';

-- 4. Column privileges. households uses column-level grants only, so show_nutrition needs its own.
--    RLS policies (is_member) still decide which rows a user can touch.
grant select (show_nutrition), update (show_nutrition) on public.households to authenticated;

grant select (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg),
      insert (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg),
      update (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg)
  on public.recipes to authenticated;

grant select (assignee_ids), insert (assignee_ids), update (assignee_ids)
  on public.chores to authenticated;

-- 5. ON CONFLICT below needs a unique (chore_id, scheduled_date). schema.sql creates it as
--    chore_instances_chore_date_key; guard in case an environment is missing it.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chore_instances'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) = 'UNIQUE (chore_id, scheduled_date)'
  ) then
    alter table public.chore_instances
      add constraint chore_instances_chore_date_key unique (chore_id, scheduled_date);
  end if;
end $$;

-- 6. Create today's instance for every chore due on p_date that has none yet.
--    "Due" matches the app (src/lib/choreDays.ts): picked days_of_week (0=Sun..6=Sat),
--    or legacy chores with no picked days and times_per_week >= 7.
--    New instances get the chore's usual assignees, limited to people still in the household.
create or replace function private.ensure_daily_chore_instances(p_household uuid, p_date date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if p_household is null or p_date is null then
    return 0;
  end if;

  with due as (
    select c.id as chore_id,
           coalesce((
             select array_agg(a.pid order by a.ord)
             from unnest(c.assignee_ids) with ordinality as a(pid, ord)
             where exists (select 1 from public.people p where p.id = a.pid and p.household_id = p_household)
           ), '{}'::uuid[]) as assignees
    from public.chores c
    where c.household_id = p_household
      and (
        (cardinality(c.days_of_week) > 0 and extract(dow from p_date)::smallint = any (c.days_of_week))
        or (coalesce(cardinality(c.days_of_week), 0) = 0 and c.times_per_week >= 7)
      )
  ), ins as (
    insert into public.chore_instances (household_id, chore_id, scheduled_date, assignee_id, assignee_ids, status)
    select p_household, d.chore_id, p_date, d.assignees[1], d.assignees, 'todo'
    from due d
    where not exists (
      select 1 from public.chore_instances ci
      where ci.chore_id = d.chore_id and ci.scheduled_date = p_date
    )
    on conflict (chore_id, scheduled_date) do nothing
    returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end;
$$;

revoke all on function private.ensure_daily_chore_instances(uuid, date) from public, anon, authenticated;
grant execute on function private.ensure_daily_chore_instances(uuid, date) to service_role;

-- Public wrapper: household members (or the service role used by the Netlify push sweep) only.
drop function if exists public.ensure_daily_chore_instances(uuid, date);
create function public.ensure_daily_chore_instances(p_household uuid, p_date date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (coalesce(auth.role(), '') = 'service_role' or private.is_member(p_household)) then
    raise exception 'Not a member of this hearth';
  end if;
  return private.ensure_daily_chore_instances(p_household, p_date);
end;
$$;

revoke all on function public.ensure_daily_chore_instances(uuid, date) from public, anon;
grant execute on function public.ensure_daily_chore_instances(uuid, date) to authenticated, service_role;

-- 7. Display endpoint. Same fields as 011_display_tokens.sql (verified against the live
--    definition), plus household.show_nutrition, chores[].assignee_ids, and recipe nutrition.
--    Making today's chores never blocks the display: any error there is swallowed.
create or replace function public.get_display_data(p_token text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_h uuid; v_tok uuid; v_today date; v_tz text := 'America/Chicago';
begin
  if p_token is null or char_length(p_token) < 40 or char_length(p_token) > 100 then
    return null;
  end if;
  select t.id, t.household_id into v_tok, v_h from public.display_tokens t
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and t.revoked_at is null;
  if v_h is null then return null; end if;
  update public.display_tokens set last_used_at = now() where id = v_tok;
  v_today := (now() at time zone v_tz)::date;

  begin
    perform private.ensure_daily_chore_instances(v_h, v_today);
  exception when others then
    null;
  end;

  return json_build_object(
    'today', v_today,
    'household', (select json_build_object('name', h.name, 'show_nutrition', coalesce(h.show_nutrition, true))
                 from public.households h where h.id = v_h),
    'people', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'color', p.color, 'avatar', p.avatar) order by p.sort_order)
                 from public.people p where p.household_id = v_h), '[]'),
    'events', coalesce((select json_agg(json_build_object('id', e.id, 'title', e.title, 'person_id', e.person_id,
                 'start_time', e.start_time, 'end_time', e.end_time, 'all_day', e.all_day, 'days_of_week', e.days_of_week,
                 'event_date', e.event_date, 'end_date', e.end_date, 'exception_dates', e.exception_dates))
                 from public.events e where e.household_id = v_h
                   and ((e.event_date between v_today and v_today + 7)
                     or (cardinality(e.days_of_week) > 0 and (e.end_date is null or e.end_date >= v_today)))), '[]'),
    'chores', coalesce((select json_agg(json_build_object('id', ci.id, 'name', c.name, 'assignee_id', ci.assignee_id,
                 'assignee_ids', ci.assignee_ids,
                 'status', ci.status, 'duration_minutes', c.duration_minutes) order by c.sort_order)
                 from public.chore_instances ci join public.chores c on c.id = ci.chore_id and c.household_id = v_h
                 where ci.household_id = v_h and ci.scheduled_date = v_today), '[]'),
    'meals', coalesce((select json_agg(json_build_object('id', m.id, 'meal_date', m.meal_date, 'title', m.title,
                 'dinner_time', m.dinner_time, 'cook_id', m.cook_id, 'recipe_id', m.recipe_id) order by m.meal_date)
                 from public.meals m where m.household_id = v_h and m.meal_date between v_today and v_today + 6), '[]'),
    'recipes', coalesce((select json_agg(json_build_object('id', r.id, 'title', r.title, 'emoji', r.emoji, 'subtitle', r.subtitle,
                 'ingredients', r.ingredients, 'steps', r.steps, 'prep_minutes', r.prep_minutes, 'cook_minutes', r.cook_minutes,
                 'servings_label', r.servings_label, 'timing_label', r.timing_label, 'protein_note', r.protein_note, 'footer', r.footer,
                 'calories', r.calories, 'protein_g', r.protein_g, 'carbs_g', r.carbs_g, 'fat_g', r.fat_g,
                 'fiber_g', r.fiber_g, 'sugar_g', r.sugar_g, 'sodium_mg', r.sodium_mg))
                 from public.recipes r where r.household_id = v_h and r.id in (
                   select m.recipe_id from public.meals m where m.household_id = v_h and m.meal_date between v_today and v_today + 6)), '[]')
  );
end $$;

revoke all on function public.get_display_data(text) from public;
grant execute on function public.get_display_data(text) to anon, authenticated;

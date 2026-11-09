-- 025_recipe_nutrition.sql
-- Hearth: Add per-serving nutrition fields, household nutrition visibility toggle,
-- and support for chore default assignees & automatic daily chore instance generation.

-- 1. Recipe per-serving nutrition fields (all nullable, sensible bounds)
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

-- 3. Recurring chore default assignees
alter table public.chores
  add column if not exists assignee_ids uuid[] not null default '{}';

-- 4. Permissions for authenticated household members
grant select (show_nutrition), update (show_nutrition)
  on public.households to authenticated;

grant select (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg),
      insert (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg),
      update (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg)
  on public.recipes to authenticated;

grant select (assignee_ids),
      insert (assignee_ids),
      update (assignee_ids)
  on public.chores to authenticated;

-- 5. Helper function: ensure daily recurring chore instances exist for a date
create or replace function private.ensure_daily_chore_instances(p_household uuid, p_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_assignees uuid[];
begin
  if p_household is null or p_date is null then
    return;
  end if;

  for r in
    select c.id, c.assignee_ids
    from public.chores c
    where c.household_id = p_household
      and c.times_per_week >= 7
  loop
    if not exists (
      select 1 from public.chore_instances ci
      where ci.household_id = p_household
        and ci.chore_id = r.id
        and ci.scheduled_date = p_date
    ) then
      -- Carry over default assignees from chore definition, or fallback to latest assigned instance
      v_assignees := r.assignee_ids;
      if v_assignees is null or cardinality(v_assignees) = 0 then
        select ci.assignee_ids into v_assignees
        from public.chore_instances ci
        where ci.household_id = p_household
          and ci.chore_id = r.id
          and cardinality(ci.assignee_ids) > 0
        order by ci.scheduled_date desc, ci.created_at desc
        limit 1;
      end if;

      insert into public.chore_instances (
        household_id, chore_id, scheduled_date, assignee_ids, status
      ) values (
        p_household, r.id, p_date, coalesce(v_assignees, '{}'), 'todo'
      ) on conflict (chore_id, scheduled_date) do nothing;
    end if;
  end loop;
end;
$;

create or replace function public.ensure_daily_chore_instances(p_household uuid, p_date date)
returns void language plpgsql security definer set search_path = '' as $
begin
  perform private.ensure_daily_chore_instances(p_household, p_date);
end;
$;

grant execute on function public.ensure_daily_chore_instances(uuid, date) to authenticated, service_role;

-- 6. Update display endpoint to return nutrition fields and ensure daily instances
create or replace function public.get_display_data(p_token text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_h uuid;
  v_tok uuid;
  v_today date;
  v_tz text := 'America/Chicago';
begin
  if p_token is null or char_length(p_token) < 40 or char_length(p_token) > 100 then
    return null;
  end if;
  select t.id, t.household_id into v_tok, v_h from public.display_tokens t
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and t.revoked_at is null;
  if v_h is null then return null; end if;
  update public.display_tokens set last_used_at = now() where id = v_tok;
  v_today := (now() at time zone v_tz)::date;

  -- Ensure daily chore instances exist for today even if no phone opened the app
  perform private.ensure_daily_chore_instances(v_h, v_today);

  return json_build_object(
    'today', v_today,
    'household', (
      select json_build_object(
        'name', h.name,
        'show_nutrition', coalesce(h.show_nutrition, true)
      ) from public.households h where h.id = v_h
    ),
    'people', coalesce((
      select json_agg(json_build_object('id', p.id, 'name', p.name, 'color', p.color, 'avatar', p.avatar) order by p.sort_order)
      from public.people p where p.household_id = v_h
    ), '[]'),
    'events', coalesce((
      select json_agg(json_build_object(
        'id', e.id, 'title', e.title, 'person_id', e.person_id,
        'start_time', e.start_time, 'end_time', e.end_time, 'all_day', e.all_day, 'days_of_week', e.days_of_week,
        'event_date', e.event_date, 'end_date', e.end_date, 'exception_dates', e.exception_dates
      ))
      from public.events e where e.household_id = v_h
        and ((e.event_date between v_today and v_today + 7)
          or (cardinality(e.days_of_week) > 0 and (e.end_date is null or e.end_date >= v_today)))
    ), '[]'),
    'chores', coalesce((
      select json_agg(json_build_object(
        'id', ci.id, 'name', c.name, 'assignee_id', ci.assignee_id,
        'assignee_ids', ci.assignee_ids,
        'status', ci.status, 'duration_minutes', c.duration_minutes
      ) order by c.sort_order)
      from public.chore_instances ci join public.chores c on c.id = ci.chore_id and c.household_id = v_h
      where ci.household_id = v_h and ci.scheduled_date = v_today
    ), '[]'),
    'meals', coalesce((
      select json_agg(json_build_object(
        'id', m.id, 'meal_date', m.meal_date, 'title', m.title,
        'dinner_time', m.dinner_time, 'cook_id', m.cook_id, 'recipe_id', m.recipe_id
      ) order by m.meal_date)
      from public.meals m where m.household_id = v_h and m.meal_date between v_today and v_today + 6
    ), '[]'),
    'recipes', coalesce((
      select json_agg(json_build_object(
        'id', r.id, 'title', r.title, 'emoji', r.emoji, 'subtitle', r.subtitle,
        'ingredients', r.ingredients, 'steps', r.steps, 'prep_minutes', r.prep_minutes, 'cook_minutes', r.cook_minutes,
        'servings_label', r.servings_label, 'timing_label', r.timing_label, 'protein_note', r.protein_note, 'footer', r.footer,
        'calories', r.calories, 'protein_g', r.protein_g, 'carbs_g', r.carbs_g, 'fat_g', r.fat_g,
        'fiber_g', r.fiber_g, 'sugar_g', r.sugar_g, 'sodium_mg', r.sodium_mg
      ))
      from public.recipes r where r.household_id = v_h and r.id in (
        select m.recipe_id from public.meals m where m.household_id = v_h and m.meal_date between v_today and v_today + 6
      )
    ), '[]')
  );
end $$;

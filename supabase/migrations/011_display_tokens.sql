-- Hearth: read-only, revocable display tokens for the /display kitchen screen.
-- Path: supabase/migrations/011_display_tokens.sql

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.display_tokens (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  token_hash text not null unique,
  label text not null default '' check (char_length(label) <= 60),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.display_tokens enable row level security;
revoke all on public.display_tokens from anon, authenticated;

create or replace function public.create_display_token(p_household uuid, p_label text default '')
returns json language plpgsql security definer set search_path = '' as $$
declare v_raw text; v_id uuid;
begin
  if auth.uid() is null or not private.is_member(p_household) then
    raise exception 'not allowed';
  end if;
  v_raw := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.display_tokens (household_id, token_hash, label)
  values (p_household, encode(extensions.digest(v_raw, 'sha256'), 'hex'), left(coalesce(p_label, ''), 60))
  returning id into v_id;
  return json_build_object('id', v_id, 'token', v_raw);
end $$;

create or replace function public.revoke_display_token(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_h uuid;
begin
  select household_id into v_h from public.display_tokens where id = p_id;
  if v_h is null or auth.uid() is null or not private.is_member(v_h) then
    raise exception 'not allowed';
  end if;
  update public.display_tokens set revoked_at = now() where id = p_id and revoked_at is null;
end $$;

create or replace function public.list_display_tokens(p_household uuid)
returns table (id uuid, label text, created_at timestamptz, last_used_at timestamptz, revoked_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_member(p_household) then
    raise exception 'not allowed';
  end if;
  return query select t.id, t.label, t.created_at, t.last_used_at, t.revoked_at
    from public.display_tokens t where t.household_id = p_household order by t.created_at desc;
end $$;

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

  return json_build_object(
    'today', v_today,
    'household', (select json_build_object('name', h.name) from public.households h where h.id = v_h),
    'people', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'color', p.color, 'avatar', p.avatar) order by p.sort_order)
                 from public.people p where p.household_id = v_h), '[]'),
    'events', coalesce((select json_agg(json_build_object('id', e.id, 'title', e.title, 'person_id', e.person_id,
                 'start_time', e.start_time, 'end_time', e.end_time, 'all_day', e.all_day, 'days_of_week', e.days_of_week,
                 'event_date', e.event_date, 'end_date', e.end_date, 'exception_dates', e.exception_dates))
                 from public.events e where e.household_id = v_h
                   and ((e.event_date between v_today and v_today + 7)
                     or (cardinality(e.days_of_week) > 0 and (e.end_date is null or e.end_date >= v_today)))), '[]'),
    'chores', coalesce((select json_agg(json_build_object('id', ci.id, 'name', c.name, 'assignee_id', ci.assignee_id,
                 'status', ci.status, 'duration_minutes', c.duration_minutes) order by c.sort_order)
                 from public.chore_instances ci join public.chores c on c.id = ci.chore_id and c.household_id = v_h
                 where ci.household_id = v_h and ci.scheduled_date = v_today), '[]'),
    'meals', coalesce((select json_agg(json_build_object('id', m.id, 'meal_date', m.meal_date, 'title', m.title,
                 'dinner_time', m.dinner_time, 'cook_id', m.cook_id, 'recipe_id', m.recipe_id) order by m.meal_date)
                 from public.meals m where m.household_id = v_h and m.meal_date between v_today and v_today + 6), '[]'),
    'recipes', coalesce((select json_agg(json_build_object('id', r.id, 'title', r.title, 'emoji', r.emoji, 'subtitle', r.subtitle,
                 'ingredients', r.ingredients, 'steps', r.steps, 'prep_minutes', r.prep_minutes, 'cook_minutes', r.cook_minutes,
                 'servings_label', r.servings_label, 'timing_label', r.timing_label, 'protein_note', r.protein_note, 'footer', r.footer))
                 from public.recipes r where r.household_id = v_h and r.id in (
                   select m.recipe_id from public.meals m where m.household_id = v_h and m.meal_date between v_today and v_today + 6)), '[]')
  );
end $$;

revoke all on function public.get_display_data(text) from public;
grant execute on function public.get_display_data(text) to anon, authenticated;
revoke all on function public.create_display_token(uuid, text) from public, anon;
revoke all on function public.revoke_display_token(uuid) from public, anon;
revoke all on function public.list_display_tokens(uuid) from public, anon;
grant execute on function public.create_display_token(uuid, text) to authenticated;
grant execute on function public.revoke_display_token(uuid) to authenticated;
grant execute on function public.list_display_tokens(uuid) to authenticated;

create or replace function public.display_mark_chore_done(p_token text, p_chore_instance_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_h uuid;
  v_today date;
  v_tz text := 'America/Chicago';
begin
  if p_token is null or char_length(p_token) < 40 or char_length(p_token) > 100 then
    return false;
  end if;
  select t.household_id into v_h from public.display_tokens t
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and t.revoked_at is null;
  if v_h is null then return false; end if;

  v_today := (now() at time zone v_tz)::date;

  update public.chore_instances
     set status = 'done'
   where id = p_chore_instance_id
     and household_id = v_h
     and scheduled_date = v_today;

  return found;
end $$;

revoke all on function public.display_mark_chore_done(text, uuid) from public;
grant execute on function public.display_mark_chore_done(text, uuid) to anon, authenticated;


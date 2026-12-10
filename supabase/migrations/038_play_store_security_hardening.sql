-- Play Store pre-launch security hardening for Hearth
-- 1. Rate-limit join_household attempts per user (max 8 attempts / 15 min)
-- 2. Restrict push_subscriptions.endpoint to allowed Web Push hosts / FCM tokens (SSRF defense)
-- 3. Tighten UUID regex in private.recipe_photo_household

create table if not exists private.join_rate_limits (
  user_id uuid primary key,
  window_start timestamptz not null default now(),
  attempt_count int not null default 0
);

revoke all on table private.join_rate_limits from public, anon, authenticated;

create or replace function private.check_join_rate_limit(p_uid uuid, p_max int default 8, p_window_secs int default 900)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_count int;
  v_start timestamptz;
begin
  insert into private.join_rate_limits (user_id, window_start, attempt_count)
  values (p_uid, v_now, 1)
  on conflict (user_id) do update set
    attempt_count = case
      when private.join_rate_limits.window_start + make_interval(secs => p_window_secs) <= v_now then 1
      else private.join_rate_limits.attempt_count + 1
    end,
    window_start = case
      when private.join_rate_limits.window_start + make_interval(secs => p_window_secs) <= v_now then v_now
      else private.join_rate_limits.window_start
    end
  returning attempt_count, window_start into v_count, v_start;

  if v_count > p_max then
    raise exception 'Too many attempts. Please wait a few minutes before trying again.';
  end if;
end;
$$;

revoke all on function private.check_join_rate_limit(uuid, int, int) from public, anon, authenticated;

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

  perform private.check_join_rate_limit(uid, 8, 900);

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

alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_endpoint_allowed_chk;

alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_allowed_chk
  check (
    endpoint ~ '^fcm:[A-Za-z0-9:_-]{20,}$'
    or endpoint ~ '^capacitor://'
    or endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
  ) not valid;

create or replace function private.recipe_photo_household(object_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  folder text;
begin
  folder := split_part(coalesce(object_name, ''), '/', 1);
  if folder ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return folder::uuid;
  end if;
  return null;
end;
$$;

-- Hearth migration 033: Clean starter seed for new households & unique passcode check
-- Idempotent: safe to run more than once.
-- Ensures newly created hearths start clean (no hardcoded Lolly/Pop/Katie/Granny
-- people or starter chores) and cannot collide with an existing household passcode.

create or replace function private.seed_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today_date date := (now() at time zone 'America/Chicago')::date;
begin
  if not exists (select 1 from public.households h where h.id = p_household) then
    raise exception 'Hearth not found';
  end if;

  -- Leave existing populated hearths untouched
  if exists (select 1 from public.people p where p.household_id = p_household)
     or exists (select 1 from public.assistant_notes n where n.household_id = p_household) then
    return;
  end if;

  insert into public.assistant_notes (household_id, note_type, title, body, note_date, dismissed)
  values (
    p_household,
    'debrief',
    'Welcome to your Hearth! 🏡',
    'Welcome! Open Us → Edit family to add everyone in your home, and tap Settings anytime to name or connect your household assistant.',
    today_date,
    false
  );
end;
$$;

revoke all on function private.seed_household(uuid) from public, anon, authenticated;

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
  if exists (
    select 1 from public.households h
    where h.passcode_hash = extensions.crypt(p_passcode, h.passcode_hash)
  ) then
    raise exception 'Please choose a different passcode';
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

revoke all on function private.create_household(text, text) from public, anon;
grant execute on function private.create_household(text, text) to authenticated, service_role;

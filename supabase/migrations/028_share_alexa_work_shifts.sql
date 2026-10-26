-- Hearth Migration: Share Alexa's work shifts read-only with Lolly's Hearth
-- Idempotent: safe to run in Supabase SQL editor.
-- Note: Postgres ARE uses \y for word boundary (\b is backspace).
-- Path: supabase/migrations/028_share_alexa_work_shifts.sql

create or replace function private.apply_work_shift_share()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.household_id = 'f81ab9b2-0de0-4451-afc1-ce767859de41'
     and new.person_id = '45622404-6bd7-42b5-8837-ee05776ceffe' then
    if new.title is not null and new.title ~* '^\s*work\y' then
      new.share_scope := 'household';
      new.shared_with_household_id := 'b26c69c0-5a09-4a6b-b0aa-df640201524a';
    elsif new.shared_with_household_id = 'b26c69c0-5a09-4a6b-b0aa-df640201524a' then
      new.share_scope := 'private';
      new.shared_with_household_id := null;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.apply_work_shift_share() from public, anon;
grant execute on function private.apply_work_shift_share() to authenticated, service_role;

drop trigger if exists events_apply_work_shift_share on public.events;
create trigger events_apply_work_shift_share
  before insert or update on public.events
  for each row execute function private.apply_work_shift_share();

-- Backfill existing rows with an UPDATE that fires the trigger
update public.events
set title = title
where household_id = 'f81ab9b2-0de0-4451-afc1-ce767859de41'
  and person_id = '45622404-6bd7-42b5-8837-ee05776ceffe';

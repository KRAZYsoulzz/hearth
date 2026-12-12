-- Hearth migration 039: Built-in AI assistant toggle & memory, chat photo attachments,
-- and per-person meal onboarding food profiles.
-- Idempotent: safe to run more than once.

-- 1. Built-in assistant toggle (on by default) and household memory on households
alter table public.households
  add column if not exists built_in_assistant boolean not null default true;

alter table public.households
  add column if not exists assistant_memory text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.households'::regclass and conname = 'households_assistant_memory_check'
  ) then
    alter table public.households
      add constraint households_assistant_memory_check
      check (char_length(assistant_memory) <= 8000);
  end if;
end $$;

grant select (built_in_assistant, assistant_memory) on public.households to authenticated;
grant update (built_in_assistant, assistant_memory) on public.households to authenticated;

-- 2. Optional photo attachment path on inbox messages (stored in private 'household-media' bucket)
-- Path pattern: {household_id}/chat/{id}.{ext}
alter table public.messages
  add column if not exists photo_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.messages'::regclass and conname = 'messages_photo_path_check'
  ) then
    alter table public.messages
      add constraint messages_photo_path_check
      check (
        photo_path is null
        or (
          char_length(photo_path) between 1 and 300
          and split_part(photo_path, '/', 1) = household_id::text
          and photo_path not like '%..%'
        )
      );
  end if;
end $$;

-- 3. Per-person meal onboarding / dietary preferences profile on people
alter table public.people
  add column if not exists food_profile jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.people'::regclass and conname = 'people_food_profile_check'
  ) then
    alter table public.people
      add constraint people_food_profile_check
      check (
        jsonb_typeof(food_profile) = 'object'
        and octet_length(food_profile::text) <= 8192
      );
  end if;
end $$;

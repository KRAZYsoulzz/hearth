-- Hearth migration 034: Per-household custom avatars & family scene banners
-- Idempotent: safe to run more than once.
-- Uses a private Supabase Storage bucket ('household-media') walled off by
-- household_id prefix via private.is_member(private.recipe_photo_household(name)).

-- 1. Optional custom avatar photo path on people
alter table public.people
  add column if not exists avatar_photo_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.people'::regclass and conname = 'people_avatar_photo_path_check'
  ) then
    alter table public.people
      add constraint people_avatar_photo_path_check
      check (
        avatar_photo_path is null
        or (
          char_length(avatar_photo_path) between 1 and 300
          and split_part(avatar_photo_path, '/', 1) = household_id::text
          and avatar_photo_path not like '%..%'
        )
      );
  end if;
end $$;

-- 2. Optional custom family banner photo path on households
alter table public.households
  add column if not exists banner_photo_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.households'::regclass and conname = 'households_banner_photo_path_check'
  ) then
    alter table public.households
      add constraint households_banner_photo_path_check
      check (
        banner_photo_path is null
        or (
          char_length(banner_photo_path) between 1 and 300
          and split_part(banner_photo_path, '/', 1) = id::text
          and banner_photo_path not like '%..%'
        )
      );
  end if;
end $$;

-- Column-level grants on households so members and household bots can read/set their banner
grant select (banner_photo_path) on public.households to authenticated;
grant update (banner_photo_path) on public.households to authenticated;

-- 3. Private storage bucket for per-household avatars and banners
-- Paths:
--   {household_id}/avatars/{person_id}-{id}.{ext}
--   {household_id}/banners/{id}.{ext}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'household-media',
  'household-media',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'household_media_select'
  ) then
    create policy household_media_select on storage.objects
      for select to authenticated
      using (
        bucket_id = 'household-media'
        and (select private.is_member(private.recipe_photo_household(name)))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'household_media_insert'
  ) then
    create policy household_media_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'household-media'
        and (select private.is_member(private.recipe_photo_household(name)))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'household_media_update'
  ) then
    create policy household_media_update on storage.objects
      for update to authenticated
      using (
        bucket_id = 'household-media'
        and (select private.is_member(private.recipe_photo_household(name)))
      )
      with check (
        bucket_id = 'household-media'
        and (select private.is_member(private.recipe_photo_household(name)))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'household_media_delete'
  ) then
    create policy household_media_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'household-media'
        and (select private.is_member(private.recipe_photo_household(name)))
      );
  end if;
end $$;

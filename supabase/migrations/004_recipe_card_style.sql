-- Additive Chef Pip card fields. Does not rewrite existing recipes.
-- Path: supabase/migrations/004_recipe_card_style.sql
-- Run this whole file in the SQL editor after 002_events_meals_recipes.sql.
-- Hearth still shows a recipe from the original columns if this file has not been applied yet.

alter table public.recipes add column if not exists emoji text not null default '';
alter table public.recipes add column if not exists subtitle text not null default '';
alter table public.recipes add column if not exists servings_label text not null default '';
alter table public.recipes add column if not exists protein_note text not null default '';
alter table public.recipes add column if not exists timing_label text not null default '';
alter table public.recipes add column if not exists footer text not null default '';

alter table public.recipes drop constraint if exists recipes_emoji_len;
alter table public.recipes add constraint recipes_emoji_len check (char_length(emoji) <= 16);
alter table public.recipes drop constraint if exists recipes_subtitle_len;
alter table public.recipes add constraint recipes_subtitle_len check (char_length(subtitle) <= 80);
alter table public.recipes drop constraint if exists recipes_servings_label_len;
alter table public.recipes add constraint recipes_servings_label_len check (char_length(servings_label) <= 80);
alter table public.recipes drop constraint if exists recipes_protein_note_len;
alter table public.recipes add constraint recipes_protein_note_len check (char_length(protein_note) <= 80);
alter table public.recipes drop constraint if exists recipes_timing_label_len;
alter table public.recipes add constraint recipes_timing_label_len check (char_length(timing_label) <= 40);
alter table public.recipes drop constraint if exists recipes_footer_len;
alter table public.recipes add constraint recipes_footer_len check (char_length(footer) <= 120);

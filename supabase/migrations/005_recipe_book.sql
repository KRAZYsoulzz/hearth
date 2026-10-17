-- Additive recipe-book fields. Does not rewrite existing recipes.
-- Path: supabase/migrations/005_recipe_book.sql
-- Run this whole file in the SQL editor after 004_recipe_card_style.sql.
-- The book still lists every recipe if this file has not been applied yet.
-- Favorites and an explicit treat/dinner label save once it has been applied.
-- Until then, a title like "pops" or "treat" is shown as a treat.

alter table public.recipes add column if not exists kind text not null default 'dinner';
alter table public.recipes add column if not exists favorite boolean not null default false;

alter table public.recipes drop constraint if exists recipes_kind_check;
alter table public.recipes add constraint recipes_kind_check check (kind in ('dinner', 'treat'));

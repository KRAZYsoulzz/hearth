-- Hearth upgrade: multiple assignees on chores and multiple cooks on meals.
-- Idempotent: safe to run more than once in the Supabase SQL editor.
-- Path: supabase/migrations/006_multi_assignees.sql

alter table public.chore_instances
  add column if not exists assignee_ids uuid[] not null default '{}';

alter table public.meals
  add column if not exists cook_ids uuid[] not null default '{}';

update public.chore_instances
set assignee_ids = array[assignee_id]
where assignee_id is not null and cardinality(assignee_ids) = 0;

update public.meals
set cook_ids = array[cook_id]
where cook_id is not null and cardinality(cook_ids) = 0;

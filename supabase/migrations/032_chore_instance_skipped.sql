-- 032_chore_instance_skipped.sql
-- Hearth: removing a chore from a day keeps the row with status 'skipped' instead of deleting it.
--
-- Why: the notify sweep (Netlify, every 10 min) calls ensure_daily_chore_instances for today,
-- and the app's fillDailyChores / planWeek top up missing chore days. A hard-deleted chore day
-- looked "missing", so it was re-created and came back after an app restart.
-- ensure_daily_chore_instances already skips any (chore_id, scheduled_date) that has a row,
-- so a 'skipped' row is enough to keep it removed. No function changes needed.
--
-- ORDER: ship the app first (PR adds 'skipped' handling), then apply this. Older app builds
-- would show a 'skipped' row as a to-do. Until this is applied the app falls back to delete.
-- Idempotent: safe to re-run.

alter table public.chore_instances drop constraint if exists chore_instances_status_check;
alter table public.chore_instances
  add constraint chore_instances_status_check
  check (status = any (array['todo'::text, 'in_progress'::text, 'done'::text, 'skipped'::text]));

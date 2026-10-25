-- Hearth: weekday picker for chores
-- days_of_week: 0=Sun..6=Sat. NULL = legacy behavior (spread by times_per_week).
alter table public.chores
  add column if not exists days_of_week smallint[]
  check (days_of_week is null or (days_of_week <@ array[0,1,2,3,4,5,6]::smallint[]));
-- Backfill: daily chores get all 7 days (e.g. Sweep/Vacuum).
update public.chores set days_of_week = array[0,1,2,3,4,5,6]::smallint[]
  where times_per_week >= 7 and days_of_week is null;

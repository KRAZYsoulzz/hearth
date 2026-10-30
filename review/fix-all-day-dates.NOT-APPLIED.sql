-- ============================================================================
-- NOT APPLIED. REVIEW ONLY. Do not run without Gage's explicit OK.
-- Fix all-day events that were stored one day early (America/Chicago).
--
-- Background: before PR #21 (merged 2026-10-25), device calendar sync read
-- all-day timestamps (UTC midnight) with LOCAL getters, so Oct 31 was saved as
-- Oct 30 and the exclusive end date was stored as-is.
-- NOTE: device-sourced rows (source = 'device', with external_id) also
-- self-heal on the next device sync once the app has this PR's build.
-- This script is for rows that will NOT self-heal (e.g. deleted from device,
-- manual or agent-created rows, shared copies). Review every row first.
-- ============================================================================

-- STEP 1: DRY RUN (read-only). Run this alone, eyeball the rows, confirm each one
-- is really one day early. Adjust the WHERE / add `and id in (...)` as needed.
select id, household_id, title, source, event_date, end_date, created_at
from public.events
where all_day = true
  and event_date is not null
  and source = 'device'
  and created_at < timestamptz '2026-10-25 08:19:00-05'   -- before the PR #21 fix
order by event_date, title;

-- STEP 2: THE FIX (only after step 1 has been reviewed and approved).
-- Wrapped in a transaction that ROLLS BACK by default; change to COMMIT
-- only once the printed counts and rows look right.
begin;

with fixed as (
  update public.events e
  set event_date = e.event_date + 1,
      end_date = case
        when e.end_date is null then null
        when e.end_date <= e.event_date + 1 then null   -- legacy exclusive end of a 1-day event
        else e.end_date + 1                              -- real multi-day event
      end,
      exception_dates = coalesce(
        (select array_agg(d + 1) from unnest(e.exception_dates) as d), '{}'::date[])
  where e.all_day = true
    and e.event_date is not null
    and e.source = 'device'
    and e.created_at < timestamptz '2026-10-25 08:19:00-05'
  returning e.id
)
select count(*) as rows_fixed from fixed;

rollback;  -- replace with `commit;` after review + Gage's OK

-- Hearth migration 035: Allow household members (and bots) to update
-- their own Honey-Do label, weather location, and timezone.
-- Idempotent. Protected by households_update RLS (private.is_member(id))
-- and check constraints from migrations 024 and 030.

grant update (honey_do_label, location_name, latitude, longitude, timezone)
  on public.households
  to authenticated;

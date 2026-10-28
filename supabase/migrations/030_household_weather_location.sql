-- 030: per-household location for the weather line in the daily brief (nullable; weather is off where unset).
-- Values for Hilltop / Lolly's are set separately (see review notes); this migration is schema only.
alter table public.households
  add column if not exists location_name text
    check (location_name is null or char_length(btrim(location_name)) between 1 and 80),
  add column if not exists latitude double precision
    check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision
    check (longitude is null or longitude between -180 and 180),
  add column if not exists timezone text
    check (timezone is null or char_length(btrim(timezone)) between 1 and 64);

-- latitude and longitude must be set together (or both left null = weather off for that household)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.households'::regclass and conname = 'households_lat_lon_together'
  ) then
    alter table public.households
      add constraint households_lat_lon_together
      check ((latitude is null) = (longitude is null));
  end if;
end $$;

-- households uses column-level grants (see 012/024). Members (and household bots, who sign in
-- as members) can READ the location through the existing households_select RLS policy
-- (is_member). Nobody can UPDATE it from the app/bots; it is set here by the developer.
grant select (location_name, latitude, longitude, timezone) on public.households to authenticated;

-- 030: per-household location for the weather line in the daily brief (nullable; weather is off where unset).
-- Hilltop and Lolly's Hearth both live in Watauga, TX (Gage, Oct 27 2026).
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

-- Per-household values. Gage (Oct 27, 7:51 PM CT): "we both live in Watauga."
-- Watauga, TX = 32.85791, -97.25474 (Open-Meteo geocoding).
-- Hilltop Hearth
update public.households
set location_name = 'Watauga, TX',
    latitude      = 32.85791,
    longitude     = -97.25474,
    timezone      = 'America/Chicago'
where id = 'f81ab9b2-0de0-4451-afc1-ce767859de41';

-- Lolly's Hearth
update public.households
set location_name = 'Watauga, TX',
    latitude      = 32.85791,
    longitude     = -97.25474,
    timezone      = 'America/Chicago'
where id = 'b26c69c0-5a09-4a6b-b0aa-df640201524a';

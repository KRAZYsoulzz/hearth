-- 029: names of people on events shared INTO the caller's household.
-- Lets a household label/filter shared events (e.g. Hilltop's Alexa shifts in Lolly's Hearth)
-- without granting SELECT on the source household's people table.
-- Returns only (person_id, name) for events where share_scope='household' and
-- shared_with_household_id = hh (or event_shares to hh), and only if the caller is a member of hh.
create or replace function public.shared_event_people(hh uuid)
returns table (person_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct p.id, p.name
  from public.events e
  join public.people p on p.id = e.person_id
  where (select private.is_member(hh))
    and e.household_id <> hh
    and (
      (e.share_scope = 'household' and e.shared_with_household_id = hh)
      or exists (select 1 from public.event_shares es where es.event_id = e.id and es.household_id = hh)
    );
$$;

revoke all on function public.shared_event_people(uuid) from public, anon;
grant execute on function public.shared_event_people(uuid) to authenticated;

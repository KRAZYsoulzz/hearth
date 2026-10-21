-- Let a household-member bot (signed in via join_household) post inbox replies
-- and assistant notes, still restricted to its own household by RLS.
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (
    (select private.is_member(household_id))
    and author_kind in ('person', 'assistant')
  );

drop policy if exists notes_insert on public.assistant_notes;
create policy notes_insert on public.assistant_notes for insert to authenticated
  with check ((select private.is_member(household_id)));

grant insert (household_id, note_type, title, body, note_date, dismissed) on public.assistant_notes to authenticated;

-- Members (and their bot) can read and set the assistant name and debrief settings.
grant select (assistant_name, debrief_style, debrief_include_tomorrow) on public.households to authenticated;
grant update (assistant_name, debrief_style, debrief_include_tomorrow) on public.households to authenticated;

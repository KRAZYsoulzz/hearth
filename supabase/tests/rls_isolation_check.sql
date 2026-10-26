-- RLS isolation check. Runs as a DO block and ALWAYS aborts (raise) so nothing persists.
-- Usage: run after (or appended to) a migration inside one statement batch.
do $t$
declare
  hill uuid := 'f81ab9b2-0de0-4451-afc1-ce767859de41';
  lolly uuid := 'b26c69c0-5a09-4a6b-b0aa-df640201524a';
  outsider_h uuid := 'a68a717a-8191-4349-865c-cbaba8f329e4';
  u_hill uuid := '6d5a5472-3a43-47e2-8f73-c96f53d2ed96';
  u_out uuid := '9787b16e-3130-43f0-a8c4-6f8aabb1a9eb';
  r jsonb := '{}';
  n int; ok boolean; ev uuid;
begin
  -- outsider
  perform set_config('request.jwt.claims', json_build_object('sub',u_out,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.list_family_households(); r := r || jsonb_build_object('out_list_households', n);
  select count(*) into n from public.recipes where household_id in (hill,lolly); r := r || jsonb_build_object('out_family_recipes', n);
  select count(*) into n from public.events where household_id in (hill,lolly); r := r || jsonb_build_object('out_family_events', n);
  select count(*) into n from public.messages where household_id in (hill,lolly); r := r || jsonb_build_object('out_family_messages', n);
  select count(*) into n from public.people where household_id in (hill,lolly); r := r || jsonb_build_object('out_family_people', n);
  select count(*) into n from public.households where id in (hill,lolly); r := r || jsonb_build_object('out_family_households_rows', n);
  begin
    insert into public.events (household_id, title, event_date, shared_with_household_id, share_scope) values (outsider_h, 'x', current_date, hill, 'household') returning id into ev;
    r := r || '{"out_share_event_into_family":"ALLOWED"}';
  exception when others then r := r || jsonb_build_object('out_share_event_into_family', 'blocked: '||left(sqlerrm,60)); end;
  begin
    insert into public.events (household_id, title, event_date) values (outsider_h, 'x', current_date) returning id into ev;
    insert into public.event_shares (event_id, household_id) values (ev, hill);
    r := r || '{"out_event_shares_into_family":"ALLOWED"}';
  exception when others then r := r || jsonb_build_object('out_event_shares_into_family', 'blocked: '||left(sqlerrm,60)); end;
  begin
    perform private.reseed_starter(hill); r := r || '{"out_reseed_family":"ALLOWED"}';
  exception when others then r := r || jsonb_build_object('out_reseed_family', 'blocked: '||left(sqlerrm,60)); end;
  -- family member
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub',u_hill,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.list_family_households(); r := r || jsonb_build_object('hill_list_households', n);
  select count(*) into n from public.recipes where household_id = lolly; r := r || jsonb_build_object('hill_sees_lolly_shared_recipes', n);
  select count(*) into n from public.events where household_id = hill; r := r || jsonb_build_object('hill_own_events', n);
  select count(*) into n from public.messages where household_id = lolly; r := r || jsonb_build_object('hill_sees_lolly_messages', n);
  select count(*) into n from public.recipes where household_id = outsider_h; r := r || jsonb_build_object('hill_sees_outsider_recipes', n);
  begin
    insert into public.events (household_id, title, event_date) values (hill, 'sec-test', current_date) returning id into ev;
    insert into public.event_shares (event_id, household_id) values (ev, lolly);
    r := r || '{"hill_share_to_lolly":"allowed"}';
  exception when others then r := r || jsonb_build_object('hill_share_to_lolly', 'BLOCKED: '||left(sqlerrm,60)); end;
  begin
    insert into public.event_shares (event_id, household_id) values (ev, outsider_h);
    r := r || '{"hill_share_to_outsider":"ALLOWED"}';
  exception when others then r := r || jsonb_build_object('hill_share_to_outsider', 'blocked: '||left(sqlerrm,60)); end;
  -- anon
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  r := r || jsonb_build_object('anon_display_bad_token', public.get_display_data(repeat('x',43)) is null);
  begin perform count(*) from public.event_shares; r := r || '{"anon_event_shares":"ALLOWED"}';
  exception when others then r := r || '{"anon_event_shares":"blocked"}'; end;
  reset role;
  raise exception 'RESULT %', r;
end $t$;

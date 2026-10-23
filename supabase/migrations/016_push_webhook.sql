-- Hearth: immediately trigger push notification sweep when Pip posts a note or reply.
-- Path: supabase/migrations/016_push_webhook.sql

create extension if not exists pg_net with schema extensions;

create or replace function private.trigger_push_sweep()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'messages' and new.author_kind is distinct from 'assistant' then
    return new;
  end if;

  begin
    perform net.http_post(
      url := 'https://hilltophearth.netlify.app/.netlify/functions/push',
      body := jsonb_build_object('sweep', true, 'table', tg_table_name, 'id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000
    );
  exception when others then
    raise warning 'push sweep webhook skipped: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function private.trigger_push_sweep() from public, anon, authenticated;

drop trigger if exists notes_push_webhook on public.assistant_notes;
create trigger notes_push_webhook
  after insert on public.assistant_notes
  for each row execute function private.trigger_push_sweep();

drop trigger if exists messages_assistant_push_webhook on public.messages;
create trigger messages_assistant_push_webhook
  after insert on public.messages
  for each row execute function private.trigger_push_sweep();

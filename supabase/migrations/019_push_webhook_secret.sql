-- Hearth: trigger push notification sweep authenticated by push_secret from Vault.
-- Path: supabase/migrations/019_push_webhook_secret.sql

create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create or replace function private.trigger_push_sweep()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  if tg_table_name = 'messages' and new.author_kind is distinct from 'assistant' then
    return new;
  end if;

  begin
    select decrypted_secret into v_secret
      from vault.decrypted_secrets
      where name = 'push_secret';

    if v_secret is null or v_secret = '' then
      raise warning 'push sweep webhook skipped: push_secret missing in vault';
      return new;
    end if;

    perform net.http_post(
      url := 'https://hilltophearth.netlify.app/.netlify/functions/push',
      body := jsonb_build_object('sweep', true, 'table', tg_table_name, 'id', new.id),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-secret', v_secret
      ),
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

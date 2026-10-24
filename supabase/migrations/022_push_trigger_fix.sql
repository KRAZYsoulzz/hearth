-- Hearth: trigger push notification sweep authenticated by push_secret from Vault.
-- Path: supabase/migrations/022_push_trigger_fix.sql
-- Fix: avoid evaluating new.author_kind on tables without that column (e.g. assistant_notes).

create or replace function private.trigger_push_sweep()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  if tg_table_name = 'messages' then
    if (to_jsonb(new)->>'author_kind') is distinct from 'assistant' then
      return new;
    end if;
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

-- Hearth: add addressee column to messages ('house_pip' | 'pip')
-- and extend inbox webhook routing per target addressee.
-- Path: supabase/migrations/014_inbox_addressee.sql

-- 1. messages: addressee column
alter table public.messages
  add column if not exists addressee text not null default 'house_pip' check (addressee in ('house_pip', 'pip'));

grant insert (addressee) on public.messages to authenticated;

-- 2. inbox_webhooks: target column and composite primary key
alter table public.inbox_webhooks
  add column if not exists target text not null default 'house_pip' check (target in ('house_pip', 'pip'));

alter table public.inbox_webhooks drop constraint if exists inbox_webhooks_pkey;
alter table public.inbox_webhooks add constraint inbox_webhooks_pkey primary key (household_id, target);

-- 3. Replace notify_inbox_webhook trigger function
create or replace function private.notify_inbox_webhook()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg public.inbox_webhooks%rowtype;
  v_url text;
  v_key text;
  v_headers jsonb := jsonb_build_object('Content-Type', 'application/json');
begin
  if new.author_kind is distinct from 'person' then
    return new;
  end if;

  begin
    select * into cfg from public.inbox_webhooks w
      where w.household_id = new.household_id and w.target = new.addressee and w.enabled;
    if not found then
      return new;
    end if;

    select s.decrypted_secret into v_url from vault.decrypted_secrets s
      where s.name = cfg.url_secret_name;
    if v_url is null or v_url = '' then
      return new;
    end if;

    if cfg.key_secret_name is not null then
      select s.decrypted_secret into v_key from vault.decrypted_secrets s
        where s.name = cfg.key_secret_name;
      if v_key is not null and v_key <> '' then
        v_headers := v_headers || jsonb_build_object(
          cfg.header_name,
          case when cfg.bearer_prefix then 'Bearer ' || v_key else v_key end);
      end if;
    end if;

    perform net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'event', 'hearth.inbox.message',
        'household_id', new.household_id,
        'message_id', new.id,
        'author', new.author_label,
        'addressee', new.addressee,
        'preview', left(new.body, 200),
        'created_at', new.created_at),
      headers := v_headers,
      timeout_milliseconds := 5000);
  exception when others then
    raise warning 'inbox webhook skipped: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function private.notify_inbox_webhook() from public, anon, authenticated;

drop trigger if exists messages_inbox_webhook on public.messages;
create trigger messages_inbox_webhook
  after insert on public.messages
  for each row execute function private.notify_inbox_webhook();

-- Hearth: wake the household bot when a person posts to the inbox.
-- Path: supabase/migrations/010_inbox_webhook.sql
-- URL and key live in Supabase Vault; this table only stores secret NAMES.

create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create table if not exists public.inbox_webhooks (
  household_id uuid primary key references public.households (id) on delete cascade,
  url_secret_name text not null,
  key_secret_name text,
  header_name text not null default 'Authorization',
  bearer_prefix boolean not null default true,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS on, no policies: invisible to anon/authenticated.
alter table public.inbox_webhooks enable row level security;
revoke all on public.inbox_webhooks from anon, authenticated;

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
      where w.household_id = new.household_id and w.enabled;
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

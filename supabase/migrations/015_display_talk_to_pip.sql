-- Hearth: display "Talk to Pip" RPCs and rate limiting
-- Path: supabase/migrations/015_display_talk_to_pip.sql

create extension if not exists pgcrypto with schema extensions;

-- 1. Replace private.enforce_message() to allow person_id = null for author_kind = 'person'
--    ONLY when hearth.display_post is set to '1' in the current transaction.
create or replace function private.enforce_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_kind = 'assistant' then
    if new.person_id is not null then
      raise exception 'House Pip messages do not have a person author';
    end if;
    if new.author_label is null or btrim(new.author_label) = '' then
      new.author_label := 'House Pip';
    end if;
  elsif new.author_kind = 'person' then
    if new.person_id is null then
      if coalesce(current_setting('hearth.display_post', true), '') <> '1' then
        raise exception 'Message author is not in this hearth';
      end if;
    elsif not exists (
      select 1 from public.people p
      where p.id = new.person_id and p.household_id = new.household_id
    ) then
      raise exception 'Message author is not in this hearth';
    end if;
  else
    raise exception 'Unknown author';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_message() from public, anon;
grant execute on function private.enforce_message() to authenticated, service_role;

-- 2. Display message log for rate limiting
create table if not exists public.display_message_log (
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null references public.display_tokens (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.display_message_log enable row level security;
revoke all on public.display_message_log from anon, authenticated;

create index if not exists display_message_log_token_created_idx
  on public.display_message_log (token_id, created_at);

-- 3. display_post_message(p_token text, p_body text) returns json
create or replace function public.display_post_message(p_token text, p_body text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tok uuid;
  v_h uuid;
  v_body text;
  v_rate_count int;
  v_msg_id uuid;
begin
  if p_token is null or char_length(p_token) < 40 or char_length(p_token) > 100 then
    return json_build_object('ok', false, 'error', 'invalid_token');
  end if;

  select t.id, t.household_id into v_tok, v_h
    from public.display_tokens t
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and t.revoked_at is null;

  if v_h is null then
    return json_build_object('ok', false, 'error', 'invalid_token');
  end if;

  v_body := btrim(coalesce(p_body, ''));
  if v_body = '' or char_length(v_body) > 200 then
    return json_build_object('ok', false, 'error', 'invalid_body');
  end if;

  select count(*) into v_rate_count
    from public.display_message_log
   where token_id = v_tok
     and created_at >= now() - interval '10 minutes';

  if v_rate_count >= 10 then
    return json_build_object('ok', false, 'error', 'rate_limited');
  end if;

  insert into public.display_message_log (token_id)
  values (v_tok);

  perform set_config('hearth.display_post', '1', true);

  insert into public.messages (household_id, author_kind, person_id, author_label, body, addressee)
  values (v_h, 'person', null, 'Kitchen display', v_body, 'pip')
  returning id into v_msg_id;

  return json_build_object('ok', true, 'id', v_msg_id);
end;
$$;

-- 4. display_recent_pip_messages(p_token text) returns json
create or replace function public.display_recent_pip_messages(p_token text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_h uuid;
begin
  if p_token is null or char_length(p_token) < 40 or char_length(p_token) > 100 then
    return '[]'::json;
  end if;

  select t.household_id into v_h
    from public.display_tokens t
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and t.revoked_at is null;

  if v_h is null then
    return '[]'::json;
  end if;

  return coalesce(
    (
      select json_agg(
        json_build_object(
          'id', m.id,
          'author_kind', m.author_kind,
          'author_label', m.author_label,
          'body', m.body,
          'created_at', m.created_at
        )
        order by m.created_at asc, m.id asc
      )
      from (
        select id, author_kind, author_label, body, created_at
          from public.messages
         where household_id = v_h
           and addressee = 'pip'
         order by created_at desc, id desc
         limit 20
      ) m
    ),
    '[]'::json
  );
end;
$$;

-- 5. Revoke and grant
revoke all on function public.display_post_message(text, text) from public;
grant execute on function public.display_post_message(text, text) to anon, authenticated;

revoke all on function public.display_recent_pip_messages(text) from public;
grant execute on function public.display_recent_pip_messages(text) to anon, authenticated;

-- Additive migration for web push and private calendar feeds.
-- Idempotent. Does not delete or rewrite existing rows.
-- Path: supabase/migrations/003_push_and_calendar.sql
-- Run this whole file in the Supabase SQL editor after 002_events_meals_recipes.sql.

alter table public.people add column if not exists notify_reminders boolean not null default true;
alter table public.people add column if not exists notify_notes boolean not null default true;
alter table public.people add column if not exists notify_inbox boolean not null default true;
alter table public.people add column if not exists notify_chores boolean not null default true;

alter table public.chore_instances add column if not exists assignee_set_at timestamptz;

create or replace function private.stamp_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is not null and new.assignee_id is distinct from old.assignee_id then
    new.assignee_set_at := now();
  elsif new.assignee_id is null then
    new.assignee_set_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists chore_instances_assignee on public.chore_instances;
create trigger chore_instances_assignee
  before insert or update on public.chore_instances
  for each row execute function private.stamp_assignee();

grant execute on function private.stamp_assignee() to authenticated, service_role;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid references public.people (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_key unique (endpoint)
);

create table if not exists public.calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid references public.people (id) on delete cascade,
  token text not null,
  include_events boolean not null default true,
  include_chores boolean not null default true,
  include_meals boolean not null default true,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint calendar_feeds_token_key unique (token),
  constraint calendar_feeds_token_len check (char_length(token) between 32 and 200)
);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  constraint notification_deliveries_once unique (person_id, dedupe_key)
);

create index if not exists push_subscriptions_household_idx on public.push_subscriptions (household_id);
create index if not exists calendar_feeds_household_idx on public.calendar_feeds (household_id);

create or replace function private.enforce_household_person()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.person_id is not null and not exists (
    select 1 from public.people p
    where p.id = new.person_id and p.household_id = new.household_id
  ) then
    raise exception 'That person is not in this hearth';
  end if;
  return new;
end;
$$;

drop trigger if exists push_subscriptions_person on public.push_subscriptions;
create trigger push_subscriptions_person
  before insert or update on public.push_subscriptions
  for each row execute function private.enforce_household_person();

drop trigger if exists calendar_feeds_person on public.calendar_feeds;
create trigger calendar_feeds_person
  before insert or update on public.calendar_feeds
  for each row execute function private.enforce_household_person();

grant execute on function private.enforce_household_person() to authenticated, service_role;

revoke all on table public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

revoke all on table public.calendar_feeds from anon, authenticated;
grant select, insert, update, delete on public.calendar_feeds to authenticated;
grant select, insert, update, delete on public.calendar_feeds to service_role;

revoke all on table public.notification_deliveries from anon, authenticated;
grant select, insert, update, delete on public.notification_deliveries to service_role;

alter table public.push_subscriptions enable row level security;
alter table public.push_subscriptions force row level security;
alter table public.calendar_feeds enable row level security;
alter table public.calendar_feeds force row level security;
alter table public.notification_deliveries enable row level security;
alter table public.notification_deliveries force row level security;

drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists push_subscriptions_insert on public.push_subscriptions;
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists push_subscriptions_update on public.push_subscriptions;
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using ((select private.is_member(household_id)));

drop policy if exists calendar_feeds_select on public.calendar_feeds;
create policy calendar_feeds_select on public.calendar_feeds for select to authenticated
  using ((select private.is_member(household_id)));
drop policy if exists calendar_feeds_insert on public.calendar_feeds;
create policy calendar_feeds_insert on public.calendar_feeds for insert to authenticated
  with check ((select private.is_member(household_id)));
drop policy if exists calendar_feeds_update on public.calendar_feeds;
create policy calendar_feeds_update on public.calendar_feeds for update to authenticated
  using ((select private.is_member(household_id)))
  with check ((select private.is_member(household_id)));
drop policy if exists calendar_feeds_delete on public.calendar_feeds;
create policy calendar_feeds_delete on public.calendar_feeds for delete to authenticated
  using ((select private.is_member(household_id)));

do $$
begin
  alter publication supabase_realtime add table public.push_subscriptions;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.calendar_feeds;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

comment on table public.push_subscriptions is
  'One browser push subscription per device. The Netlify notify function sends with the service role.';
comment on table public.calendar_feeds is
  'Private iCal tokens. Null person_id is the whole household. revoked_at disables the link.';
comment on table public.notification_deliveries is
  'Service-role log so a due reminder or Pip note is pushed once per person.';
comment on column public.chore_instances.assignee_set_at is
  'Set when assignee_id changes to someone. Existing rows stay null so old chores are not pushed.';

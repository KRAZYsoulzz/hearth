-- Migration 037: Kroger API OAuth connection + synced grocery item tracking
-- Both tables are service-role only (RLS enabled, all privileges revoked from anon/authenticated/public)
-- so Kroger OAuth tokens are never readable from client apps.

create table if not exists public.kroger_connections (
  household_id uuid primary key references public.households(id) on delete cascade,
  location_id text not null,
  location_name text not null default '',
  refresh_token text not null,
  access_token text,
  access_token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.kroger_connections enable row level security;
revoke all on table public.kroger_connections from public, anon, authenticated;

create table if not exists public.kroger_synced_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  grocery_item_id uuid not null references public.grocery_items(id) on delete cascade,
  upc text not null,
  matched_name text not null,
  quantity integer not null default 1 check (quantity >= 1 and quantity <= 99),
  unit_price numeric(10, 2),
  synced_at timestamptz not null default now(),
  unique (household_id, grocery_item_id)
);

create index if not exists kroger_synced_items_household_idx
  on public.kroger_synced_items (household_id);

alter table public.kroger_synced_items enable row level security;
revoke all on table public.kroger_synced_items from public, anon, authenticated;

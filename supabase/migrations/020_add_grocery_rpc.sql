-- Hearth Migration: Race-safe add grocery RPC
-- Path: supabase/migrations/020_add_grocery_rpc.sql

-- Helper: Normalize grocery item key (mirrors normalizeKey in src/lib/groceries.ts)
create or replace function private.grocery_normalize_key(p_text text)
returns text
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v text;
begin
  v := lower(p_text);
  v := regexp_replace(v, '^\d+(?:\.\d+)?\s*(?:lbs?|oz|cups?|tbsp|tsp|cloves?|cans?|packages?|packs?|bags?|boxes?)?\s+', '', 'i');
  v := regexp_replace(v, '[^a-z0-9\s]+', '', 'g');
  v := regexp_replace(v, '\s+', ' ', 'g');
  return btrim(v);
end;
$$;

revoke all on function private.grocery_normalize_key(text) from public, anon;
grant execute on function private.grocery_normalize_key(text) to authenticated, service_role;

-- Helper: Parse grocery item quantity (mirrors parseItemQuantity in src/lib/groceries.ts)
create or replace function private.parse_grocery_item(
  p_raw text,
  out base_name text,
  out key text,
  out count int
)
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_trimmed text;
  v_m text[];
begin
  v_trimmed := btrim(p_raw);

  -- 1. Parenthesized: /^(.*?)\s*\((?:x|×)\s*(\d+)\)$/i
  v_m := regexp_match(v_trimmed, '^(.*?)\s*\((?:x|×)\s*(\d+)\)$', 'i');
  if v_m is not null and btrim(v_m[1]) <> '' then
    base_name := btrim(v_m[1]);
    count := greatest(1, coalesce(substring(v_m[2] from 1 for 9)::int, 1));
    key := private.grocery_normalize_key(base_name);
    return;
  end if;

  -- 2. Bare trailing: /^(.*?)\s+(?:x|×)\s*(\d+)$/i
  v_m := regexp_match(v_trimmed, '^(.*?)\s+(?:x|×)\s*(\d+)$', 'i');
  if v_m is not null and btrim(v_m[1]) <> '' then
    base_name := btrim(v_m[1]);
    count := greatest(1, coalesce(substring(v_m[2] from 1 for 9)::int, 1));
    key := private.grocery_normalize_key(base_name);
    return;
  end if;

  -- 3. Leading: /^(\d+)\s*(?:x|×)\s+(.+)$/i
  v_m := regexp_match(v_trimmed, '^(\d+)\s*(?:x|×)\s+(.+)$', 'i');
  if v_m is not null and btrim(v_m[2]) <> '' then
    base_name := btrim(v_m[2]);
    count := greatest(1, coalesce(substring(v_m[1] from 1 for 9)::int, 1));
    key := private.grocery_normalize_key(base_name);
    return;
  end if;

  -- 4. Default: count 1
  base_name := v_trimmed;
  count := 1;
  key := private.grocery_normalize_key(base_name);
  return;
end;
$$;

revoke all on function private.parse_grocery_item(text) from public, anon;
grant execute on function private.parse_grocery_item(text) to authenticated, service_role;

-- Main RPC: public.add_grocery
drop function if exists public.add_grocery(uuid, text, uuid);

create or replace function public.add_grocery(
  p_household uuid,
  p_name text,
  p_id uuid default null
)
returns setof public.grocery_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text;
  v_inc record;
  v_existing record;
  v_ex record;
  v_next_count int;
  v_merged_name text;
  v_next_order int;
begin
  -- 1. Security & validation
  if p_household is null or not private.is_member(p_household) then
    raise exception 'not allowed';
  end if;

  v_clean := btrim(coalesce(p_name, ''));
  if char_length(v_clean) < 1 or char_length(v_clean) > 80 then
    raise exception 'Item name must be between 1 and 80 characters';
  end if;

  -- 2. Parse quantity and key exactly like src/lib/groceries.ts
  select * into v_inc from private.parse_grocery_item(v_clean);

  -- 3. Advisory lock per household and item key
  perform pg_advisory_xact_lock(hashtext(p_household::text || v_inc.key));

  -- 4. Find matching not-done item (mirroring findMatchingGrocery)
  if v_inc.key <> '' then
    for v_existing in
      select id, name, done, sort_order
      from public.grocery_items
      where household_id = p_household and not done
      order by sort_order
    loop
      select * into v_ex from private.parse_grocery_item(v_existing.name);
      if v_ex.key = v_inc.key or lower(v_ex.base_name) = lower(v_inc.base_name) then
        v_next_count := v_ex.count + v_inc.count;
        v_merged_name := left(v_ex.base_name || ' (×' || v_next_count::text || ')', 80);

        return query
        update public.grocery_items
        set name = v_merged_name
        where id = v_existing.id
        returning *;
        return;
      end if;
    end loop;
  end if;

  -- 5. No match: insert new row with next sort_order
  select coalesce(max(sort_order), -1) + 1
  into v_next_order
  from public.grocery_items
  where household_id = p_household;

  if p_id is not null then
    return query
    insert into public.grocery_items (id, household_id, name, done, sort_order)
    values (p_id, p_household, v_clean, false, v_next_order)
    returning *;
  else
    return query
    insert into public.grocery_items (household_id, name, done, sort_order)
    values (p_household, v_clean, false, v_next_order)
    returning *;
  end if;
  return;
end;
$$;

revoke all on function public.add_grocery(uuid, text, uuid) from public, anon;
grant execute on function public.add_grocery(uuid, text, uuid) to authenticated;

alter table public.households add column if not exists honey_do_label text not null default 'Honey-Do List' check (length(btrim(honey_do_label)) between 1 and 40);
-- households uses column-level grants (see 012_member_bot_posts.sql), so members/bots need this to read it:
grant select (honey_do_label) on public.households to authenticated;

-- =============================================================================
-- Migration: saved mind maps are private to their owner (and admins).
-- Run AFTER add_moderation.sql. Supabase → SQL Editor → New query → paste this
-- whole file → Run. Safe to run more than once. Replaces add_mind_maps.sql:
-- it creates the table when it's missing.
--
-- • mind_maps: a saved or edited mind map is readable only by the person who
--   saved it, and by admins. Saving still needs a material you can see.
-- • ai_outputs (the shared AI-generated results, including the generated mind
--   map) stay shared, but only for materials the reader can see: public and
--   active ones, your own, or any for admins. Hidden, removed and other
--   people's private materials return nothing. (Same rule as add_moderation.sql,
--   stated again here so this file guarantees it.)
-- =============================================================================

do $check$
begin
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Run supabase/migrations/add_moderation.sql first, then this file again.';
  end if;
end;
$check$;

-- One saved map per user per material (as in add_mind_maps.sql).
create table if not exists public.mind_maps (
  material_id  uuid not null references public.materials (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  data         jsonb not null check (pg_column_size(data) <= 1000000),
  updated_at   timestamptz not null default now(),
  primary key (material_id, user_id)
);

alter table public.mind_maps enable row level security;

-- Reading: your own map; admins can read any.
drop policy if exists "Mind maps follow their material" on public.mind_maps;
drop policy if exists "Own mind maps, or admins" on public.mind_maps;
create policy "Own mind maps, or admins"
  on public.mind_maps for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Saving: your own map, for a material you can see (the materials policies apply
-- inside EXISTS, so hidden, removed and other people's private materials don't count).
drop policy if exists "Users save their own mind maps" on public.mind_maps;
create policy "Users save their own mind maps"
  on public.mind_maps for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.materials m where m.id = material_id)
  );

drop policy if exists "Users update their own mind maps" on public.mind_maps;
create policy "Users update their own mind maps"
  on public.mind_maps for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.materials m where m.id = material_id)
  );

drop policy if exists "Users delete their own mind maps" on public.mind_maps;
create policy "Users delete their own mind maps"
  on public.mind_maps for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.mind_maps from anon, authenticated;
grant select, insert, update, delete on table public.mind_maps to authenticated;

-- The shared AI results follow their material: public and active, your own, or admins.
drop policy if exists "AI outputs follow their material" on public.ai_outputs;
create policy "AI outputs follow their material"
  on public.ai_outputs for select
  to authenticated
  using (
    exists (
      select 1 from public.materials m
      where m.id = material_id
        and ((m.visibility = 'public' and m.moderation_status = 'active')
             or m.uploader_id = (select auth.uid())
             or (select public.is_admin()))
    )
  );

notify pgrst, 'reload schema';

-- -----------------------------------------------------------------------------
-- To undo (back to the add_mind_maps.sql rule, where anyone who can see a public
-- material could read every saved map of it), run:
--
--   drop policy if exists "Own mind maps, or admins" on public.mind_maps;
--   create policy "Mind maps follow their material" on public.mind_maps for select
--     to authenticated using (exists (select 1 from public.materials m where m.id = material_id
--       and (m.visibility = 'public' or m.uploader_id = (select auth.uid()))));
--   notify pgrst, 'reload schema';
-- -----------------------------------------------------------------------------

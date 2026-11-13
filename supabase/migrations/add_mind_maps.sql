-- =============================================================================
-- Migration: saved (edited) mind maps. One per user per material.
-- Run AFTER add_visibility.sql. Supabase → SQL Editor. Safe to run more than once.
-- =============================================================================

create table if not exists public.mind_maps (
  material_id  uuid not null references public.materials (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  data         jsonb not null check (pg_column_size(data) <= 1000000),
  updated_at   timestamptz not null default now(),
  primary key (material_id, user_id)
);

alter table public.mind_maps enable row level security;

-- Reading follows the material: a saved map can be read if its material is
-- public or yours (the same rule as the material itself).
drop policy if exists "Mind maps follow their material" on public.mind_maps;
create policy "Mind maps follow their material"
  on public.mind_maps for select
  to authenticated
  using (
    exists (
      select 1 from public.materials m
      where m.id = material_id
        and (m.visibility = 'public' or m.uploader_id = (select auth.uid()))
    )
  );

-- Writing: only your own map, and only for a material you can see.
drop policy if exists "Users save their own mind maps" on public.mind_maps;
create policy "Users save their own mind maps"
  on public.mind_maps for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.materials m
      where m.id = material_id
        and (m.visibility = 'public' or m.uploader_id = (select auth.uid()))
    )
  );

drop policy if exists "Users update their own mind maps" on public.mind_maps;
create policy "Users update their own mind maps"
  on public.mind_maps for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users delete their own mind maps" on public.mind_maps;
create policy "Users delete their own mind maps"
  on public.mind_maps for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.mind_maps from anon, authenticated;
grant select, insert, update, delete on table public.mind_maps to authenticated;

notify pgrst, 'reload schema';

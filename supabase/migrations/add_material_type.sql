-- =============================================================================
-- Migration: add materials.material_type
-- Run in Supabase → SQL Editor → New query. Safe to run more than once.
-- Existing rows get 'Other' from the default, so they stay valid.
-- =============================================================================

alter table public.materials
  add column if not exists material_type text not null default 'Other';

alter table public.materials
  drop constraint if exists materials_material_type_check;

alter table public.materials
  add constraint materials_material_type_check
  check (material_type in ('Lecture', 'Questions', 'Projects', 'Code', 'Other'));

create index if not exists materials_material_type_idx on public.materials (material_type);

-- Make PostgREST see the new column immediately.
notify pgrst, 'reload schema';

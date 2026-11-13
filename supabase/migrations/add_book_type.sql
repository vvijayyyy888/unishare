-- =============================================================================
-- Migration: allow 'Book' as a material type
-- Run in Supabase → SQL Editor → New query. Safe to run more than once.
-- Existing rows are not changed: every current value is still allowed.
-- Requires add_material_type.sql to have been run first.
-- =============================================================================

-- The constraint created by add_material_type.sql.
alter table public.materials
  drop constraint if exists materials_material_type_check;

-- Safety net: drop any other CHECK constraint on material_type, in case one was
-- created under a different name (e.g. by hand in the dashboard).
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.materials'::regclass
      and con.contype = 'c'
      and att.attname = 'material_type'
  loop
    execute format('alter table public.materials drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.materials
  add constraint materials_material_type_check
  check (material_type in ('Lecture', 'Questions', 'Projects', 'Code', 'Book', 'Other'));

notify pgrst, 'reload schema';

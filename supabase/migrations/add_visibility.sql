-- =============================================================================
-- Migration: Public / Private materials.
-- Run AFTER add_ai.sql, fix_ai_limits.sql and add_material_files.sql.
-- Supabase → SQL Editor → New query. Safe to run more than once.
--
-- A private material, its files, its stored originals and its cached AI
-- results can only be read by its uploader. Everything is enforced here, by
-- Row Level Security, so every query the app makes is covered, including
-- full-text search (materials.search is a column of the same table) and the
-- AI routes (they read materials and ai_outputs with the user's own session).
-- =============================================================================

do $check$
begin
  if to_regclass('public.material_files') is null then
    raise exception 'Run supabase/migrations/add_material_files.sql first, then this file again.';
  end if;
  if to_regclass('public.ai_outputs') is null then
    raise exception 'Run supabase/migrations/add_ai.sql first, then this file again.';
  end if;
end;
$check$;


-- -----------------------------------------------------------------------------
-- 1. The column. Existing materials stay public.
-- -----------------------------------------------------------------------------
alter table public.materials add column if not exists visibility text not null default 'public';

do $constraint$
begin
  if not exists (select 1 from pg_constraint where conname = 'materials_visibility_check') then
    alter table public.materials
      add constraint materials_visibility_check check (visibility in ('public', 'private'));
  end if;
end;
$constraint$;

create index if not exists materials_visibility_created_idx on public.materials (visibility, created_at desc);
-- Used by the Storage read policy below.
create index if not exists materials_file_path_idx on public.materials (file_path);


-- -----------------------------------------------------------------------------
-- 2. Reading: public materials, or your own. Writing stays owner-only (the
--    existing insert/update/delete policies), and the owner may change visibility.
-- -----------------------------------------------------------------------------
drop policy if exists "Materials are viewable by everyone" on public.materials;
drop policy if exists "Public materials and your own are viewable" on public.materials;
create policy "Public materials and your own are viewable"
  on public.materials for select
  to anon, authenticated
  using (visibility = 'public' or uploader_id = (select auth.uid()));

-- Files and cached AI results follow their material. The EXISTS reads
-- materials with the caller's own rights, so it applies the rule above.
drop policy if exists "Material files are viewable by everyone" on public.material_files;
drop policy if exists "Material files follow their material" on public.material_files;
create policy "Material files follow their material"
  on public.material_files for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.materials m
      where m.id = material_id
        and (m.visibility = 'public' or m.uploader_id = (select auth.uid()))
    )
  );

drop policy if exists "Signed-in users can read AI outputs" on public.ai_outputs;
drop policy if exists "AI outputs follow their material" on public.ai_outputs;
create policy "AI outputs follow their material"
  on public.ai_outputs for select
  to authenticated
  using (
    exists (
      select 1 from public.materials m
      where m.id = material_id
        and (m.visibility = 'public' or m.uploader_id = (select auth.uid()))
    )
  );


-- -----------------------------------------------------------------------------
-- 3. Storage: no more public URLs. The bucket becomes private, and a stored
--    file can be read (or given a signed URL) only if it belongs to a public
--    material or sits in the caller's own folder. Owners can always read their
--    own files, including while an upload is still being published.
-- -----------------------------------------------------------------------------
update storage.buckets set public = false where id = 'documents';

drop policy if exists "Anyone can read documents" on storage.objects;
drop policy if exists "Read files of public materials, or your own" on storage.objects;
create policy "Read files of public materials, or your own"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'documents'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.materials m
        where m.file_path = storage.objects.name and m.visibility = 'public'
      )
      or exists (
        select 1 from public.material_files f
        join public.materials m on m.id = f.material_id
        where f.file_path = storage.objects.name and m.visibility = 'public'
      )
    )
  );

notify pgrst, 'reload schema';

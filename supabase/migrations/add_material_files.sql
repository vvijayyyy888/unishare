-- =============================================================================
-- Migration: several files per material (ZIP uploads), more file types, 25 MB.
-- Run AFTER schema.sql (and add_office_uploads.sql if you ran it).
-- Supabase → SQL Editor → New query. Safe to run more than once.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. One row per file of a material. A single upload has one row; a ZIP has one
--    row per file chosen from it. materials.extracted_text keeps the combined
--    text that the AI tools read.
-- -----------------------------------------------------------------------------
create table if not exists public.material_files (
  id              uuid primary key default gen_random_uuid(),
  material_id     uuid not null references public.materials (id) on delete cascade,
  file_name       text not null check (char_length(file_name) between 1 and 255),
  file_type       text not null check (file_type in ('pdf', 'docx', 'pptx', 'txt', 'md', 'csv', 'rtf', 'png', 'jpg')),
  file_path       text not null unique,
  size_bytes      bigint not null default 0 check (size_bytes >= 0),
  extracted_text  text not null default '' check (char_length(extracted_text) <= 500000),
  sort_order      int not null default 0,
  created_at      timestamptz not null default now()
);

create index if not exists material_files_material_idx
  on public.material_files (material_id, sort_order);

alter table public.material_files enable row level security;

-- Anyone can read (materials are public).
drop policy if exists "Material files are viewable by everyone" on public.material_files;
create policy "Material files are viewable by everyone"
  on public.material_files for select
  to anon, authenticated
  using (true);

-- Only the material's uploader can add, change or remove its files, and only
-- files stored in their own Storage folder.
drop policy if exists "Uploaders can add files to their materials" on public.material_files;
create policy "Uploaders can add files to their materials"
  on public.material_files for insert
  to authenticated
  with check (
    exists (select 1 from public.materials m where m.id = material_id and m.uploader_id = (select auth.uid()))
    and split_part(file_path, '/', 1) = (select auth.uid())::text
  );

drop policy if exists "Uploaders can update files of their materials" on public.material_files;
create policy "Uploaders can update files of their materials"
  on public.material_files for update
  to authenticated
  using (exists (select 1 from public.materials m where m.id = material_id and m.uploader_id = (select auth.uid())))
  with check (
    exists (select 1 from public.materials m where m.id = material_id and m.uploader_id = (select auth.uid()))
    and split_part(file_path, '/', 1) = (select auth.uid())::text
  );

drop policy if exists "Uploaders can delete files of their materials" on public.material_files;
create policy "Uploaders can delete files of their materials"
  on public.material_files for delete
  to authenticated
  using (exists (select 1 from public.materials m where m.id = material_id and m.uploader_id = (select auth.uid())));

revoke all on table public.material_files from anon, authenticated;
grant select on table public.material_files to anon, authenticated;
grant insert, update, delete on table public.material_files to authenticated;


-- -----------------------------------------------------------------------------
-- 2. Storage: 25 MB per file and the new types. Originals stay under
--    documents/<user id>/..., which the existing folder policies already enforce.
-- -----------------------------------------------------------------------------
update storage.buckets
set file_size_limit = 26214400,
    allowed_mime_types = array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/markdown',
      'text/csv',
      'application/rtf',
      'image/png',
      'image/jpeg',
      'application/zip'
    ]
where id = 'documents';

notify pgrst, 'reload schema';

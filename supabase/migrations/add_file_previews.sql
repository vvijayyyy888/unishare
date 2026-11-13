-- =============================================================================
-- Migration: PDF previews of PowerPoint and Word files.
-- Run AFTER add_material_files.sql, add_visibility.sql, add_conversion_quota.sql
-- and add_upload_limits.sql. Supabase → SQL Editor → New query.
-- Safe to run more than once.
--
-- The server converts each uploaded .pptx / .docx to PDF (CloudConvert) and
-- stores it next to the original as "<original name>.preview.pdf". The preview
-- follows its material exactly like the original: readable only through signed
-- URLs, and only by people who can read the material.
-- =============================================================================

do $check$
begin
  if to_regclass('public.material_files') is null then
    raise exception 'Run supabase/migrations/add_material_files.sql first, then this file again.';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'materials' and column_name = 'visibility') then
    raise exception 'Run supabase/migrations/add_visibility.sql first, then this file again.';
  end if;
  if to_regclass('public.conversions') is null then
    raise exception 'Run supabase/migrations/add_conversion_quota.sql first, then this file again.';
  end if;
  if to_regclass('public.app_settings') is null then
    raise exception 'Run supabase/migrations/fix_ai_limits.sql and add_upload_limits.sql first, then this file again.';
  end if;
end;
$check$;


-- -----------------------------------------------------------------------------
-- 1. Preview columns on each file. Null status = no preview (not an Office file,
--    or uploaded before previews existed).
-- -----------------------------------------------------------------------------
alter table public.material_files add column if not exists preview_pdf_path   text;
alter table public.material_files add column if not exists preview_status     text;
alter table public.material_files add column if not exists preview_error      text;
alter table public.material_files add column if not exists preview_updated_at timestamptz;

do $constraint$
begin
  if not exists (select 1 from pg_constraint where conname = 'material_files_preview_status_check') then
    alter table public.material_files
      add constraint material_files_preview_status_check
      check (preview_status is null or preview_status in ('pending', 'ready', 'failed'));
  end if;
end;
$constraint$;

create index if not exists material_files_preview_path_idx on public.material_files (preview_pdf_path);

-- Only the server (service role) sets the preview columns. Uploaders keep the
-- column rights the app uses; they can no longer point a file row at an
-- arbitrary Storage path.
revoke insert, update on table public.material_files from authenticated;
grant insert (material_id, file_name, file_type, file_path, size_bytes, extracted_text, sort_order)
  on table public.material_files to authenticated;
grant update (file_name, extracted_text, sort_order)
  on table public.material_files to authenticated;


-- -----------------------------------------------------------------------------
-- 2. Storage reads: a preview is readable when its file's material is public
--    (or it's in your own folder, as before). The preview must sit in the
--    uploader's own folder, so it can never expose someone else's object.
-- -----------------------------------------------------------------------------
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
      or exists (
        select 1 from public.material_files f
        join public.materials m on m.id = f.material_id
        where f.preview_pdf_path = storage.objects.name
          and m.visibility = 'public'
          and split_part(f.preview_pdf_path, '/', 1) = m.uploader_id::text
      )
    )
  );


-- -----------------------------------------------------------------------------
-- 3. Previews don't count as uploads: they're written by the server, and users
--    may not upload "*.preview.pdf" themselves (so the exclusion can't be abused).
-- -----------------------------------------------------------------------------
create or replace function public.uploads_left_today()
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_limit int;
  v_used  int;
begin
  if v_uid is null then
    return 0;
  end if;
  select s.value into v_limit from public.app_settings s where s.key = 'uploads_daily_limit';
  v_limit := greatest(coalesce(v_limit, 100), 0);

  select count(*) into v_used
  from storage.objects o
  where o.bucket_id = 'documents'
    and o.name like v_uid::text || '/%'
    and o.name not like '%.preview.pdf'
    and o.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  return greatest(v_limit - v_used, 0);
end;
$$;

revoke all on function public.uploads_left_today() from public, anon, authenticated;
grant execute on function public.uploads_left_today() to authenticated;

drop policy if exists "Users can upload into their own folder" on storage.objects;
create policy "Users can upload into their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name not like '%.preview.pdf'
    and public.uploads_left_today() > 0
  );


-- -----------------------------------------------------------------------------
-- 4. A separate daily limit for previews, so uploading a ZIP of lectures
--    doesn't use up the /convert page's 10 conversions (and vice versa).
--    Change it with:
--      update public.app_settings set value = 50 where key = 'preview_daily_limit';
-- -----------------------------------------------------------------------------
alter table public.conversions add column if not exists kind text not null default 'convert';

do $constraint$
begin
  if not exists (select 1 from pg_constraint where conname = 'conversions_kind_check') then
    alter table public.conversions
      add constraint conversions_kind_check check (kind in ('convert', 'preview'));
  end if;
end;
$constraint$;

insert into public.app_settings (key, value)
values ('preview_daily_limit', 30)
on conflict (key) do nothing;

-- The /convert page's limit now counts only its own conversions.
create or replace function public.claim_conversion(daily_limit int default 10)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  used int;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  daily_limit := least(greatest(daily_limit, 0), 10);

  perform pg_advisory_xact_lock(hashtext('conversions:' || uid::text));

  select count(*) into used
  from public.conversions
  where user_id = uid
    and kind = 'convert'
    and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  if used >= daily_limit then
    return null;
  end if;

  insert into public.conversions (user_id, kind) values (uid, 'convert') returning id into new_id;
  return new_id;
end;
$$;

-- Reserve one preview conversion for the calling user. Returns the reservation
-- id, or null when today's preview limit (app_settings) is used up.
create or replace function public.claim_preview_conversion()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_limit int;
  used int;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  select s.value into v_limit from public.app_settings s where s.key = 'preview_daily_limit';
  v_limit := greatest(coalesce(v_limit, 30), 0);

  perform pg_advisory_xact_lock(hashtext('conversions:' || uid::text));

  select count(*) into used
  from public.conversions
  where user_id = uid
    and kind = 'preview'
    and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  if used >= v_limit then
    return null;
  end if;

  insert into public.conversions (user_id, kind) values (uid, 'preview') returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.claim_conversion(int) from public, anon;
revoke all on function public.claim_preview_conversion() from public, anon;
grant execute on function public.claim_conversion(int) to authenticated;
grant execute on function public.claim_preview_conversion() to authenticated;

notify pgrst, 'reload schema';

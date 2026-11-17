-- =============================================================================
-- Migration: reporting, moderation and takedowns.
-- Run AFTER every earlier migration (in particular add_visibility.sql,
-- add_file_previews.sql and add_upload_limits.sql).
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run more than once.
--
-- Everything that decides who can see what is enforced here, by Row Level
-- Security, so every query the app makes is covered: Browse, Books, search,
-- direct links, files, previews, signed URLs, the AI routes and cached AI
-- results. Admin-only changes go through server routes that check is_admin.
-- =============================================================================

do $check$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'materials' and column_name = 'visibility') then
    raise exception 'Run supabase/migrations/add_visibility.sql first, then this file again.';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'material_files' and column_name = 'preview_pdf_path') then
    raise exception 'Run supabase/migrations/add_file_previews.sql first, then this file again.';
  end if;
  if to_regprocedure('public.uploads_left_today()') is null then
    raise exception 'Run supabase/migrations/add_upload_limits.sql first, then this file again.';
  end if;
end;
$check$;


-- -----------------------------------------------------------------------------
-- 1. Profiles: admin flag, strikes and upload blocks. Only the SQL Editor or
--    the service role can change them; other users can't even read them.
-- -----------------------------------------------------------------------------
alter table public.profiles add column if not exists is_admin        boolean not null default false;
alter table public.profiles add column if not exists upload_strikes  int     not null default 0;
alter table public.profiles add column if not exists uploads_blocked boolean not null default false;
-- Set automatically at 3 strikes: shown to admins as "needs review".
alter table public.profiles add column if not exists needs_review    boolean not null default false;
-- Marked by an admin: this person's reports no longer count towards auto-hiding.
alter table public.profiles add column if not exists reports_ignored boolean not null default false;

-- Clients may read only the public profile fields, and edit only their own name, role and university.
revoke select, insert, update on table public.profiles from anon, authenticated;
grant select (id, full_name, role, university, created_at) on table public.profiles to anon, authenticated;
grant update (full_name, role, university) on table public.profiles to authenticated;

-- Is the signed-in user an admin? (Reads their own row with definer rights; never a parameter.)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = (select auth.uid())), false);
$$;

-- May the signed-in user upload? (False when an admin blocked their uploads.)
create or replace function public.can_upload()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select not p.uploads_blocked from public.profiles p where p.id = (select auth.uid())), false);
$$;

-- The signed-in user's own account flags, for the app (upload form, admin link).
create or replace function public.my_account_status()
returns table (is_admin boolean, uploads_blocked boolean, upload_strikes int)
language sql
stable
security definer
set search_path = ''
as $$
  select p.is_admin, p.uploads_blocked, p.upload_strikes from public.profiles p where p.id = (select auth.uid());
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.can_upload() from public;
revoke all on function public.my_account_status() from public, anon;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.can_upload() to authenticated;
grant execute on function public.my_account_status() to authenticated;


-- -----------------------------------------------------------------------------
-- 2. Materials: moderation status and upload consent.
-- -----------------------------------------------------------------------------
alter table public.materials add column if not exists moderation_status text not null default 'active';
alter table public.materials add column if not exists moderation_reason text;
alter table public.materials add column if not exists moderated_at      timestamptz;
alter table public.materials add column if not exists consent_at        timestamptz;

do $constraint$
begin
  if not exists (select 1 from pg_constraint where conname = 'materials_moderation_status_check') then
    alter table public.materials
      add constraint materials_moderation_status_check check (moderation_status in ('active', 'hidden', 'removed'));
  end if;
end;
$constraint$;

create index if not exists materials_moderation_created_idx on public.materials (moderation_status, created_at desc);

-- New materials always start active, and the consent time is the server's, not the browser's.
create or replace function public.materials_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.moderation_status := 'active';
  new.moderation_reason := null;
  new.moderated_at := null;
  if new.consent_at is not null then
    new.consent_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists materials_before_insert on public.materials;
create trigger materials_before_insert
  before insert on public.materials
  for each row execute function public.materials_before_insert();

-- Uploaders can't touch the moderation columns: only the columns the app writes.
revoke insert, update on table public.materials from anon, authenticated;
grant insert (title, course, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at)
  on table public.materials to authenticated;
grant update (title, course, sector, material_type, description, visibility, extracted_text)
  on table public.materials to authenticated;

-- Reading: public AND active for everyone; owners always see their own (with a notice
-- when hidden or removed); admins see everything.
drop policy if exists "Materials are viewable by everyone" on public.materials;
drop policy if exists "Public materials and your own are viewable" on public.materials;
drop policy if exists "Active public materials, your own, or admins" on public.materials;
create policy "Active public materials, your own, or admins"
  on public.materials for select
  to anon, authenticated
  using (
    (visibility = 'public' and moderation_status = 'active')
    or uploader_id = (select auth.uid())
    or (select public.is_admin())
  );

-- Uploading: own folder, the rules accepted (consent_at), and uploads not blocked.
drop policy if exists "Logged-in users can upload their own materials" on public.materials;
create policy "Logged-in users can upload their own materials"
  on public.materials for insert
  to authenticated
  with check (
    uploader_id = (select auth.uid())
    and (storage.foldername(file_path))[1] = (select auth.uid())::text
    and consent_at is not null
    and (select public.can_upload())
  );


-- -----------------------------------------------------------------------------
-- 3. Files, cached AI results and Storage follow the same rule.
-- -----------------------------------------------------------------------------
drop policy if exists "Material files follow their material" on public.material_files;
create policy "Material files follow their material"
  on public.material_files for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.materials m
      where m.id = material_id
        and ((m.visibility = 'public' and m.moderation_status = 'active')
             or m.uploader_id = (select auth.uid())
             or (select public.is_admin()))
    )
  );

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

-- Reading a stored file (or signing a URL for it): your own folder, admins, or a
-- file / preview of a public, active material.
drop policy if exists "Read files of public materials, or your own" on storage.objects;
create policy "Read files of public materials, or your own"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'documents'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
      or exists (
        select 1 from public.materials m
        where m.file_path = storage.objects.name and m.visibility = 'public' and m.moderation_status = 'active'
      )
      or exists (
        select 1 from public.material_files f
        join public.materials m on m.id = f.material_id
        where f.file_path = storage.objects.name and m.visibility = 'public' and m.moderation_status = 'active'
      )
      or exists (
        select 1 from public.material_files f
        join public.materials m on m.id = f.material_id
        where f.preview_pdf_path = storage.objects.name
          and m.visibility = 'public'
          and m.moderation_status = 'active'
          and split_part(f.preview_pdf_path, '/', 1) = m.uploader_id::text
      )
    )
  );

-- Uploading files: as before (own folder, no "*.preview.pdf", daily limit), and not blocked.
drop policy if exists "Users can upload into their own folder" on storage.objects;
create policy "Users can upload into their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name not like '%.preview.pdf'
    and public.uploads_left_today() > 0
    and (select public.can_upload())
  );


-- -----------------------------------------------------------------------------
-- 4. Reports. Written only by the server route (service role), which applies
--    the rules: one open report per person per material, rate limits, login
--    for every reason except copyright.
-- -----------------------------------------------------------------------------
create table if not exists public.reports (
  id                  uuid primary key default gen_random_uuid(),
  material_id         uuid not null references public.materials (id) on delete cascade,
  reporter_id         uuid references auth.users (id) on delete set null,
  -- A salted hash of the reporter's IP (for rate limits and duplicate logged-out reports); never the IP itself.
  reporter_ip_hash    text,
  reason              text not null check (reason in ('copyright', 'wrong', 'inappropriate', 'spam', 'other')),
  details             text not null default '' check (char_length(details) <= 1000),
  rights_holder_name  text check (char_length(rights_holder_name) <= 200),
  contact_email       text check (char_length(contact_email) <= 254),
  original_work       text check (char_length(original_work) <= 1000),
  status              text not null default 'open' check (status in ('open', 'reviewing', 'actioned', 'dismissed')),
  created_at          timestamptz not null default now(),
  resolved_at         timestamptz,
  resolved_by         uuid references auth.users (id) on delete set null,
  resolution_note     text check (char_length(resolution_note) <= 2000)
);

-- The admin queue, and the lookups behind the rules.
create index if not exists reports_status_created_idx on public.reports (status, created_at desc);
create index if not exists reports_material_status_idx on public.reports (material_id, status);
create index if not exists reports_reporter_created_idx on public.reports (reporter_id, created_at desc);
create index if not exists reports_ip_created_idx on public.reports (reporter_ip_hash, created_at desc);
-- One open report per person per material (logged in: by account; logged out: by IP hash).
create unique index if not exists reports_one_open_per_user
  on public.reports (material_id, reporter_id)
  where reporter_id is not null and status in ('open', 'reviewing');
create unique index if not exists reports_one_open_per_ip
  on public.reports (material_id, reporter_ip_hash)
  where reporter_id is null and status in ('open', 'reviewing');

alter table public.reports enable row level security;

drop policy if exists "Reporters see their own reports, admins all" on public.reports;
create policy "Reporters see their own reports, admins all"
  on public.reports for select
  to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "Admins update reports" on public.reports;
create policy "Admins update reports"
  on public.reports for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- No insert policy: only the server route (service role) creates reports.
revoke all on table public.reports from anon, authenticated;
grant select on table public.reports to authenticated;
grant update (status, resolved_at, resolved_by, resolution_note) on table public.reports to authenticated;


-- -----------------------------------------------------------------------------
-- 5. Moderation actions: the audit log. Admins read it; only the server writes it.
-- -----------------------------------------------------------------------------
create table if not exists public.moderation_actions (
  id           uuid primary key default gen_random_uuid(),
  material_id  uuid references public.materials (id) on delete set null,
  report_id    uuid references public.reports (id) on delete set null,
  -- The uploader an account-level action (strike, block) was about.
  target_user  uuid references auth.users (id) on delete set null,
  -- Null for automatic actions (auto-hide).
  admin_id     uuid references auth.users (id) on delete set null,
  action       text not null check (action in (
                 'dismiss', 'hide', 'remove', 'restore', 'auto_hide', 'strike',
                 'block_uploads', 'unblock_uploads', 'mark_abusive', 'unmark_abusive',
                 'approve_appeal', 'reject_appeal')),
  note         text not null default '' check (char_length(note) <= 2000),
  created_at   timestamptz not null default now()
);

create index if not exists moderation_actions_material_idx on public.moderation_actions (material_id, created_at desc);
create index if not exists moderation_actions_created_idx on public.moderation_actions (created_at desc);

alter table public.moderation_actions enable row level security;

drop policy if exists "Admins read moderation actions" on public.moderation_actions;
create policy "Admins read moderation actions"
  on public.moderation_actions for select
  to authenticated
  using ((select public.is_admin()));

revoke all on table public.moderation_actions from anon, authenticated;
grant select on table public.moderation_actions to authenticated;


-- -----------------------------------------------------------------------------
-- 6. Appeals: an uploader asks for a hidden or removed material to be restored.
-- -----------------------------------------------------------------------------
create table if not exists public.appeals (
  id               uuid primary key default gen_random_uuid(),
  material_id      uuid not null references public.materials (id) on delete cascade,
  uploader_id      uuid not null references auth.users (id) on delete cascade,
  message          text not null check (char_length(message) between 1 and 1000),
  status           text not null default 'open' check (status in ('open', 'approved', 'rejected')),
  created_at       timestamptz not null default now(),
  resolved_at      timestamptz,
  resolved_by      uuid references auth.users (id) on delete set null,
  resolution_note  text check (char_length(resolution_note) <= 2000)
);

create index if not exists appeals_status_created_idx on public.appeals (status, created_at desc);
-- One open appeal per material.
create unique index if not exists appeals_one_open_per_material on public.appeals (material_id) where status = 'open';

alter table public.appeals enable row level security;

drop policy if exists "Uploaders see their appeals, admins all" on public.appeals;
create policy "Uploaders see their appeals, admins all"
  on public.appeals for select
  to authenticated
  using (uploader_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "Uploaders appeal their hidden or removed materials" on public.appeals;
create policy "Uploaders appeal their hidden or removed materials"
  on public.appeals for insert
  to authenticated
  with check (
    uploader_id = (select auth.uid())
    and exists (
      select 1 from public.materials m
      where m.id = material_id
        and m.uploader_id = (select auth.uid())
        and m.moderation_status in ('hidden', 'removed')
    )
  );

drop policy if exists "Admins update appeals" on public.appeals;
create policy "Admins update appeals"
  on public.appeals for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on table public.appeals from anon, authenticated;
grant select on table public.appeals to authenticated;
grant insert (material_id, uploader_id, message) on table public.appeals to authenticated;
grant update (status, resolved_at, resolved_by, resolution_note) on table public.appeals to authenticated;

notify pgrst, 'reload schema';

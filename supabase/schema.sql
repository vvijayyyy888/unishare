-- =============================================================================
-- UniShare database schema
-- Paste this whole file into Supabase → SQL Editor → New query, then Run.
-- It is safe to run more than once.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. PROFILES (one row per auth user)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  role        text not null default 'student' check (role in ('student', 'professor')),
  university  text check (char_length(university) <= 160),
  created_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No insert/delete policies: rows are created by the trigger below and removed
-- when the auth user is deleted (on delete cascade).


-- Create a profile automatically whenever someone signs up.
-- Email sign-up passes full_name / role / university as user metadata;
-- Google sign-in provides full_name or name, and defaults to the student role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, full_name, role, university)
  values (
    new.id,
    left(coalesce(
      nullif(trim(meta ->> 'full_name'), ''),
      nullif(trim(meta ->> 'name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 120),
    case when meta ->> 'role' = 'professor' then 'professor' else 'student' end,
    left(nullif(trim(meta ->> 'university'), ''), 160)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- -----------------------------------------------------------------------------
-- 2. MATERIALS (uploaded study documents)
-- -----------------------------------------------------------------------------
create table if not exists public.materials (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (char_length(title) between 1 and 200),
  course          text check (char_length(course) <= 120),
  sector          text not null check (sector in (
                    'Computer Science', 'Medicine', 'Law', 'Business',
                    'Engineering', 'Natural Sciences', 'Humanities')),
  description     text not null default '' check (char_length(description) <= 2000),
  extracted_text  text not null default '',
  file_path       text not null,           -- path inside the "documents" bucket: <user id>/<file>
  file_name       text not null,           -- original file name, for display and download
  file_size       bigint not null default 0 check (file_size >= 0),
  uploader_id     uuid not null references public.profiles (id) on delete cascade,
  created_at      timestamptz not null default now(),

  -- Full-text search over title, course and description (sector included so
  -- searching "medicine" also finds the sector). Weighted so title hits rank first.
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(course, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(sector, '')), 'D')
  ) stored
);

create index if not exists materials_sector_idx      on public.materials (sector);
create index if not exists materials_created_at_idx  on public.materials (created_at desc);
create index if not exists materials_uploader_id_idx on public.materials (uploader_id);
create index if not exists materials_search_idx      on public.materials using gin (search);

alter table public.materials enable row level security;

drop policy if exists "Materials are viewable by everyone" on public.materials;
create policy "Materials are viewable by everyone"
  on public.materials for select
  to anon, authenticated
  using (true);

drop policy if exists "Logged-in users can upload their own materials" on public.materials;
create policy "Logged-in users can upload their own materials"
  on public.materials for insert
  to authenticated
  with check (
    uploader_id = (select auth.uid())
    -- the file must live in the uploader's own storage folder
    and (storage.foldername(file_path))[1] = (select auth.uid())::text
  );

drop policy if exists "Uploaders can update their own materials" on public.materials;
create policy "Uploaders can update their own materials"
  on public.materials for update
  to authenticated
  using (uploader_id = (select auth.uid()))
  with check (
    uploader_id = (select auth.uid())
    and (storage.foldername(file_path))[1] = (select auth.uid())::text
  );

drop policy if exists "Uploaders can delete their own materials" on public.materials;
create policy "Uploaders can delete their own materials"
  on public.materials for delete
  to authenticated
  using (uploader_id = (select auth.uid()));


-- -----------------------------------------------------------------------------
-- 3. STORAGE: "documents" bucket (public read, 20 MB, PDF / TXT / MD only)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', true, 20971520,
  array['application/pdf', 'text/plain', 'text/markdown']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can read documents" on storage.objects;
create policy "Anyone can read documents"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'documents');

drop policy if exists "Users can upload into their own folder" on storage.objects;
create policy "Users can upload into their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can update files in their own folder" on storage.objects;
create policy "Users can update files in their own folder"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can delete files in their own folder" on storage.objects;
create policy "Users can delete files in their own folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );


-- -----------------------------------------------------------------------------
-- 4. MATERIAL TYPE (migrations/add_material_type.sql + add_book_type.sql)
-- -----------------------------------------------------------------------------
alter table public.materials
  add column if not exists material_type text not null default 'Other';

alter table public.materials
  drop constraint if exists materials_material_type_check;

alter table public.materials
  add constraint materials_material_type_check
  check (material_type in ('Lecture', 'Questions', 'Projects', 'Code', 'Book', 'Other'));

create index if not exists materials_material_type_idx on public.materials (material_type);



-- -----------------------------------------------------------------------------
-- 5. CONVERSION QUOTA (same as migrations/add_conversion_quota.sql)
-- -----------------------------------------------------------------------------
-- One row per server conversion. Users can read their own rows (to show how
-- many are left) but cannot insert, update or delete them directly: rows are
-- only written by the functions below, so the limit can't be bypassed.
create table if not exists public.conversions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create index if not exists conversions_user_created_idx
  on public.conversions (user_id, created_at desc);

alter table public.conversions enable row level security;

drop policy if exists "Users can see their own conversions" on public.conversions;
create policy "Users can see their own conversions"
  on public.conversions for select
  to authenticated
  using (user_id = (select auth.uid()));


-- Reserve one conversion for the calling user. Returns the reservation id,
-- or null when the user has used all conversions for the current UTC day.
-- A per-user advisory lock makes concurrent requests count correctly.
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
  -- Callers can lower the limit, never raise it above 10.
  daily_limit := least(greatest(daily_limit, 0), 10);

  perform pg_advisory_xact_lock(hashtext('conversions:' || uid::text));

  select count(*) into used
  from public.conversions
  where user_id = uid
    and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  if used >= daily_limit then
    return null;
  end if;

  insert into public.conversions (user_id) values (uid) returning id into new_id;
  return new_id;
end;
$$;

-- Give a reservation back when the conversion failed, so errors don't use up
-- the user's quota. Only works on the caller's own, recent reservations.
create or replace function public.refund_conversion(conversion_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.conversions
  where id = conversion_id
    and user_id = auth.uid()
    and created_at > now() - interval '15 minutes';
$$;

revoke all on function public.claim_conversion(int) from public, anon;
revoke all on function public.refund_conversion(uuid) from public, anon;
grant execute on function public.claim_conversion(int) to authenticated;
grant execute on function public.refund_conversion(uuid) to authenticated;

notify pgrst, 'reload schema';

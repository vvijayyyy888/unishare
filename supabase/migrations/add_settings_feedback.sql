-- =============================================================================
-- Migration: Settings (appearance saved to the account), feedback, and account
-- deletion.
-- Run AFTER add_plan_interest.sql (it needs add_moderation.sql, add_library.sql,
-- add_courses.sql and harden_mind_maps.sql). Supabase → SQL Editor → New query →
-- paste this whole file → Run. Safe to run more than once.
--
-- • user_settings: one row per user with their appearance choices: theme, text
--   size and font, nothing else (checked here too). Users read, add and change
--   only their own row; nobody deletes it through the API; deleting the account
--   deletes it.
-- • feedback: messages sent from Settings → Feedback. Users add their own (at
--   most 5 in 24 hours, counted here in the database) and can't read any, not
--   even their own; admins read them all.
-- • account_deletion_attempts and note_account_deletion_attempt(): attempts to
--   delete an account, so the server can limit them. Service role only.
-- • delete_account_data(): removes one user's data in a single transaction, for
--   the server's account deletion (Settings → Account). Service role only.
--   Moderation records are kept but detached from the person (see the function).
--
-- Undo: the commented block at the end of this file.
-- =============================================================================

do $check$
begin
  if to_regprocedure('public.is_admin()') is null
     or to_regclass('public.library_items') is null
     or to_regclass('public.profile_courses') is null
     or to_regclass('public.mind_maps') is null then
    raise exception 'Run the earlier migrations first (add_moderation.sql, add_library.sql, add_courses.sql, harden_mind_maps.sql), then this file again.';
  end if;
end;
$check$;


-- ---- 1. user_settings: the appearance choices, per user ----------------------

create table if not exists public.user_settings (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  settings    jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  constraint user_settings_size check (octet_length(settings::text) <= 4000),
  -- Only these keys, each a string with one of the allowed values (the server checks the same).
  constraint user_settings_known check (
    jsonb_typeof(settings) = 'object'
    and (settings - 'theme' - 'textSize' - 'font') = '{}'::jsonb
    and (not (settings ? 'theme')
         or (jsonb_typeof(settings -> 'theme') = 'string'
             and settings ->> 'theme' in ('light', 'dark', 'system')))
    and (not (settings ? 'textSize')
         or (jsonb_typeof(settings -> 'textSize') = 'string'
             and settings ->> 'textSize' in ('xs', 's', 'm', 'l', 'xl')))
    and (not (settings ? 'font')
         or (jsonb_typeof(settings -> 'font') = 'string'
             and settings ->> 'font' in ('default', 'system', 'inter', 'dm-sans', 'jakarta', 'atkinson', 'lora', 'mono')))
  )
);

create or replace function public.touch_user_settings()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists user_settings_touch on public.user_settings;
create trigger user_settings_touch
  before update on public.user_settings
  for each row execute function public.touch_user_settings();

alter table public.user_settings enable row level security;

-- Signed-in users: read, add and change their own row. No delete for clients.
revoke all on table public.user_settings from public, anon, authenticated;
grant select, insert, update on table public.user_settings to authenticated;
grant all on table public.user_settings to service_role;

drop policy if exists "Own settings: read" on public.user_settings;
create policy "Own settings: read"
  on public.user_settings for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Own settings: add" on public.user_settings;
create policy "Own settings: add"
  on public.user_settings for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Own settings: change" on public.user_settings;
create policy "Own settings: change"
  on public.user_settings for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));


-- ---- 2. feedback --------------------------------------------------------------

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category    text not null check (category in ('bug', 'idea', 'content', 'other')),
  message     text not null check (char_length(btrim(message)) between 10 and 2000),
  -- The sender agreed to be answered at their account's email address.
  contact_ok  boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists feedback_user_created_idx on public.feedback (user_id, created_at desc);
create index if not exists feedback_created_idx on public.feedback (created_at desc);

-- At most 5 messages per user in 24 hours. The count runs with the table owner's
-- rights (users can't read their own rows), under a per-user lock so two messages
-- sent at once can't both slip through. created_at is always the server's clock.
create or replace function public.limit_feedback()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext('feedback:' || new.user_id::text));
  if (select count(*) from public.feedback f
      where f.user_id = new.user_id and f.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'feedback_rate_limit'
      using errcode = 'P0001', hint = 'At most 5 messages in 24 hours.';
  end if;
  new.created_at := now();
  return new;
end;
$$;

revoke all on function public.limit_feedback() from public, anon, authenticated;

drop trigger if exists feedback_limit on public.feedback;
create trigger feedback_limit
  before insert on public.feedback
  for each row execute function public.limit_feedback();

alter table public.feedback enable row level security;

-- Users may only add rows (and only these columns: never id or created_at).
revoke all on table public.feedback from public, anon, authenticated;
grant insert (user_id, category, message, contact_ok) on table public.feedback to authenticated;
grant select on table public.feedback to authenticated; -- admins only, by the policy below
grant all on table public.feedback to service_role;

drop policy if exists "Own feedback: add" on public.feedback;
create policy "Own feedback: add"
  on public.feedback for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Admins read feedback" on public.feedback;
create policy "Admins read feedback"
  on public.feedback for select
  to authenticated
  using ((select public.is_admin()));


-- ---- 3. Account deletion: attempts (to limit them) ---------------------------

create table if not exists public.account_deletion_attempts (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create index if not exists account_deletion_attempts_user_idx
  on public.account_deletion_attempts (user_id, created_at desc);

alter table public.account_deletion_attempts enable row level security;
-- No policies: only the service role (the server) reads and writes it.
revoke all on table public.account_deletion_attempts from public, anon, authenticated;
grant all on table public.account_deletion_attempts to service_role;

-- Records one attempt and returns how many this user made in the last hour.
create or replace function public.note_account_deletion_attempt(p_user uuid)
returns int
language plpgsql
set search_path = public, pg_temp
as $$
declare
  n int;
begin
  if p_user is null then
    raise exception 'A user is required.';
  end if;
  delete from public.account_deletion_attempts where created_at < now() - interval '1 day';
  insert into public.account_deletion_attempts (user_id) values (p_user);
  select count(*) into n from public.account_deletion_attempts
  where user_id = p_user and created_at > now() - interval '1 hour';
  return n;
end;
$$;

revoke all on function public.note_account_deletion_attempt(uuid) from public, anon, authenticated;
grant execute on function public.note_account_deletion_attempt(uuid) to service_role;


-- ---- 4. Account deletion: the data, in one transaction ------------------------
-- The server checks who is asking (from the session) and that they just signed in
-- again, then calls this with the service role, removes the files in Storage (by
-- the user's folder; Storage can't be cleared from SQL), and finally deletes the
-- auth user, which also removes anything left that references it.
--
-- Kept, but detached from the person:
-- • reports they filed: reporter_id, reporter_ip_hash and contact_email are cleared;
--   the reason, details and the moderation outcome stay.
-- • the moderation log (moderation_actions): target_user is cleared.
-- Removed with their materials (the foreign keys cascade): the reports and appeals
-- about those materials, their files, their AI results, and other people's Library
-- items that point to them.
create or replace function public.delete_account_data(p_user uuid)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  counts jsonb := '{}'::jsonb;
  n int;
begin
  if p_user is null then
    raise exception 'A user is required.';
  end if;

  update public.reports
    set reporter_id = null, reporter_ip_hash = null, contact_email = null
    where reporter_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('reports_detached', n);

  update public.moderation_actions set target_user = null where target_user = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('moderation_actions_detached', n);

  delete from public.library_items where owner_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('library_items', n);

  delete from public.library_folders where owner_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('library_folders', n);

  delete from public.mind_maps where user_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('mind_maps', n);

  delete from public.appeals where uploader_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('appeals', n);

  delete from public.user_settings where user_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('user_settings', n);

  delete from public.feedback where user_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('feedback', n);

  delete from public.ai_calls where user_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('ai_calls', n);

  delete from public.conversions where user_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('conversions', n);

  delete from public.profile_courses where user_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('profile_courses', n);

  -- Their materials, public ones too.
  delete from public.materials where uploader_id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('materials', n);

  delete from public.profiles where id = p_user;
  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('profiles', n);

  return counts;
end;
$$;

revoke all on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;

notify pgrst, 'reload schema';


-- =============================================================================
-- Undo (removes everyone's saved settings and feedback). Run these in order:
--
-- drop function if exists public.delete_account_data(uuid);
-- drop function if exists public.note_account_deletion_attempt(uuid);
-- drop table if exists public.account_deletion_attempts;
-- drop trigger if exists feedback_limit on public.feedback;
-- drop function if exists public.limit_feedback();
-- drop table if exists public.feedback;
-- drop trigger if exists user_settings_touch on public.user_settings;
-- drop function if exists public.touch_user_settings();
-- drop table if exists public.user_settings;
-- notify pgrst, 'reload schema';
-- =============================================================================

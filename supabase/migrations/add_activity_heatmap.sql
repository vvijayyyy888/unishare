-- =============================================================================
-- Migration: the activity heatmap on Home.
-- Run AFTER add_browse_semantic.sql (it needs user_settings from
-- add_settings_feedback.sql). Supabase → SQL Editor → New query → paste this
-- whole file → Run. Safe to run more than once.
--
-- • user_activity_days: one row per user and day, with how many things they did
--   (total) and how many of each kind (breakdown: view, generate, tutor,
--   upload, save). Counts only: never which material, question or file.
--   Row level security is on: a user reads their own rows and nothing else
--   (not even admins), and no client can add, change or delete one.
--   Deleting the account deletes its rows (cascade), so delete_account_data()
--   needs no change.
-- • record_activity(user, day, kind): adds one, in a single statement, so two
--   at once both count. Service role only (the server). The day is the user's
--   own date, worked out by the server from their timezone.
-- • user_settings.timezone: the user's IANA timezone name ('UTC' until their
--   browser says otherwise).
--
-- Undo: supabase/maintenance/rollback_activity_heatmap.sql
-- =============================================================================

do $check$
begin
  if to_regclass('public.user_settings') is null then
    raise exception 'Run add_settings_feedback.sql and the later migrations first, then this file again.';
  end if;
end;
$check$;


create table if not exists public.user_activity_days (
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  total       int not null default 0 check (total >= 0),
  breakdown   jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  primary key (user_id, day),
  -- Only the five kinds: nothing else about what was done can be kept here.
  constraint user_activity_days_breakdown check (
    jsonb_typeof(breakdown) = 'object'
    and (breakdown - 'view' - 'generate' - 'tutor' - 'upload' - 'save') = '{}'::jsonb
  )
);

alter table public.user_activity_days enable row level security;

drop policy if exists "Own activity: read" on public.user_activity_days;
create policy "Own activity: read"
  on public.user_activity_days for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.user_activity_days from public, anon, authenticated;
grant select on table public.user_activity_days to authenticated;
grant all on table public.user_activity_days to service_role;


create or replace function public.record_activity(p_user uuid, p_day date, p_kind text)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if p_user is null or p_day is null then
    raise exception 'A user and a day are required.';
  end if;
  if p_kind is null or p_kind not in ('view', 'generate', 'tutor', 'upload', 'save') then
    raise exception 'Unknown kind of activity.';
  end if;
  insert into public.user_activity_days as d (user_id, day, total, breakdown)
  values (p_user, p_day, 1, jsonb_build_object(p_kind, 1))
  on conflict (user_id, day) do update
    set total = d.total + 1,
        breakdown = d.breakdown || jsonb_build_object(p_kind, coalesce((d.breakdown ->> p_kind)::int, 0) + 1),
        updated_at = now();
end;
$$;

revoke all on function public.record_activity(uuid, date, text) from public, anon, authenticated;
grant execute on function public.record_activity(uuid, date, text) to service_role;


-- The shape of a timezone name only; the server checks that it is a real one.
alter table public.user_settings add column if not exists timezone text not null default 'UTC';
alter table public.user_settings drop constraint if exists user_settings_timezone;
alter table public.user_settings add constraint user_settings_timezone check (
  char_length(timezone) <= 64 and timezone ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$'
);

notify pgrst, 'reload schema';

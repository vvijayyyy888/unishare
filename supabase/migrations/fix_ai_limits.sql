-- =============================================================================
-- Migration: tighten the AI daily limit and AI table permissions.
-- Run AFTER add_ai.sql, in Supabase → SQL Editor → New query.
-- Safe to run more than once.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Server-owned settings. RLS on with no policies, and no grants to anon or
--    authenticated, so users can neither read nor change these values.
-- -----------------------------------------------------------------------------
create table if not exists public.app_settings (
  key   text primary key,
  value int
);

alter table public.app_settings enable row level security;

revoke all on table public.app_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.app_settings to service_role;

insert into public.app_settings (key, value)
values ('ai_daily_limit', 20)
on conflict (key) do nothing;


-- -----------------------------------------------------------------------------
-- 2. Replace claim_ai_call: no caller-chosen limit, no refunds.
-- -----------------------------------------------------------------------------
drop function if exists public.refund_ai_call(uuid);
drop function if exists public.claim_ai_call(int, text);

-- Reserve one AI call for the signed-in user (auth.uid(); never a parameter).
-- Returns the reservation id, or null when today's limit (UTC) is reached.
-- Failed AI calls still count: there is no refund.
create or replace function public.claim_ai_call(p_tool text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_limit int;
  v_used  int;
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if p_tool is null or p_tool not in ('summary', 'quiz', 'mindmap', 'concepts', 'tutor') then
    raise exception 'Unknown AI tool' using errcode = '22023';
  end if;

  -- Missing row or NULL value: use the fixed default. Any other problem
  -- reading the setting refuses the call rather than guessing.
  begin
    select s.value into v_limit from public.app_settings s where s.key = 'ai_daily_limit';
  exception when others then
    return null;
  end;
  v_limit := greatest(coalesce(v_limit, 20), 0);

  perform pg_advisory_xact_lock(hashtext('ai_calls:' || v_uid::text));

  select count(*) into v_used
  from public.ai_calls c
  where c.user_id = v_uid
    and c.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  if v_used >= v_limit then
    return null;
  end if;

  insert into public.ai_calls (user_id, tool) values (v_uid, p_tool) returning id into v_id;
  return v_id;
end;
$$;


-- -----------------------------------------------------------------------------
-- 3. Retention: keep 7 days of ai_calls (the limit only needs today's rows).
-- -----------------------------------------------------------------------------
create or replace function public.purge_old_ai_calls()
returns int
language sql
security definer
set search_path = ''
as $$
  with deleted as (
    delete from public.ai_calls c
    where c.created_at < now() - interval '7 days'
    returning 1
  )
  select count(*)::int from deleted;
$$;


-- -----------------------------------------------------------------------------
-- 4. Function grants: nothing by default, then only what is needed.
--    (Postgres grants EXECUTE to PUBLIC on new functions, and Supabase also
--    grants it to anon and authenticated, so revoke explicitly.)
-- -----------------------------------------------------------------------------
revoke all on function public.claim_ai_call(text) from public, anon, authenticated;
grant execute on function public.claim_ai_call(text) to authenticated;

revoke all on function public.purge_old_ai_calls() from public, anon, authenticated;
grant execute on function public.purge_old_ai_calls() to service_role;


-- -----------------------------------------------------------------------------
-- 5. Table grants: authenticated may only SELECT (rows limited by RLS);
--    only service_role may write.
-- -----------------------------------------------------------------------------
alter table public.ai_outputs enable row level security;
alter table public.ai_calls enable row level security;

revoke all on table public.ai_outputs from public, anon, authenticated;
revoke all on table public.ai_calls from public, anon, authenticated;

grant select on table public.ai_outputs to authenticated;
grant select on table public.ai_calls to authenticated;

grant select, insert, update, delete on table public.ai_outputs to service_role;
grant select, insert, update, delete on table public.ai_calls to service_role;


-- -----------------------------------------------------------------------------
-- 6. Run the purge daily with pg_cron (available on every Supabase project).
--    If pg_cron can't be enabled, a warning is shown and nothing else fails.
-- -----------------------------------------------------------------------------
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('purge-old-ai-calls', '17 3 * * *', 'select public.purge_old_ai_calls()');
exception when others then
  raise warning 'pg_cron is not available (%). Enable it under Database → Extensions and run this migration again.', sqlerrm;
end;
$$;

notify pgrst, 'reload schema';

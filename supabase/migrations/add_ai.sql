-- =============================================================================
-- Migration: AI study tools (/api/ai/*)
--   * ai_outputs: cached AI results, one per material + tool + options
--   * ai_calls:   per-user daily limit on AI calls
-- Run in Supabase → SQL Editor → New query. Safe to run more than once.
-- =============================================================================

-- Cached results. Anyone signed in can read them (materials are public), but
-- nobody can write them through the API: the server writes with the service
-- role key, so a user can't plant a fake summary for everyone else.
create table if not exists public.ai_outputs (
  material_id  uuid not null references public.materials (id) on delete cascade,
  tool         text not null check (tool in ('summary', 'quiz', 'mindmap', 'concepts')),
  options_key  text not null,
  result       jsonb not null,
  provider     text not null,
  model        text not null,
  created_at   timestamptz not null default now(),
  primary key (material_id, tool, options_key)
);

alter table public.ai_outputs enable row level security;

drop policy if exists "Signed-in users can read AI outputs" on public.ai_outputs;
create policy "Signed-in users can read AI outputs"
  on public.ai_outputs for select
  to authenticated
  using (true);


-- One row per AI call. Users can see their own rows but only the functions
-- below write them, so the daily limit can't be bypassed.
create table if not exists public.ai_calls (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  tool        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists ai_calls_user_created_idx
  on public.ai_calls (user_id, created_at desc);

alter table public.ai_calls enable row level security;

drop policy if exists "Users can see their own AI calls" on public.ai_calls;
create policy "Users can see their own AI calls"
  on public.ai_calls for select
  to authenticated
  using (user_id = (select auth.uid()));


-- Reserve one AI call for the calling user. Returns the reservation id, or
-- null when the user has used all calls for the current UTC day. A per-user
-- advisory lock makes concurrent requests count correctly.
create or replace function public.claim_ai_call(daily_limit int, tool text)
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
  daily_limit := least(greatest(daily_limit, 0), 1000);

  perform pg_advisory_xact_lock(hashtext('ai_calls:' || uid::text));

  select count(*) into used
  from public.ai_calls
  where user_id = uid
    and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  if used >= daily_limit then
    return null;
  end if;

  insert into public.ai_calls (user_id, tool) values (uid, left(tool, 32)) returning id into new_id;
  return new_id;
end;
$$;

-- Give a reservation back when the AI call failed, so errors don't use up the
-- user's limit. Only works on the caller's own, recent reservations.
create or replace function public.refund_ai_call(call_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.ai_calls
  where id = call_id
    and user_id = auth.uid()
    and created_at > now() - interval '15 minutes';
$$;

revoke all on function public.claim_ai_call(int, text) from public, anon;
revoke all on function public.refund_ai_call(uuid) from public, anon;
grant execute on function public.claim_ai_call(int, text) to authenticated;
grant execute on function public.refund_ai_call(uuid) to authenticated;

notify pgrst, 'reload schema';

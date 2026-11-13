-- =============================================================================
-- Migration: daily limit for server-side file conversions (/api/convert)
-- Run in Supabase → SQL Editor → New query. Safe to run more than once.
-- =============================================================================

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

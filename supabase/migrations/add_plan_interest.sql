-- =============================================================================
-- Migration: early-access interest in a plan (the Pro block on the landing page).
-- Run AFTER schema.sql. Supabase → SQL Editor → New query → paste this whole
-- file → Run. Safe to run more than once.
--
-- There are no payments: a row only records that a signed-in person asked to
-- hear about a plan. People can add and read their own rows. Nobody can change
-- or delete rows through the API (the service role can); deleting the account
-- deletes them.
-- =============================================================================

create table if not exists public.plan_interest (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan        text not null check (plan in ('free', 'pro')),
  created_at  timestamptz not null default now(),
  primary key (user_id, plan)
);

alter table public.plan_interest enable row level security;

-- Signed-in users only: read and add (no update or delete for clients).
revoke all on table public.plan_interest from public, anon, authenticated;
grant select, insert on table public.plan_interest to authenticated;
grant all on table public.plan_interest to service_role;

drop policy if exists "Own plan interest: read" on public.plan_interest;
create policy "Own plan interest: read"
  on public.plan_interest for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Own plan interest: add" on public.plan_interest;
create policy "Own plan interest: add"
  on public.plan_interest for insert
  to authenticated
  with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';

-- Undo (only if you want to remove the feature):
--   drop table if exists public.plan_interest;

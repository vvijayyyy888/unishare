-- =============================================================================
-- REVIEW ONLY. This is not a migration and nothing runs it: not `npm test`, not
-- the app, not CI. It lives outside supabase/migrations on purpose.
--
-- The Pro plan was removed on 2026-12-01 and UniShare is simply free for now.
-- Its early-access list, the table public.plan_interest (created by
-- migrations/add_plan_interest.sql), is kept but unused: nothing in the app
-- reads or writes it any more. This script is for when you decide what to do
-- with it. Supabase -> SQL Editor -> New query.
-- =============================================================================

-- 1. How many rows (people who asked to hear about Pro) are in it? Run this part.
select count(*) as plan_interest_rows from public.plan_interest;

-- Optional: the same by plan, and the date range.
-- select plan, count(*) as people, min(created_at) as first_at, max(created_at) as last_at
--   from public.plan_interest group by plan;

-- 2. If you want to remove the table, export what you need from step 1 first
--    (rows can't be restored afterwards), then remove the comment marks below
--    and run them. Dropping the table also drops its policies and grants.
--    migrations/add_plan_interest.sql stays in the history; running it again
--    would recreate the empty table.
--
-- drop table if exists public.plan_interest;
-- notify pgrst, 'reload schema';

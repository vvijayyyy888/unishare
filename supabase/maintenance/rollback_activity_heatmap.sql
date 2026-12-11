-- Undoes supabase/migrations/add_activity_heatmap.sql: deletes everyone's activity history and saved
-- timezones. Materials, accounts, settings (theme, text size, font) and everything else are not touched.
-- The app keeps working without it: Home just has no activity card.
-- Supabase → SQL Editor → New query.

drop function if exists public.record_activity(uuid, date, text);
drop table if exists public.user_activity_days;
alter table public.user_settings drop constraint if exists user_settings_timezone;
alter table public.user_settings drop column if exists timezone;

notify pgrst, 'reload schema';

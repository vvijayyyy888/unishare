-- =============================================================================
-- Migration: daily limit on uploaded files per user (default 100).
-- Run AFTER fix_ai_limits.sql (it uses public.app_settings). Safe to run more than once.
--
-- Files go straight from the browser to Storage, so the limit is enforced by
-- the Storage insert policy itself: an upload over the limit is rejected by the
-- database no matter which client sends it. Change the limit with:
--   update public.app_settings set value = 200 where key = 'uploads_daily_limit';
-- =============================================================================

insert into public.app_settings (key, value)
values ('uploads_daily_limit', 100)
on conflict (key) do nothing;

-- Files the signed-in user may still upload today (UTC). 0 when signed out.
-- Counts the files currently stored in their folder that were uploaded today.
create or replace function public.uploads_left_today()
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_limit int;
  v_used  int;
begin
  if v_uid is null then
    return 0;
  end if;
  select s.value into v_limit from public.app_settings s where s.key = 'uploads_daily_limit';
  v_limit := greatest(coalesce(v_limit, 100), 0);

  select count(*) into v_used
  from storage.objects o
  where o.bucket_id = 'documents'
    and o.name like v_uid::text || '/%'
    and o.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  return greatest(v_limit - v_used, 0);
end;
$$;

revoke all on function public.uploads_left_today() from public, anon, authenticated;
grant execute on function public.uploads_left_today() to authenticated;

-- Uploading: signed in, into your own folder, and within today's limit.
drop policy if exists "Users can upload into their own folder" on storage.objects;
create policy "Users can upload into their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.uploads_left_today() > 0
  );

notify pgrst, 'reload schema';

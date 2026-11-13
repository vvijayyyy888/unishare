-- =============================================================================
-- Migration: count OCR (reading images and scanned PDFs) against the daily AI
-- limit. Same function as fix_ai_limits.sql, with 'ocr' added to the tools.
-- Run AFTER fix_ai_limits.sql. Safe to run more than once.
-- =============================================================================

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
  if p_tool is null or p_tool not in ('summary', 'quiz', 'mindmap', 'concepts', 'tutor', 'ocr') then
    raise exception 'Unknown AI tool' using errcode = '22023';
  end if;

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

revoke all on function public.claim_ai_call(text) from public, anon, authenticated;
grant execute on function public.claim_ai_call(text) to authenticated;

notify pgrst, 'reload schema';

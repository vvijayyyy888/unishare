-- =============================================================================
-- Test for fix_ai_limits.sql. Run in Supabase → SQL Editor AFTER both AI migrations.
-- Acts as a normal signed-in user (the oldest account in auth.users).
--
-- Nothing is kept: the script always ends by raising an error that carries the
-- report, which rolls back every test claim. Expected final message:
--   TEST REPORT ... (a) PASS ... (b) PASS ... (c) PASS ...
-- Works with any app_settings.ai_daily_limit (it reads it before acting as the user).
-- npm test runs this file automatically on an in-memory database (tests/db).
-- =============================================================================
begin;

-- The daily limit, read now: the user can't read app_settings.
select set_config('unishare_test.ai_limit', (select value::text from public.app_settings where key = 'ai_daily_limit'), true);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users order by created_at limit 1), 'role', 'authenticated')::text,
  true
);
set local role authenticated;

do $$
declare
  report  text := '';
  v_used  int;
  v_ok    int := 0;
  v_no    int := 0;
  v_last  uuid;
  i       int;
  v_limit int := current_setting('unishare_test.ai_limit')::int;
begin
  if auth.uid() is null then
    raise exception 'No user found in auth.users; sign up once in the app first.';
  end if;

  -- (a) A caller cannot pass a custom limit: the two-argument form is gone.
  begin
    perform public.claim_ai_call(1000, 'summary');
    report := report || E'\n(a) FAIL: claim_ai_call(1000, ...) was accepted';
  exception when undefined_function then
    report := report || E'\n(a) PASS: claim_ai_call(daily_limit, tool) does not exist (' || sqlerrm || ')';
  end;

  -- The user can't read or change the limit either.
  begin
    perform 1 from public.app_settings;
    report := report || E'\n(a) FAIL: app_settings is readable';
  exception when insufficient_privilege then
    report := report || E'\n(a) PASS: app_settings is not readable';
  end;
  begin
    update public.app_settings set value = 1000 where key = 'ai_daily_limit';
    report := report || E'\n(a) FAIL: app_settings is writable';
  exception when insufficient_privilege then
    report := report || E'\n(a) PASS: app_settings is not writable';
  end;

  -- (b) A caller cannot refund calls, or delete their own call rows directly.
  begin
    perform public.refund_ai_call(gen_random_uuid());
    report := report || E'\n(b) FAIL: refund_ai_call ran';
  exception when undefined_function or insufficient_privilege then
    report := report || E'\n(b) PASS: refund_ai_call cannot be called (' || sqlerrm || ')';
  end;
  begin
    delete from public.ai_calls;
    report := report || E'\n(b) FAIL: ai_calls rows can be deleted';
  exception when insufficient_privilege then
    report := report || E'\n(b) PASS: ai_calls rows cannot be deleted';
  end;
  begin
    perform public.purge_old_ai_calls();
    report := report || E'\n(b) FAIL: purge_old_ai_calls is callable by users';
  exception when insufficient_privilege then
    report := report || E'\n(b) PASS: purge_old_ai_calls is service_role only';
  end;

  -- (c) Claim once more than the limit: only up to the limit succeed (counting
  -- calls this user already made today), and the last is rejected.
  select count(*) into v_used
  from public.ai_calls
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  for i in 1..v_limit + 1 loop
    v_last := public.claim_ai_call('summary');
    if v_last is null then v_no := v_no + 1; else v_ok := v_ok + 1; end if;
  end loop;
  report := report || format(
    E'\n(c) %s: daily limit %s, already used today %s, allowed %s, rejected %s, last call %s',
    case when v_ok = greatest(v_limit - v_used, 0) and v_last is null then 'PASS' else 'FAIL' end,
    v_limit, v_used, v_ok, v_no, case when v_last is null then 'rejected' else 'ALLOWED' end
  );

  raise exception 'TEST REPORT (all changes rolled back):%', report;
end;
$$;

rollback;

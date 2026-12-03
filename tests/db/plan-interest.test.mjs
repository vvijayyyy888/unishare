// add_plan_interest.sql: signed-in users record interest in a plan for themselves
// only; unknown plans and logged-out visitors are refused; repeats are harmless;
// nobody can change or delete rows through the API.
//
// DORMANT: the Pro plan was removed on 2026-12-01 and nothing in the app uses this
// table any more. The migration is part of the history (it is already applied on the
// live project), so it stays in the build order and these checks stay valid. To drop
// the table later see supabase/maintenance/drop_plan_interest.sql (review only).
export const title = "Early-access interest (add_plan_interest.sql)";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

export async function run({ db, as, q, migrate, apply, check }) {
  await migrate();
  await apply("migrations/add_plan_interest.sql");
  for (const id of [A, B]) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.com', '{}')", [id]);

  let r = await as("anon", () => q("insert into public.plan_interest (user_id, plan) values ($1, 'pro')", [A]));
  check("logged out: can't add interest", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("insert into public.plan_interest (plan) values ('pro') returning user_id"));
  check("a signed-in user adds interest in Pro (user_id defaults to them)", !r.error && r.rows[0]?.user_id === A, r.error?.message);
  r = await as(A, () => q("insert into public.plan_interest (plan) values ('pro') on conflict (user_id, plan) do nothing returning user_id"));
  check("clicking again is harmless (on conflict do nothing)", !r.error && r.rows.length === 0, r.error?.message);
  r = await as(A, () => q("insert into public.plan_interest (plan) values ('gold')"));
  check("an unknown plan is refused", r.error?.code === "23514", r.error?.code);
  r = await as(B, () => q("insert into public.plan_interest (user_id, plan) values ($1, 'free')", [A]));
  check("can't add interest for someone else", r.error?.code === "42501", r.error?.code);
  r = await as(B, () => q("select user_id from public.plan_interest"));
  check("others can't see your interest", r.rows.length === 0, r.rows.length);
  r = await as(A, () => q("select plan from public.plan_interest"));
  check("you see your own", r.rows.length === 1 && r.rows[0].plan === "pro", JSON.stringify(r.rows));
  r = await as(A, () => q("update public.plan_interest set plan = 'free'"));
  check("rows can't be changed", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("delete from public.plan_interest"));
  check("rows can't be deleted by clients", r.error?.code === "42501", r.error?.code);
  r = await as("anon", () => q("select 1 from public.plan_interest"));
  check("logged out: can't read any", !!r.error || r.rows.length === 0, r.error?.code);
  await db.query("delete from auth.users where id = $1", [A]);
  const left = (await db.query("select count(*)::int as n from public.plan_interest")).rows[0].n;
  check("deleting the account deletes its rows", left === 0, left);
}

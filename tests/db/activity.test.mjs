// add_activity_heatmap.sql: a day's counts per user (own rows only, written by the server's function
// only), the timezone in user_settings, deletion with the account, and the rollback script.
export const title = "Activity heatmap (add_activity_heatmap.sql)";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADMIN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

export async function run({ db, as, q, migrate, apply, check }) {
  await migrate();
  const twice = async () => {
    try {
      await apply("migrations/add_activity_heatmap.sql");
      return null;
    } catch (err) {
      return err.message;
    }
  };
  const again = await twice();
  check("the migration is safe to run a second time", again === null, again);
  for (const [id, email] of [[A, "a@example.com"], [B, "b@example.com"], [ADMIN, "admin@example.com"]]) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, JSON.stringify({ full_name: email })]);
  }
  await db.query("update public.profiles set is_admin = true where id = $1", [ADMIN]);

  const record = (user, day, kind) => as("service", () => q("select public.record_activity($1, $2, $3)", [user, day, kind]));
  const rowOf = async (user, day) => (await db.query("select total, breakdown from public.user_activity_days where user_id = $1 and day = $2", [user, day])).rows[0];

  // ---- Counting ----
  let r = await record(A, "2026-12-01", "view");
  check("the server records an activity", !r.error, r.error?.message);
  await Promise.all(Array.from({ length: 40 }, (_, i) => record(A, "2026-12-01", i % 2 ? "tutor" : "view")));
  let row = await rowOf(A, "2026-12-01");
  check("increments add up when sent together (one upsert each)", row?.total === 41 && row.breakdown.view === 21 && row.breakdown.tutor === 20, JSON.stringify(row));
  for (const kind of ["generate", "upload", "save"]) await record(A, "2026-12-02", kind);
  row = await rowOf(A, "2026-12-02");
  check("every kind is counted on its own", row?.total === 3 && row.breakdown.generate === 1 && row.breakdown.upload === 1 && row.breakdown.save === 1, JSON.stringify(row));
  await record(B, "2026-12-01", "save");

  r = await record(A, "2026-12-03", "delete");
  check("an unknown kind is refused", !!r.error && !(await rowOf(A, "2026-12-03")), r.error?.message);
  r = await record(A, null, "view");
  check("a missing day is refused", !!r.error, r.error?.message);
  r = await q(`update public.user_activity_days set breakdown = '{"material": 1}'`);
  check("a breakdown can't hold anything but the five kinds", r.error?.code === "23514", r.error?.code);

  // ---- Who can read and write ----
  r = await as(A, () => q("select user_id, day from public.user_activity_days"));
  check("a user reads their own rows", r.rows.length === 2 && r.rows.every((x) => x.user_id === A), JSON.stringify(r.rows.length));
  r = await as(B, () => q("select user_id from public.user_activity_days where user_id = $1", [A]));
  check("nobody reads another user's rows", !r.error && r.rows.length === 0, r.error?.message ?? r.rows.length);
  r = await as(ADMIN, () => q("select user_id from public.user_activity_days"));
  check("not even an admin", !r.error && r.rows.length === 0, r.error?.message ?? r.rows.length);
  r = await as("anon", () => q("select 1 from public.user_activity_days"));
  check("logged out, nothing can be read", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("insert into public.user_activity_days (user_id, day, total) values ($1, '2026-12-05', 99)", [A]));
  check("clients can't add a row", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("update public.user_activity_days set total = 99"));
  check("clients can't change a row", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("delete from public.user_activity_days"));
  check("clients can't delete a row", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("select public.record_activity($1, '2026-12-05', 'view')", [A]));
  check("a signed-in user can't call record_activity", r.error?.code === "42501", r.error?.code);
  r = await as("anon", () => q("select public.record_activity($1, '2026-12-05', 'view')", [A]));
  check("logged out, can't call record_activity", r.error?.code === "42501", r.error?.code);

  // ---- The timezone in user_settings ----
  r = await as(A, () => q("insert into public.user_settings (timezone) values ('Asia/Seoul') returning timezone, settings"));
  check("timezone: a user saves their own (the settings stay empty)", !r.error && r.rows[0]?.timezone === "Asia/Seoul" && JSON.stringify(r.rows[0].settings) === "{}", r.error?.message ?? JSON.stringify(r.rows));
  r = await as(A, () => q(`update public.user_settings set settings = '{"theme":"dark"}' returning timezone`));
  check("timezone: saving the appearance keeps it", r.rows[0]?.timezone === "Asia/Seoul", JSON.stringify(r.rows));
  r = await as(B, () => q("insert into public.user_settings (settings) values ('{}') returning timezone"));
  check("timezone: UTC until set", r.rows[0]?.timezone === "UTC", JSON.stringify(r.rows));
  for (const [value, what] of [["America/Argentina/Buenos_Aires", "a three-part name"], ["Etc/GMT+9", "an Etc name"]]) {
    r = await as(B, () => q("update public.user_settings set timezone = $1 returning timezone", [value]));
    check(`timezone: ${what} is accepted`, !r.error && r.rows.length === 1, r.error?.message);
  }
  for (const value of ["", "+09:00", "Asia/Seoul; drop table x", "x".repeat(65)]) {
    r = await as(B, () => q("update public.user_settings set timezone = $1", [value]));
    check(`timezone: refused ${JSON.stringify(value.slice(0, 20))}`, r.error?.code === "23514", r.error?.code);
  }
  r = await as(B, () => q("update public.user_settings set timezone = 'Europe/Paris' where user_id = $1 returning user_id", [A]));
  check("timezone: can't change someone else's", !r.error && r.rows.length === 0, r.error?.message ?? r.rows.length);

  // ---- Deleting the account ----
  await db.query("delete from auth.users where id = $1", [A]);
  const left = Number((await db.query("select count(*) as n from public.user_activity_days where user_id = $1", [A])).rows[0].n);
  const kept = Number((await db.query("select count(*) as n from public.user_activity_days where user_id = $1", [B])).rows[0].n);
  check("deleting the user deletes their activity, and nobody else's", left === 0 && kept === 1, `${left} ${kept}`);

  // ---- Rollback, then apply again ----
  let rollback = null;
  try {
    await apply("maintenance/rollback_activity_heatmap.sql");
    await apply("maintenance/rollback_activity_heatmap.sql");
  } catch (err) {
    rollback = err.message;
  }
  const gone = (await db.query("select to_regclass('public.user_activity_days') as t, to_regprocedure('public.record_activity(uuid,date,text)') as f, (select count(*) from information_schema.columns where table_name = 'user_settings' and column_name = 'timezone') as c, (select count(*) from public.user_settings) as s")).rows[0];
  check("rollback removes the table, function and column (twice is fine) and keeps the settings", rollback === null && gone.t === null && gone.f === null && Number(gone.c) === 0 && Number(gone.s) === 1, rollback ?? JSON.stringify(gone));
  const back = await twice();
  check("the migration applies again after a rollback", back === null, back);
}

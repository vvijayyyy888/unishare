// add_settings_feedback.sql: appearance settings saved per user (own row only, known keys and
// values only), feedback (users add, never read; admins read; 5 per 24 hours), and the account
// deletion helpers (service role only): the data goes in one call, other people's data stays, and
// moderation records are kept without the person.
export const title = "Settings, feedback and account deletion (add_settings_feedback.sql)";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADMIN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

export async function run({ db, as, q, migrate, apply, check }) {
  await migrate();
  let again = null;
  try {
    await apply("migrations/add_settings_feedback.sql");
  } catch (err) {
    again = err.message;
  }
  check("the migration is safe to run a second time", again === null, again);
  for (const [id, email] of [[A, "a@example.com"], [B, "b@example.com"], [ADMIN, "admin@example.com"]]) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, JSON.stringify({ full_name: email })]);
  }
  await db.query("update public.profiles set is_admin = true where id = $1", [ADMIN]);
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const count = async (sql, params) => Number((await one(sql, params)).n);

  // ---- user_settings ----
  let r = await as(A, () => q(`insert into public.user_settings (settings) values ('{"theme":"dark","textSize":"l","font":"inter"}') returning user_id`));
  check("settings: a user saves their own row (user_id defaults to them)", !r.error && r.rows[0]?.user_id === A, r.error?.message);
  r = await as(A, () => q("select settings from public.user_settings"));
  check("settings: they read their own row", r.rows.length === 1 && r.rows[0].settings.textSize === "l", JSON.stringify(r.rows));
  r = await as(B, () => q("select settings from public.user_settings"));
  check("settings: nobody else can read it", r.rows.length === 0, r.rows.length);
  r = await as(B, () => q(`insert into public.user_settings (user_id, settings) values ($1, '{}')`, [A]));
  check("settings: can't write a row for someone else", r.error?.code === "42501", r.error?.code);
  r = await as(B, () => q(`update public.user_settings set settings = '{"theme":"light"}' where user_id = $1 returning user_id`, [A]));
  check("settings: can't change someone else's row", !r.error && r.rows.length === 0, r.error?.message ?? r.rows.length);
  r = await as(A, () => q(`insert into public.user_settings (settings) values ('{"font":"lora"}') on conflict (user_id) do update set settings = excluded.settings returning settings`));
  check("settings: saving again updates the row (upsert)", !r.error && r.rows[0]?.settings.font === "lora", r.error?.message);
  r = await as(A, () => q("delete from public.user_settings"));
  check("settings: clients can't delete the row", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q(`update public.user_settings set settings = '{"theme":"dark","plan":"pro"}'`));
  check("settings: an unknown key is refused", r.error?.code === "23514", r.error?.code);
  r = await as(A, () => q(`update public.user_settings set settings = '{"textSize":"huge"}'`));
  check("settings: an unknown value is refused", r.error?.code === "23514", r.error?.code);
  r = await as(A, () => q(`update public.user_settings set settings = '{"textSize":5}'`));
  check("settings: a value that isn't text is refused", r.error?.code === "23514", r.error?.code);
  r = await as(A, () => q("update public.user_settings set settings = $1::jsonb", [JSON.stringify({ font: "x".repeat(5000) })]));
  check("settings: an oversized value is refused", r.error?.code === "23514", r.error?.code);
  r = await as(A, () => q(`update public.user_settings set settings = '[]'`));
  check("settings: settings must be an object", r.error?.code === "23514", r.error?.code);
  r = await as("anon", () => q("select 1 from public.user_settings"));
  check("settings: logged out, nothing can be read", !!r.error || r.rows.length === 0, r.error?.code);
  await as(B, () => q(`insert into public.user_settings (settings) values ('{"theme":"light"}')`));

  // ---- feedback ----
  r = await as(A, () => q("insert into public.feedback (category, message, contact_ok) values ('bug', 'The quiz button does nothing on my phone.', true)"));
  check("feedback: a user sends a message", !r.error, r.error?.message);
  r = await as(A, () => q("select id from public.feedback"));
  check("feedback: they can't read it back (nor anyone's)", r.rows.length === 0, r.rows.length);
  r = await as(B, () => q("select id from public.feedback"));
  check("feedback: others can't read it", r.rows.length === 0, r.rows.length);
  r = await as(ADMIN, () => q("select user_id, category, contact_ok from public.feedback"));
  check("feedback: admins read it", r.rows.length === 1 && r.rows[0].user_id === A && r.rows[0].contact_ok === true, JSON.stringify(r.rows));
  r = await as(B, () => q("insert into public.feedback (user_id, category, message) values ($1, 'idea', 'Sending this as somebody else.')", [A]));
  check("feedback: can't send as someone else", r.error?.code === "42501", r.error?.code);
  r = await as(B, () => q("insert into public.feedback (category, message) values ('idea', '   short   ')"));
  check("feedback: under 10 characters (after trimming) is refused", r.error?.code === "23514", r.error?.code);
  r = await as(B, () => q("insert into public.feedback (category, message) values ('idea', $1)", ["x".repeat(2001)]));
  check("feedback: over 2,000 characters is refused", r.error?.code === "23514", r.error?.code);
  r = await as(B, () => q("insert into public.feedback (category, message) values ('praise', 'An unknown category here.')"));
  check("feedback: an unknown category is refused", r.error?.code === "23514", r.error?.code);
  r = await as(B, () => q("insert into public.feedback (category, message, created_at) values ('idea', 'Backdated to dodge the limit.', now() - interval '2 days')"));
  check("feedback: clients can't set created_at", r.error?.code === "42501", r.error?.code);
  for (let i = 2; i <= 5; i++) await as(A, () => q("insert into public.feedback (category, message) values ('other', $1)", [`Message number ${i} about the app.`]));
  r = await as(A, () => q("insert into public.feedback (category, message) values ('other', 'The sixth message today.')"));
  check("feedback: the 6th message in 24 hours is refused by the database", r.error?.code === "P0001" && /feedback_rate_limit/.test(r.error.message), `${r.error?.code} ${r.error?.message}`);
  r = await as(B, () => q("insert into public.feedback (category, message) values ('idea', 'Somebody else can still write.')"));
  check("feedback: the limit is per person", !r.error, r.error?.message);
  r = await as("anon", () => q("insert into public.feedback (category, message) values ('bug', 'Logged out message here.')"));
  check("feedback: logged out, can't send", r.error?.code === "42501", r.error?.code);

  // ---- account deletion: data for A and B ----
  const material = (title, uploader, visibility) =>
    one(
      `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at)
       values ($1, 'Computer Science', 'Lecture', 'Test', $2, 'text', $3, 'f.pdf', 1, $4, now()) returning id`,
      [title, visibility, `${uploader}/m/${title}.pdf`, uploader],
    ).then((row) => row.id);
  const aPublic = await material("a-public", A, "public");
  const aPrivate = await material("a-private", A, "private");
  const bOwn = await material("b-own", B, "public");
  await db.query("insert into public.material_files (material_id, file_name, file_type, file_path) values ($1, 'f.pdf', 'pdf', $2)", [aPublic, `${A}/m/a-public-file.pdf`]);
  const aFolder = (await one("insert into public.library_folders (owner_id, name) values ($1, 'Exams') returning id", [A])).id;
  await db.query("insert into public.library_items (owner_id, material_id, folder_id) values ($1, $2, $3)", [A, bOwn, aFolder]);
  await db.query("insert into public.library_items (owner_id, material_id) values ($1, $2), ($1, $3)", [B, aPublic, bOwn]);
  await db.query("insert into public.mind_maps (material_id, user_id, data) values ($1, $2, '{}'), ($3, $4, '{}')", [aPublic, A, bOwn, B]);
  await db.query("insert into public.ai_calls (user_id, tool) values ($1, 'summary'), ($2, 'quiz')", [A, B]);
  await db.query("insert into public.conversions (user_id) values ($1), ($2)", [A, B]);
  const uni = (await one("insert into public.universities (name) values ('Deletion Test University') returning id")).id;
  const course = (await one("insert into public.courses (university_id, code, name) values ($1, 'DT 101', 'Deletion Test') returning id", [uni])).id;
  await db.query("insert into public.profile_courses (user_id, course_id) values ($1, $3), ($2, $3)", [A, B, course]);
  const aFiled = (await one(
    "insert into public.reports (material_id, reporter_id, reporter_ip_hash, reason, details, contact_email) values ($1, $2, 'iphash', 'spam', 'Looks like spam.', 'a@example.com') returning id",
    [bOwn, A],
  )).id;
  await db.query("insert into public.reports (material_id, reporter_id, reason) values ($1, $2, 'wrong')", [aPublic, B]);
  const strike = (await one("insert into public.moderation_actions (material_id, target_user, admin_id, action, note) values ($1, $2, $3, 'strike', 'Spam') returning id", [aPrivate, A, ADMIN])).id;
  await db.query("insert into public.appeals (material_id, uploader_id, message) values ($1, $2, 'Please look again.')", [aPrivate, A]);

  r = await as(A, () => q("select public.delete_account_data($1)", [A]));
  check("deletion: a signed-in user can't call the data deletion directly", r.error?.code === "42501", r.error?.code);
  r = await as("anon", () => q("select public.delete_account_data($1)", [A]));
  check("deletion: logged out, can't call it", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("select public.note_account_deletion_attempt($1)", [A]));
  check("deletion attempts: only the server can record them", r.error?.code === "42501", r.error?.code);
  r = await as(A, () => q("select count(*) from public.account_deletion_attempts"));
  check("deletion attempts: users can't read them", !!r.error, r.error?.code);
  const n1 = (await as("service", () => q("select public.note_account_deletion_attempt($1) as n", [A]))).rows[0]?.n;
  const n2 = (await as("service", () => q("select public.note_account_deletion_attempt($1) as n", [A]))).rows[0]?.n;
  check("deletion attempts: the server counts them per hour", n1 === 1 && n2 === 2, `${n1} ${n2}`);

  r = await as("service", () => q("select public.delete_account_data($1) as counts", [A]));
  const counts = r.rows[0]?.counts ?? {};
  check("deletion: the service role removes the data in one call", !r.error && counts.materials === 2 && counts.profiles === 1, r.error?.message ?? JSON.stringify(counts));

  const left = {
    aMaterials: await count("select count(*) as n from public.materials where uploader_id = $1", [A]),
    aFiles: await count("select count(*) as n from public.material_files where material_id = $1", [aPublic]),
    aLibrary: await count("select (select count(*) from public.library_items where owner_id = $1) + (select count(*) from public.library_folders where owner_id = $1) as n", [A]),
    aMaps: await count("select count(*) as n from public.mind_maps where user_id = $1", [A]),
    aCalls: await count("select count(*) as n from public.ai_calls where user_id = $1", [A]),
    aConversions: await count("select count(*) as n from public.conversions where user_id = $1", [A]),
    aCourses: await count("select count(*) as n from public.profile_courses where user_id = $1", [A]),
    aSettings: await count("select count(*) as n from public.user_settings where user_id = $1", [A]),
    aFeedback: await count("select count(*) as n from public.feedback where user_id = $1", [A]),
    aAppeals: await count("select count(*) as n from public.appeals where uploader_id = $1", [A]),
    aProfile: await count("select count(*) as n from public.profiles where id = $1", [A]),
  };
  check("deletion: all of their data is gone (materials public and private, files, Library, maps, tool use, courses, settings, feedback, appeals, profile)", Object.values(left).every((n) => n === 0), JSON.stringify(left));

  const kept = {
    bMaterial: await count("select count(*) as n from public.materials where id = $1", [bOwn]),
    bProfile: await count("select count(*) as n from public.profiles where id = $1", [B]),
    bOwnItem: await count("select count(*) as n from public.library_items where owner_id = $1 and material_id = $2", [B, bOwn]),
    bMap: await count("select count(*) as n from public.mind_maps where user_id = $1", [B]),
    bCalls: await count("select count(*) as n from public.ai_calls where user_id = $1", [B]),
    bConversions: await count("select count(*) as n from public.conversions where user_id = $1", [B]),
    bCourses: await count("select count(*) as n from public.profile_courses where user_id = $1", [B]),
    bSettings: await count("select count(*) as n from public.user_settings where user_id = $1", [B]),
    bFeedback: await count("select count(*) as n from public.feedback where user_id = $1", [B]),
    courseKept: await count("select count(*) as n from public.courses where id = $1", [course]),
  };
  check("deletion: other people's data stays (their materials, profile, Library, maps, tool use, courses, settings, feedback; the shared course)", Object.values(kept).every((n) => n === 1), JSON.stringify(kept));
  const bItemForA = await count("select count(*) as n from public.library_items where owner_id = $1 and material_id = $2", [B, aPublic]);
  check("deletion: someone else's Library item for a deleted material goes with it (the existing cascade)", bItemForA === 0, bItemForA);

  const filed = await one("select reporter_id, reporter_ip_hash, contact_email, details, status from public.reports where id = $1", [aFiled]);
  check("deletion: reports they filed are kept, without who filed them (reporter, IP hash, contact email cleared)", !!filed && filed.reporter_id === null && filed.reporter_ip_hash === null && filed.contact_email === null && filed.details === "Looks like spam.", JSON.stringify(filed));
  const aboutThem = await count("select count(*) as n from public.reports where material_id = $1", [aPublic]);
  check("deletion: reports about their own materials go with the materials (the existing cascade)", aboutThem === 0, aboutThem);
  const log = await one("select target_user, material_id, admin_id, action from public.moderation_actions where id = $1", [strike]);
  check("deletion: the moderation log entry stays, without the person (and the material)", !!log && log.target_user === null && log.material_id === null && log.admin_id === ADMIN && log.action === "strike", JSON.stringify(log));

  r = await as("service", () => q("select public.delete_account_data($1) as counts", [A]));
  check("deletion: running it again is harmless", !r.error && r.rows[0]?.counts.materials === 0, r.error?.message);
  await db.query("delete from auth.users where id = $1", [A]);
  const attempts = await count("select count(*) as n from public.account_deletion_attempts where user_id = $1", [A]);
  check("deletion: deleting the auth user removes the rest (deletion attempts)", attempts === 0, attempts);
}

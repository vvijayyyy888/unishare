// Reporting and moderation through the app's routes, with temporary accounts (an
// uploader and three reporters) and a logged-out visitor: consent, reports, the
// three-reporter auto-hide, what a hidden material still shows to whom, copyright
// notices, appeals, and who can read reports.
//   E2E_TEST_ADMIN=1  also tests the admin tools (queue, actions, strikes, upload
//                     blocks, appeal decisions) by making a temporary account an
//                     admin with the service role key. It is deleted at the end.
import { randomUUID } from "node:crypto";
import { BASE_URL as BASE, anonClient, loadEnv, reporter } from "../support/env.mjs";
import { sessionCookie, testData } from "../support/fixtures.mjs";

loadEnv();
const { check, skip, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const ADMIN = process.env.E2E_TEST_ADMIN === "1";
const userIds = [];
const materialIds = [];

async function account(name) {
  const user = await makeUser(name);
  userIds.push(user.id);
  return { ...user, cookie: await sessionCookie(user) };
}
const visitor = { name: "visitor", cookie: "", db: anonClient() };

const post = (user, path, body) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", cookie: user.cookie }, body: JSON.stringify(body) });
const get = (user, path) => fetch(BASE + path, { headers: { cookie: user.cookie }, redirect: "manual" });
const statusOf = async (id) => (await admin.from("materials").select("moderation_status").eq("id", id).maybeSingle()).data?.moderation_status;
const canSee = async (user, id) => ((await user.db.from("materials").select("id").eq("id", id)).data ?? []).length === 1;

async function makeMaterial(uploader, title) {
  const path = `${uploader.id}/test-${randomUUID().slice(0, 8)}/1-notes.txt`;
  const up = await admin.storage.from("documents").upload(path, new Blob(["Test notes for moderation."], { type: "text/plain" }), { contentType: "text/plain" });
  if (up.error) throw up.error;
  // As the uploader, so the insert policy, triggers and the consent rule apply.
  const { data, error: err } = await uploader.db
    .from("materials")
    .insert({
      title, sector: "Computer Science", material_type: "Lecture", description: "Test", extracted_text: "Test notes", file_path: path,
      file_name: "notes.txt", file_size: 26, uploader_id: uploader.id, consent_at: new Date().toISOString(),
    })
    .select("id, consent_at, moderation_status")
    .single();
  if (err) throw err;
  await admin.from("material_files").insert({ material_id: data.id, file_name: "notes.txt", file_type: "txt", file_path: path, size_bytes: 26, extracted_text: "Test notes", sort_order: 0 });
  materialIds.push(data.id);
  return { id: data.id, path, row: data };
}

try {
  const uploader = await account("Uploader");
  const [r1, r2, r3] = [await account("Reporter 1"), await account("Reporter 2"), await account("Reporter 3")];
  let mod = null;
  if (ADMIN) {
    mod = await account("Admin");
    const { error: err } = await admin.from("profiles").update({ is_admin: true }).eq("id", mod.id);
    if (err) throw err;
  }

  // ---- 0. Consent is required to upload ----
  const noConsent = await uploader.db
    .from("materials")
    .insert({ title: "No consent", sector: "Law", material_type: "Other", description: "x", file_path: `${uploader.id}/x/1-a.txt`, file_name: "a.txt", uploader_id: uploader.id })
    .select("id");
  check("an upload without consent is refused by the database", !!noConsent.error, noConsent.error?.code);
  const m1 = await makeMaterial(uploader, "Moderation test 1");
  check("an upload with consent saves consent_at and starts active", !!m1.row.consent_at && m1.row.moderation_status === "active");
  const m2 = await makeMaterial(uploader, "Moderation test 2 (copyright)");

  // ---- 1. Admin pages are a 404 for everyone else ----
  check("visitor: /admin/reports is a 404", (await get(visitor, "/admin/reports")).status === 404);
  check("signed-in non-admin: /admin/reports is a 404", (await get(r1, "/admin/reports")).status === 404);
  check("non-admin: the admin API is a 404", (await get(r1, "/api/admin/reports")).status === 404);
  check("non-admin: moderation actions are a 404", (await post(r1, "/api/admin/moderate", { action: "remove", materialId: m1.id })).status === 404);
  check("the visitor can see the active material", await canSee(visitor, m1.id));

  // ---- 2. A "wrong content" report: the material stays visible ----
  let r = await post(r1, "/api/reports", { materialId: m1.id, reason: "wrong", details: "The answers are wrong." });
  check("reporter 1: report sent", r.ok, r.status);
  check("after 1 report the material stays active", (await statusOf(m1.id)) === "active");
  r = await post(r1, "/api/reports", { materialId: m1.id, reason: "spam" });
  check("a second open report from the same person is refused (409)", r.status === 409, r.status);
  r = await post(uploader, "/api/reports", { materialId: m1.id, reason: "spam" });
  check("uploaders can't report their own material", r.status === 400, r.status);
  r = await post(visitor, "/api/reports", { materialId: m1.id, reason: "spam" });
  check("visitors can't report for reasons other than copyright (401)", r.status === 401, r.status);

  // ---- 3. Three different people: hidden ----
  await post(r2, "/api/reports", { materialId: m1.id, reason: "inappropriate" });
  check("after 2 reports still active", (await statusOf(m1.id)) === "active");
  await post(r3, "/api/reports", { materialId: m1.id, reason: "spam" });
  check("after 3 reporters the material is hidden", (await statusOf(m1.id)) === "hidden");
  const log = await admin.from("moderation_actions").select("action").eq("material_id", m1.id);
  check("auto_hide is written to the audit log", (log.data ?? []).some((a) => a.action === "auto_hide"));

  // ---- 4. Hidden: only the uploader (and admins) can reach it, by any route ----
  check("hidden: not listed for the visitor", !(await canSee(visitor, m1.id)));
  check("hidden: not visible to another user", !(await canSee(r1, m1.id)));
  check("hidden: the uploader still sees it", await canSee(uploader, m1.id));
  check("hidden: the material page is a 404 for others", (await get(r1, `/materials/${m1.id}`)).status === 404);
  check("hidden: the file route is a 404 for others", (await get(r1, `/api/materials/${m1.id}/file?i=0`)).status === 404);
  check("hidden: the file route still works for the uploader", (await get(uploader, `/api/materials/${m1.id}/file?i=0`)).status === 302);
  check("hidden: others can't sign a link to the file", !!(await r1.db.storage.from("documents").createSignedUrl(m1.path, 60)).error);
  check("hidden: the uploader can sign a link", !(await uploader.db.storage.from("documents").createSignedUrl(m1.path, 60)).error);
  check("hidden: its file rows are invisible to others", ((await r1.db.from("material_files").select("id").eq("material_id", m1.id)).data ?? []).length === 0);
  r = await post(r1, "/api/ai/concepts", { materialId: m1.id, action: "lookup" });
  check("hidden: the AI routes refuse others (404)", r.status === 404, r.status);
  r = await post(uploader, "/api/ai/concepts", { materialId: m1.id, action: "lookup" });
  check("hidden: the AI routes still answer the uploader", r.ok, r.status);
  const calls = await admin.from("ai_calls").select("id", { count: "exact", head: true }).in("user_id", userIds);
  check("no AI calls were made (lookups only)", (calls.count ?? 0) === 0, `calls ${calls.count}`);

  // ---- 5. A copyright notice (logged out) hides at once ----
  r = await post(visitor, "/api/reports", {
    materialId: m2.id, reason: "copyright", rightsHolderName: "Example Press", contactEmail: "rights@example.com", originalWork: "https://example.com/book", accurate: true,
  });
  check("visitor: copyright notice sent", r.ok, r.status);
  check("a copyright notice hides the material at once", (await statusOf(m2.id)) === "hidden");
  r = await post(visitor, "/api/reports", { materialId: m2.id, reason: "copyright", rightsHolderName: "X", contactEmail: "a@b.co", originalWork: "y" });
  check("a copyright notice without the accuracy statement is refused", r.status === 400, r.status);

  // ---- 6, 7. Admin tools (E2E_TEST_ADMIN=1) ----
  if (!ADMIN) {
    skip("admin tools: queue, dismiss, remove, restore, hide, strikes, upload blocks, abusive reporters, appeal decisions", "set E2E_TEST_ADMIN=1 to test them");
  } else {
    check("admin: /admin/reports is a 200", (await get(mod, "/admin/reports")).status === 200);
    check("hidden: the admin sees it", await canSee(mod, m1.id));
    const queue = await (await get(mod, "/api/admin/reports?status=open")).json();
    check("the admin queue lists open reports with reporter names", queue.reports?.length >= 4 && queue.reports.some((q) => q.reporter?.name === "Reporter 1"));
    const first = queue.reports.find((q) => q.material_id === m1.id);
    const detail = await (await get(mod, `/api/admin/reports/${first.id}`)).json();
    check("a report's details: material, files, uploader and reporter", !!detail.material && detail.files.length === 1 && !!detail.uploader && !!detail.reporter);

    r = await post(mod, "/api/admin/moderate", { action: "dismiss", reportId: first.id, note: "Looked fine" });
    const dismissed = await admin.from("reports").select("status, resolution_note").eq("id", first.id).maybeSingle();
    check("admin: dismiss closes the report with the note", r.ok && dismissed.data?.status === "dismissed" && dismissed.data?.resolution_note === "Looked fine");
    r = await post(mod, "/api/admin/moderate", { action: "remove", materialId: m1.id, note: "Copied textbook" });
    check("admin: remove", r.ok && (await statusOf(m1.id)) === "removed");
    const openLeft = await admin.from("reports").select("id").eq("material_id", m1.id).in("status", ["open", "reviewing"]);
    check("removing closes the material's open reports", (openLeft.data ?? []).length === 0);
    r = await post(mod, "/api/admin/moderate", { action: "restore", materialId: m1.id });
    check("admin: restore", r.ok && (await statusOf(m1.id)) === "active");
    check("restored: the visitor sees it again", await canSee(visitor, m1.id));
    r = await post(mod, "/api/admin/moderate", { action: "hide", materialId: m1.id });
    check("admin: hide", r.ok && (await statusOf(m1.id)) === "hidden");

    const s1 = await (await post(mod, "/api/admin/moderate", { action: "strike", userId: uploader.id })).json();
    await post(mod, "/api/admin/moderate", { action: "strike", userId: uploader.id });
    const s3 = await (await post(mod, "/api/admin/moderate", { action: "strike", userId: uploader.id })).json();
    const prof = await admin.from("profiles").select("upload_strikes, needs_review").eq("id", uploader.id).maybeSingle();
    check("strikes count, and 3 strikes flag the account for review", s1.strikes === 1 && s3.strikes === 3 && prof.data?.needs_review === true, JSON.stringify(prof.data));
    const banner = await (await get(mod, "/api/admin/reports")).json();
    check("the admin queue shows the account needing review", banner.review?.some((u) => u.id === uploader.id));
    r = await post(mod, "/api/admin/moderate", { action: "block_uploads", userId: uploader.id });
    const blocked = await uploader.db
      .from("materials")
      .insert({ title: "Blocked", sector: "Law", material_type: "Other", description: "x", file_path: `${uploader.id}/b/1-a.txt`, file_name: "a.txt", uploader_id: uploader.id, consent_at: new Date().toISOString() })
      .select("id");
    check("a blocked uploader can't create materials", r.ok && !!blocked.error, blocked.error?.code);
    const status = await uploader.db.rpc("my_account_status");
    check("my_account_status tells the app about the block", status.data?.[0]?.uploads_blocked === true && status.data?.[0]?.is_admin === false);
    check("admin: unblock", (await post(mod, "/api/admin/moderate", { action: "unblock_uploads", userId: uploader.id })).ok);
    r = await post(mod, "/api/admin/moderate", { action: "mark_abusive", userId: r1.id });
    const ignored = await admin.from("profiles").select("reports_ignored").eq("id", r1.id).maybeSingle();
    check("admin: a reporter marked abusive", r.ok && ignored.data?.reports_ignored === true);
    const m3 = await makeMaterial(uploader, "Moderation test 3");
    for (const u of [r1, r2, r3]) await post(u, "/api/reports", { materialId: m3.id, reason: "spam" });
    check("an abusive reporter's report doesn't count towards the auto-hide", (await statusOf(m3.id)) === "active");
  }

  // ---- 8. Appeals ----
  const appeal = await uploader.db.from("appeals").insert({ material_id: m1.id, uploader_id: uploader.id, message: "I wrote these notes myself." }).select("id").single();
  check("the uploader can appeal a hidden material", !appeal.error, appeal.error?.message);
  const otherAppeal = await r1.db.from("appeals").insert({ material_id: m1.id, uploader_id: r1.id, message: "not mine" }).select("id");
  check("others can't appeal it", !!otherAppeal.error);
  const dup = await uploader.db.from("appeals").insert({ material_id: m1.id, uploader_id: uploader.id, message: "again" }).select("id");
  check("one open appeal per material", dup.error?.code === "23505", dup.error?.code);
  if (ADMIN) {
    const appeals = await (await get(mod, "/api/admin/appeals?status=open")).json();
    check("the admin sees the open appeal", appeals.appeals?.some((a) => a.id === appeal.data.id));
    r = await post(mod, "/api/admin/appeals", { appealId: appeal.data.id, decision: "approve", note: "Author confirmed" });
    check("approving the appeal restores the material", r.ok && (await statusOf(m1.id)) === "active");
    r = await post(mod, "/api/admin/appeals", { appealId: appeal.data.id, decision: "reject" });
    check("an appeal can't be decided twice (409)", r.status === 409, r.status);
  }

  // ---- 9. Who can read what ----
  check("the uploader can't read the reports on their material", ((await uploader.db.from("reports").select("id").eq("material_id", m1.id)).data ?? []).length === 0);
  const own = (await r1.db.from("reports").select("id, reporter_id").eq("material_id", m1.id)).data ?? [];
  check("a reporter sees only their own report", own.length === 1 && own.every((x) => x.reporter_id === r1.id), own.length);
  check("clients can't read the admin flag", !!(await r1.db.from("profiles").select("is_admin").eq("id", uploader.id)).error);
  await r1.db.from("profiles").update({ is_admin: true }).eq("id", r1.id);
  const still = await admin.from("profiles").select("is_admin").eq("id", r1.id).maybeSingle();
  check("clients can't make themselves admin", still.data?.is_admin === false);
} catch (err) {
  error(err);
} finally {
  // The audit log keeps its entries when a material or account is deleted: remove this run's first.
  if (materialIds.length) await admin.from("moderation_actions").delete().in("material_id", materialIds);
  for (const column of ["target_user", "admin_id"]) await admin.from("moderation_actions").delete().in(column, userIds);
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}

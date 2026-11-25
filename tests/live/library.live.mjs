// The University column and filter, the Library (folders and saved materials) and
// the owner-only bulk actions, on the real Supabase project with temporary accounts.
import { randomUUID } from "node:crypto";
import { anonClient, loadEnv, reporter } from "../support/env.mjs";
import { testData } from "../support/fixtures.mjs";

loadEnv();
const { check, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const anon = anonClient();
const tag = randomUUID().slice(0, 6);
let n = 0;

async function makeMaterial(user, { visibility = "public", university } = {}) {
  const path = `${user.id}/t-${randomUUID().slice(0, 6)}/1-n.txt`;
  await admin.storage.from("documents").upload(path, new Blob(["x"], { type: "text/plain" }), { contentType: "text/plain" });
  const row = {
    title: `Test ${tag} ${++n}`, sector: "Law", material_type: "Other", description: "Test", visibility,
    file_path: path, file_name: "n.txt", file_size: 1, uploader_id: user.id, consent_at: new Date().toISOString(),
  };
  if (university !== undefined) row.university = university;
  const { data, error: err } = await user.db.from("materials").insert(row).select("id, university").single();
  if (err) throw err;
  return data;
}

try {
  const uniA = `Kyungsung University ${tag}`;
  const A = await makeUser("Test A", { university: uniA });
  const B = await makeUser("Test B");
  const C = await makeUser("Test C");

  // ---- University ----
  const a1 = await makeMaterial(A); // no university given → the uploader's
  check("a material without a university gets the uploader's", a1.university === uniA, a1.university);
  const a2 = await makeMaterial(A, { university: `  pusan   national ${tag}  ` });
  check("university spaces are tidied on save", a2.university === `pusan national ${tag}`, a2.university);
  const b1 = await makeMaterial(B, { university: uniA.toLowerCase() }); // same university, other case
  const aPrivate = await makeMaterial(A, { visibility: "private", university: `Secret ${tag}` });

  const list = (await anon.rpc("known_universities", { scope: "public" })).data ?? [];
  const k = list.filter((u) => u.name.toLowerCase() === uniA.toLowerCase());
  check("case variants merged into one entry, most-used spelling", k.length === 1 && k[0].name === uniA, JSON.stringify(k));
  check("…counting both public materials", k[0]?.materials === 2, k[0]?.materials);
  check("a private material's university isn't listed for others", !list.some((u) => u.name === `Secret ${tag}`));
  const mine = (await A.db.rpc("known_universities", { scope: "mine" })).data ?? [];
  check("…but is listed in the uploader's own (My uploads) list", mine.some((u) => u.name === `Secret ${tag}` && u.materials === 1));

  const filtered = await anon.from("materials").select("id").ilike("university", uniA.toLowerCase()).like("title", `Test ${tag}%`);
  check("the filter ignores case", (filtered.data ?? []).length === 2, (filtered.data ?? []).length);
  const wildcard = await anon.from("materials").select("id").ilike("university", `Kyungsung\\%`).like("title", `Test ${tag}%`);
  check("an escaped % is not a wildcard", (wildcard.data ?? []).length === 0);

  // ---- Library ----
  let r = await A.db.from("library_folders").insert({ name: "  Semester   1 " }).select("id, name").single();
  check("folder created, name tidied", !r.error && r.data.name === "Semester 1", r.error?.message ?? r.data.name);
  const sem = r.data.id;
  r = await A.db.from("library_folders").insert({ name: "semester 1" }).select("id");
  check("a duplicate folder name (any case) is refused", r.error?.code === "23505", r.error?.code);
  r = await A.db.from("library_folders").insert({ name: "Week 2", parent_id: sem }).select("id").single();
  check("subfolder created", !r.error, r.error?.message);
  const week = r.data.id;
  r = await A.db.from("library_folders").insert({ name: "Deep", parent_id: week }).select("id");
  check("a third level is refused", r.error?.code === "23514" && /one level deep/.test(r.error.message), r.error?.message);
  r = await A.db.from("library_folders").insert({ name: "   " }).select("id");
  check("an empty folder name is refused", !!r.error, r.error?.message);

  r = await A.db.from("library_items").insert({ material_id: b1.id, folder_id: week }).select("id").single();
  check("save someone else's public material into a subfolder", !r.error, r.error?.message);
  const item = r.data.id;
  r = await A.db.from("library_items").insert({ material_id: b1.id }).select("id");
  check("saving the same material twice is refused", r.error?.code === "23505", r.error?.code);
  r = await A.db.from("library_items").update({ folder_id: null }).eq("id", item).select("folder_id").single();
  check("move to No folder", !r.error && r.data.folder_id === null, r.error?.message);
  r = await A.db.from("library_items").insert({ material_id: aPrivate.id, folder_id: sem }).select("id");
  check("save your own private material", !r.error, r.error?.message);

  // Privacy between users
  r = await C.db.from("library_folders").select("id").eq("id", sem);
  check("another user can't see your folders", (r.data ?? []).length === 0);
  r = await C.db.from("library_items").select("id").eq("id", item);
  check("another user can't see your saved materials", (r.data ?? []).length === 0);
  r = await C.db.from("library_items").insert({ material_id: b1.id, folder_id: sem }).select("id");
  check("another user can't save into your folder", !!r.error, r.error?.code);
  r = await C.db.from("library_items").update({ folder_id: sem }).eq("id", item).select("id");
  check("another user can't move your saved material", (r.data ?? []).length === 0, r.error?.code);
  r = await C.db.from("library_items").insert({ material_id: aPrivate.id }).select("id");
  check("nobody can save a material they can't see", !!r.error, r.error?.code);
  r = await A.db.from("library_folders").update({ owner_id: C.id }).eq("id", sem).select("id");
  check("a folder's owner can't be changed", !!r.error, r.error?.code);

  // A saved material that becomes private for others shows as unavailable.
  await A.db.from("library_items").update({ folder_id: week }).eq("id", item);
  await B.db.from("materials").update({ visibility: "private" }).eq("id", b1.id);
  r = await A.db.from("library_items").select("material_id, material:materials(id, title)").eq("id", item).single();
  check("a material made private shows as unavailable (no content)", !r.error && r.data.material === null, r.error?.message ?? JSON.stringify(r.data.material));

  // Deleting a folder keeps its materials saved.
  r = await A.db.from("library_folders").delete().eq("id", sem).select("id");
  check("folder deleted", !r.error, r.error?.message);
  r = await A.db.from("library_folders").select("id").eq("id", week);
  check("…with its subfolders", (r.data ?? []).length === 0);
  r = await A.db.from("library_items").select("folder_id").eq("id", item).single();
  check("…and its materials stay saved, outside any folder", !r.error && r.data.folder_id === null, r.error?.message);

  // ---- Owner-only bulk actions ----
  r = await A.db.from("materials").update({ visibility: "private" }).in("id", [a1.id, b1.id]).select("id");
  check("bulk visibility only changes your own materials", (r.data ?? []).length === 1 && r.data[0].id === a1.id, JSON.stringify(r.data));
  r = await A.db
    .from("materials")
    .update({ title: `Edited ${tag}`, course: "CS 101", university: `Other ${tag}`, description: "New description" })
    .eq("id", a1.id)
    .select("title, university")
    .single();
  check("the owner can edit details, including the university", !r.error && r.data.title === `Edited ${tag}` && r.data.university === `Other ${tag}`, r.error?.message);
  r = await C.db.from("materials").update({ title: "Hacked" }).eq("id", a2.id).select("id");
  check("others can't edit your details", (r.data ?? []).length === 0);
  r = await A.db.from("materials").update({ moderation_status: "active" }).eq("id", a1.id).select("id");
  check("owners still can't touch the moderation columns", !!r.error, r.error?.code);
} catch (err) {
  error(err);
} finally {
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}

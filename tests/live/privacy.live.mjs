// Saved mind maps are private to their owner (harden_mind_maps.sql), and the
// shared AI results follow their material: two accounts and a logged-out
// visitor, on the real Supabase project.
import { randomUUID } from "node:crypto";
import { anonClient, loadEnv, reporter } from "../support/env.mjs";
import { testData } from "../support/fixtures.mjs";

loadEnv();
const { check, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const anon = anonClient();
const tag = randomUUID().slice(0, 6);
const MAP = { version: 1, test: tag };

async function makeMaterial(user, visibility) {
  const { data, error: err } = await user.db
    .from("materials")
    .insert({
      title: `Privacy test ${tag}`, sector: "Law", material_type: "Lecture", description: "Test", visibility, extracted_text: "",
      file_path: `${user.id}/privacy-${tag}/${randomUUID().slice(0, 6)}.pdf`, file_name: "p.pdf", file_size: 1,
      uploader_id: user.id, consent_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (err) throw err;
  return data.id;
}

try {
  const owner = await makeUser("Mind map owner");
  const other = await makeUser("Other user");
  const pub = await makeMaterial(owner, "public");

  // ---- Saved mind maps (the app saves with an upsert, as the signed-in user) ----
  const save = (user, userId = user.id) => user.db.from("mind_maps").upsert({ material_id: pub, user_id: userId, data: { ...MAP, by: user.name } });
  let r = await save(owner);
  if (r.error?.code === "PGRST205" || r.error?.code === "42P01") {
    check("saved mind maps: the mind_maps table exists", false, "Run supabase/migrations/harden_mind_maps.sql in the SQL Editor");
  } else {
    check("the owner saves their mind map", !r.error, r.error?.message);
    r = await save(other);
    check("another user saves their own map of the same material", !r.error, r.error?.message);

    r = await other.db.from("mind_maps").select("user_id, data").eq("material_id", pub).eq("user_id", owner.id).maybeSingle();
    check("another user can't read the owner's map", !r.error && r.data === null, r.error?.message ?? JSON.stringify(r.data));
    r = await other.db.from("mind_maps").select("user_id").eq("material_id", pub);
    check("…and sees only their own", (r.data ?? []).length === 1 && r.data[0].user_id === other.id, JSON.stringify(r.data));
    r = await owner.db.from("mind_maps").select("user_id, data").eq("material_id", pub);
    check("the owner reads only their own map", (r.data ?? []).length === 1 && r.data[0].data?.by === owner.name, JSON.stringify(r.data));
    r = await anon.from("mind_maps").select("user_id").eq("material_id", pub);
    check("logged out: no saved maps", (r.data ?? []).length === 0, r.error?.code ?? "0 rows");
    r = await save(other, owner.id);
    check("can't save a map in someone else's name", !!r.error, r.error?.code);
    r = await other.db.from("mind_maps").update({ data: { hacked: true } }).eq("user_id", owner.id).select("user_id");
    check("can't change someone else's map", (r.data ?? []).length === 0, r.error?.code ?? "0 rows");
    r = await other.db.from("mind_maps").delete().eq("user_id", owner.id).select("user_id");
    check("can't delete someone else's map", (r.data ?? []).length === 0, r.error?.code ?? "0 rows");
    r = await admin.from("mind_maps").select("data").eq("material_id", pub).eq("user_id", owner.id).single();
    check("…the owner's map is unchanged", r.data?.data?.by === owner.name && !r.data?.data?.hacked, JSON.stringify(r.data));
  }

  // ---- The shared AI results follow their material ----
  const priv = await makeMaterial(owner, "private");
  const hidden = await makeMaterial(owner, "public");
  await admin.from("materials").update({ moderation_status: "hidden" }).eq("id", hidden);
  for (const id of [pub, priv, hidden]) {
    const w = await admin.from("ai_outputs").insert({ material_id: id, tool: "mindmap", options_key: `test-${tag}`, result: MAP, provider: "test", model: "test" });
    if (w.error) throw w.error;
  }
  const sees = async (client, id) => ((await client.from("ai_outputs").select("material_id").eq("material_id", id)).data ?? []).length === 1;
  check("the AI mind map of a public material is shared with other users", await sees(other.db, pub));
  check("…not for someone else's private material", !(await sees(other.db, priv)));
  check("…not for a hidden material", !(await sees(other.db, hidden)));
  check("the uploader still sees their private and hidden materials' results", (await sees(owner.db, priv)) && (await sees(owner.db, hidden)));
  check("logged out: no AI results", !(await sees(anon, pub)));
  await admin.from("materials").update({ moderation_status: "removed" }).eq("id", pub);
  check("removed: the shared result disappears for others", !(await sees(other.db, pub)));
} catch (err) {
  error(err);
} finally {
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}

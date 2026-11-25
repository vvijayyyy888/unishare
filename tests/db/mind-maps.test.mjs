// harden_mind_maps.sql: saved mind maps are private to their owner and admins; the shared
// AI results follow their material's visibility and moderation.
export const title = "Private mind maps (harden_mind_maps.sql)";

const U = {
  owner: "11111111-1111-4111-8111-111111111111",
  other: "22222222-2222-4222-8222-222222222222",
  admin: "33333333-3333-4333-8333-333333333333",
};

export async function run({ db, as, q, migrate, apply, check }) {
  // Like the live project: add_mind_maps.sql never ran, so the table doesn't exist yet.
  await migrate({ through: "migrations/add_browse_search.sql", skip: ["migrations/add_mind_maps.sql"] });
  await apply("migrations/harden_mind_maps.sql");
  await apply("migrations/harden_mind_maps.sql");

  for (const [id, name] of [[U.owner, "Owner"], [U.other, "Other"], [U.admin, "Admin"]]) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.com', $2)", [id, JSON.stringify({ full_name: name })]);
  }
  await db.query("update public.profiles set is_admin = true where id = $1", [U.admin]);
  const material = async (uploader, visibility) =>
    (
      await db.query(
        `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at)
         values ('M', 'Law', 'Lecture', 'x', $1, '', $2, 'f.pdf', 1, $3, now()) returning id`,
        [visibility, `${uploader}/m/${Math.random()}.pdf`, uploader],
      )
    ).rows[0].id;
  const pub = await material(U.owner, "public");
  const priv = await material(U.owner, "private");
  const hidden = await material(U.owner, "public");
  await db.query("update public.materials set moderation_status = 'hidden' where id = $1", [hidden]);

  const save = (who, materialId, userId = who) =>
    as(who, () => q("insert into public.mind_maps (material_id, user_id, data) values ($1, $2, '{\"t\":1}') returning user_id", [materialId, userId]));
  const read = (who, materialId) =>
    as(who, async () => (await q("select user_id from public.mind_maps where material_id = $1 order by user_id", [materialId])).rows.map((x) => x.user_id));

  let r = await save(U.owner, pub);
  check("owner saves a map for their public material", !r.error, r.error?.message);
  r = await save(U.other, pub);
  check("another user saves their own map of the same material", !r.error, r.error?.message);
  check("owner reads only their own map", JSON.stringify(await read(U.owner, pub)) === JSON.stringify([U.owner]));
  check("other user reads only their own map", JSON.stringify(await read(U.other, pub)) === JSON.stringify([U.other]));
  check("admin reads every saved map", (await read(U.admin, pub)).length === 2);
  check("logged out: no maps", (await as("anon", () => q("select 1 from public.mind_maps"))).rows.length === 0);
  r = await save(U.other, pub, U.owner);
  check("can't save a map in someone else's name", !!r.error, r.error?.code);
  r = await save(U.other, priv);
  check("can't save a map for someone else's private material", !!r.error, r.error?.code);
  r = await save(U.other, hidden);
  check("can't save a map for a hidden material (not yours)", !!r.error, r.error?.code);
  r = await save(U.owner, hidden);
  check("owner can still save for their own hidden material", !r.error, r.error?.message);
  r = await as(U.other, () => q("update public.mind_maps set data = '{}' where user_id = $1 returning 1", [U.owner]));
  check("can't change someone else's map", r.rows.length === 0);
  r = await as(U.other, () => q("delete from public.mind_maps where user_id = $1 returning 1", [U.owner]));
  check("can't delete someone else's map", r.rows.length === 0);

  for (const m of [pub, priv, hidden]) {
    await db.query("insert into public.ai_outputs (material_id, tool, options_key, result, provider, model) values ($1, 'mindmap', 'k', '{}', 'gemini', 'x')", [m]);
  }
  const outputs = (who) => as(who, async () => (await q("select material_id from public.ai_outputs")).rows.map((x) => x.material_id));
  check("shared AI result of a public material: visible to others", (await outputs(U.other)).includes(pub));
  check("AI results of private and hidden materials: not for others", !(await outputs(U.other)).some((id) => id === priv || id === hidden));
  check("…the owner sees all three", (await outputs(U.owner)).length === 3);
  check("…admins too", (await outputs(U.admin)).length === 3);
  check("logged out: no AI results", (await as("anon", () => q("select 1 from public.ai_outputs"))).rows.length === 0);

  // Running the old add_mind_maps.sql again must not reopen other people's maps.
  await apply("migrations/add_mind_maps.sql");
  check("after re-running add_mind_maps.sql, others still can't read a map", JSON.stringify(await read(U.other, pub)) === JSON.stringify([U.other]));
}

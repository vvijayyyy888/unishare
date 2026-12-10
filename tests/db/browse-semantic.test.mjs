// add_browse_semantic.sql: one embedding per material for Browse's meaning search. It returns only what Browse
// would show (public and active, whoever asks), keeps to Browse's filters, only the server writes embeddings,
// and they go away with their material. The vectors here are hand-made: no embedding model is involved.
export const title = "Browse meaning search: access, filters and cascade (add_browse_semantic.sql)";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PROF = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ADMIN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

/** A 768-number vector pointing along axis 0, turned toward axis 1 by `away` (0: the same as the search). */
const vec = (away = 0, axis = 1) => {
  const v = new Array(768).fill(0);
  v[0] = 1;
  v[axis] = away;
  return `[${v.join(",")}]`;
};
const QUERY = vec(0);
const FAR = `[${new Array(768).fill(0).map((_, i) => (i === 500 ? 1 : 0)).join(",")}]`;

export async function run({ db, as, q, migrate, apply, check }) {
  await migrate();
  const rerun = async (file) => {
    try {
      await apply(file);
      return null;
    } catch (err) {
      return err.message;
    }
  };
  let problem = await rerun("migrations/add_browse_semantic.sql");
  check("the migration is safe to run a second time", problem === null, problem);

  for (const [id, email] of [[A, "a@example.com"], [B, "b@example.com"], [PROF, "p@example.com"], [ADMIN, "admin@example.com"]]) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, JSON.stringify({ full_name: email })]);
  }
  await db.query("update public.profiles set is_admin = true where id = $1", [ADMIN]);
  await db.query("update public.profiles set role = 'professor' where id = $1", [PROF]);

  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const KS = (await one("select id from public.universities where name_ko = '경성대학교'")).id;
  const PNU = (await one("select id from public.universities where name_ko = '부산대학교'")).id;
  const course = async (uni, code, name) => (await one("insert into public.courses (university_id, code, name) values ($1, $2, $3) returning id", [uni, code, name])).id;
  const CS = await course(KS, "CS201", "Data Structures");
  const ECON = await course(PNU, "ECON101", "Microeconomics");

  let n = 0;
  const material = async (name, f = {}, vector = vec(0.1)) => {
    const { id } = await one(
      `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at,
                                     course_id, university_id, professor_name, academic_year, term, language)
       values ($1, $2, $3, 'x', $4, 'text', $5, 'f.pdf', 1, $6, now(), $7, $8, $9, $10, $11, $12) returning id`,
      [name, f.sector ?? "Law", f.type ?? "Lecture", f.visibility ?? "public", `${f.by ?? A}/s/${++n}.pdf`, f.by ?? A,
       f.course ?? null, f.university ?? null, f.professor ?? null, f.year ?? null, f.term ?? null, f.language ?? "en"],
    );
    if (f.moderation) await db.query("update public.materials set moderation_status = $2 where id = $1", [id, f.moderation]);
    if (f.daysAgo) await db.query("update public.materials set created_at = now() - ($2 || ' days')::interval where id = $1", [id, String(f.daysAgo)]);
    const saved = await as("service", () => q("insert into public.material_embeddings (material_id, embedding, source_hash) values ($1, $2::extensions.vector, 'h')", [id, vector]));
    if (saved.error) throw new Error(saved.error.message);
    return id;
  };

  const cs = await material("Stacks", { course: CS, university: KS, professor: "Kim Minsu", year: 2025, term: "fall", sector: "Computer Science" }, vec(0.1));
  const econ = await material("Markets", { by: B, course: ECON, university: PNU, professor: "Lee Jiwon", year: 2026, term: "spring", type: "Questions", language: "ko" }, vec(0.3));
  const byProf = await material("Handout", { by: PROF, daysAgo: 20 }, vec(0.5));
  const priv = await material("Private notes", { visibility: "private" }, vec(0));
  const hidden = await material("Hidden notes", { moderation: "hidden" }, vec(0));
  const removed = await material("Removed notes", { moderation: "removed" }, vec(0));
  const far = await material("Unrelated", { by: B }, FAR);

  const search = async (who, args = {}, vector = QUERY) => {
    const names = Object.keys(args);
    const r = await as(who, () =>
      q(`select material_id, similarity from public.search_materials_semantic(p_query_embedding => $1::extensions.vector${names.map((k, i) => `, ${k} => $${i + 2}`).join("")})`, [
        vector,
        ...names.map((k) => args[k]),
      ]),
    );
    if (r.error) return r.error.message;
    return r.rows.map((x) => x.material_id);
  };
  const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
  const listed = [cs, econ, byProf];

  // ---- Only what Browse shows, closest first ----
  let got = await search("anon");
  check("logged out: the public, active matches, closest first", same(got, listed), got);
  check("another user sees the same", same(await search(B), listed));
  got = await search(A);
  check("the owner doesn't get their own private or hidden materials", same(got, listed), got);
  got = await search(ADMIN);
  check("not even an admin gets private, hidden or removed ones", same(got, listed) && ![priv, hidden, removed].some((id) => got.includes(id)), got);
  check("Browse leaves out your own", same(await search(A, { p_except_mine: true }), [econ, byProf]));

  // ---- Filters ----
  const filters = [
    ["university", { p_university: PNU }, [econ]],
    ["course", { p_course: CS }, [cs]],
    ["professor, ignoring case and spaces", { p_professor: " kim  MINSU " }, [cs]],
    ["year", { p_year: 2026 }, [econ]],
    ["term", { p_term: "fall" }, [cs]],
    ["type", { p_type: "Questions" }, [econ]],
    ["language", { p_language: "ko" }, [econ]],
    ["sector", { p_sector: "Computer Science" }, [cs]],
    ["uploader role", { p_role: "professor" }, [byProf]],
    ["upload date", { p_since: new Date(Date.now() - 7 * 86_400_000).toISOString() }, [cs, econ]],
    ["two together", { p_university: KS, p_year: 2026 }, []],
  ];
  for (const [name, args, want] of filters) {
    got = await search(B, args);
    check(`filter: ${name}`, same(got, want), got);
  }
  check("the number asked for is respected", same(await search(B, { p_match_count: 1 }), [cs]));

  // ---- How close counts ----
  check("something unrelated is left out", !(await search(B)).includes(far));
  const setting = await db.query("select value from public.app_settings where key = 'semantic_min_similarity_percent'");
  check("the floor is a setting (55%)", setting.rows[0]?.value === 55);
  await db.query("update public.app_settings set value = 0 where key = 'semantic_min_similarity_percent'");
  check("…and changing it takes effect", (await search(B)).includes(far));
  await db.query("update public.app_settings set value = 55 where key = 'semantic_min_similarity_percent'");

  // ---- Who can read and write the embeddings ----
  const seen = await as(B, () => q("select material_id from public.material_embeddings"));
  const ids = seen.rows.map((r) => r.material_id);
  check("selecting the table directly shows only readable materials' rows", ids.includes(cs) && ![priv, hidden, removed].some((id) => ids.includes(id)), seen.error?.message ?? ids.length);
  const denied = async (name, sql, params, who = A) => {
    const r = await as(who, () => q(sql, params));
    check(name, r.error?.code === "42501", r.error?.code ?? "allowed");
  };
  await denied("a user can't add an embedding", "insert into public.material_embeddings (material_id, embedding, source_hash) values ($1, $2::extensions.vector, 'x')", [cs, QUERY]);
  await denied("…or change one, even of their own material", "update public.material_embeddings set source_hash = 'x' where material_id = $1", [cs]);
  await denied("…or delete one", "delete from public.material_embeddings where material_id = $1", [cs]);
  await denied("logged out can't either", "delete from public.material_embeddings where material_id = $1", [cs], "anon");

  // ---- Changes to the material ----
  await db.query("update public.materials set visibility = 'private' where id = $1", [cs]);
  check("a material made private drops out at once", !(await search(B)).includes(cs));
  await db.query("update public.materials set moderation_status = 'hidden' where id = $1", [econ]);
  check("…and so does one a moderator hides", !(await search(B)).includes(econ));
  const count = async (id) => (await db.query("select count(*)::int as n from public.material_embeddings where material_id = $1", [id])).rows[0].n;
  await db.query("delete from public.materials where id = $1", [byProf]);
  check("deleting a material deletes its embedding", (await count(byProf)) === 0 && (await count(cs)) === 1);

  // ---- Rollback, and the order of migrations ----
  problem = await rerun("maintenance/rollback_browse_semantic.sql");
  check("the rollback script runs", problem === null, problem);
  const left = await one(
    `select to_regclass('public.material_embeddings') as embeddings, to_regprocedure('public.semantic_min_similarity()') as floor,
            to_regclass('public.material_chunks') as chunks,
            (select count(*)::int from public.app_settings where key = 'semantic_min_similarity_percent') as setting,
            (select count(*)::int from public.materials) as materials`,
  );
  check("…removing only what the migration added", left.embeddings === null && left.floor === null && left.setting === 0 && left.chunks !== null && left.materials > 0);
  await apply("maintenance/rollback_tutor_retrieval.sql");
  problem = await rerun("migrations/add_browse_semantic.sql");
  check("without the tutor migration it says to run that first", /add_tutor_retrieval\.sql first/.test(problem ?? ""), problem);
  await apply("migrations/add_tutor_retrieval.sql");
  problem = await rerun("migrations/add_browse_semantic.sql");
  check("…and applies after it", problem === null, problem);
}

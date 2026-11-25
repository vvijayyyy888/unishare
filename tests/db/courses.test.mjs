// add_courses.sql: universities, courses, My courses, course fields on materials, and the backfill of older data.

const U = {
  u1: "11111111-1111-4111-8111-111111111111",
  u2: "22222222-2222-4222-8222-222222222222",
  u3: "33333333-3333-4333-8333-333333333333",
  admin: "44444444-4444-4444-8444-444444444444",
};
const KO_TEXT = "자료구조는 데이터를 효율적으로 저장하고 관리하는 방법을 배우는 과목입니다. 배열, 연결 리스트, 스택, 큐, 트리, 그래프를 다룹니다.";
const EN_TEXT = "Data structures is the study of how to store and organise data efficiently: arrays, linked lists, stacks, queues, trees and graphs.";

async function q(db, sql, params) {
  try {
    return { rows: (await db.query(sql, params)).rows, error: null };
  } catch (e) {
    return { rows: [], error: { code: e.code, message: e.message } };
  }
}

// Old data, made before the migration (with the old triggers).
async function seedOldData(db) {
  const user = (id, email, meta) =>
    db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, JSON.stringify(meta)]);
  await user(U.u1, "u1@example.com", { full_name: "User One", university: "Kyungsung University" });
  await user(U.u2, "u2@example.com", { full_name: "User Two", university: "경성대" });
  await user(U.u3, "u3@example.com", { full_name: "User Three", university: "Some Unknown College" });
  await user(U.admin, "admin@example.com", { full_name: "Admin" });
  const material = (title, uploader, university, text, visibility = "public") =>
    db.query(
      `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at, university)
       values ($1, 'Computer Science', 'Lecture', 'Test', $2, $3, $4, 'f.pdf', 1, $5, now(), $6)`,
      [title, visibility, text, `${uploader}/x/${title}.pdf`, uploader, university],
    );
  await material("old-en", U.u1, null, EN_TEXT);
  await material("old-ko", U.u2, null, KO_TEXT);
  await material("old-unknown", U.u3, null, EN_TEXT);
}

export const title = "Universities, courses and My courses (add_courses.sql)";

export async function run({ db, as, migrate, apply, check }) {
  // Older data first, then the migration (twice: it must be safe to run again).
  await migrate({ through: "migrations/add_library.sql" });
  await seedOldData(db);
  await apply("migrations/add_courses.sql");
  await apply("migrations/add_courses.sql");

  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const uniId = async (nameKo) => (await one("select id from public.universities where name_ko = $1", [nameKo]))?.id;
  const ks = await uniId("경성대학교");
  const snu = await uniId("서울대학교");

  // ---- Seed and backfill ----
  const counts = await one("select count(*) filter (where verified)::int as v, count(*) filter (where not verified)::int as u from public.universities");
  check("203 official universities seeded", counts.v === 203, JSON.stringify(counts));
  check("an unlisted profile university was added, unverified", counts.u === 1, counts.u);
  const p = Object.fromEntries((await db.query("select id, university, university_id from public.profiles")).rows.map((r) => [r.id, r]));
  check("profile 'Kyungsung University' linked", p[U.u1].university_id === ks && p[U.u1].university === "Kyungsung University", JSON.stringify(p[U.u1]));
  check("profile '경성대' linked to 경성대학교, shown in English", p[U.u2].university_id === ks && p[U.u2].university === "Kyungsung University", JSON.stringify(p[U.u2]));
  const unknown = await one("select id, verified from public.universities where name = 'Some Unknown College'");
  check("profile with an unlisted name linked to the new entry", p[U.u3].university_id === unknown?.id && unknown?.verified === false);
  check("profile without a university stays empty", p[U.admin].university_id === null);
  const m = Object.fromEntries((await db.query("select title, university, university_id, language from public.materials")).rows.map((r) => [r.title, r]));
  check("old materials linked (from the uploader's university)", m["old-en"].university_id === ks && m["old-ko"].university_id === ks && m["old-unknown"].university_id === unknown?.id);
  check("old materials' language detected (en / ko)", m["old-en"].language === "en" && m["old-ko"].language === "ko", `${m["old-en"].language} ${m["old-ko"].language}`);

  // ---- University search ----
  const search = async (text, who = "anon") =>
    as(who, async () => (await q(db, "select name, name_ko, verified, materials from public.search_universities($1, 5)", [text])).rows);
  const first = async (text) => (await search(text))[0]?.name_ko ?? null;
  check("'경성' → 경성대학교 first", (await first("경성")) === "경성대학교", await first("경성"));
  check("'kyungsung' → 경성대학교", (await first("kyungsung")) === "경성대학교");
  check("typo 'kyungsong univ' → 경성대학교", (await first("kyungsong univ")) === "경성대학교", await first("kyungsong univ"));
  check("'KAIST' → 한국과학기술원", (await first("KAIST")) === "한국과학기술원");
  check("'카이스트' → 한국과학기술원", (await first("카이스트")) === "한국과학기술원");
  check("'연대' → 연세대학교", (await first("연대")) === "연세대학교", await first("연대"));
  check("'고려대 세종' → 고려대학교 세종캠퍼스", (await first("고려대 세종")) === "고려대학교 세종캠퍼스", await first("고려대 세종"));
  check("'seoul national' → 서울대학교 first", (await first("seoul national")) === "서울대학교", await first("seoul national"));
  check("former name '안동대' → 국립경국대학교", (await first("안동대")) === "국립경국대학교", await first("안동대"));
  check("'Dong-eui' and 'dongeui' both → 동의대학교", (await first("Dong-eui")) === "동의대학교" && (await first("dongeui")) === "동의대학교");
  const empty = await search("");
  check("empty query lists universities with materials first", empty[0]?.name_ko === "경성대학교" && empty[0]?.materials === 2, JSON.stringify(empty[0]));
  check("nonsense finds nothing", (await search("zzqx")).length === 0, JSON.stringify(await search("zzqx")));
  check("unverified universities are found too", (await search("some unknown"))[0]?.verified === false);

  // ---- Adding universities ----
  let r = await as(U.u1, () => q(db, "insert into public.universities (name, name_ko) values ('Test University A', null) returning verified, created_by"));
  check("a user can add a university (unverified, theirs)", !r.error && r.rows[0].verified === false && r.rows[0].created_by === U.u1, r.error?.message);
  r = await as(U.u1, () => q(db, "insert into public.universities (name) values ('경성대학교')"));
  check("adding an existing one (Korean name) is refused as a duplicate", r.error?.code === "23505", r.error?.code);
  r = await as(U.u1, () => q(db, "insert into public.universities (name) values ('kyungsung  university')"));
  check("…and by English name ignoring case and spaces", r.error?.code === "23505", r.error?.code);
  r = await as(U.u1, () => q(db, "insert into public.universities (name, verified) values ('Sneaky Uni', true)"));
  check("users can't mark a university verified", !!r.error, r.error?.code);
  r = await as("anon", () => q(db, "insert into public.universities (name) values ('Anon Uni')"));
  check("logged-out visitors can't add universities", !!r.error, r.error?.code);
  for (const n of ["B", "C", "D", "E"]) await as(U.u1, () => q(db, `insert into public.universities (name) values ('Test University ${n}')`));
  r = await as(U.u1, () => q(db, "insert into public.universities (name) values ('Test University F')"));
  check("at most 5 new universities a day", r.error?.code === "23514", r.error?.message);
  r = await as(U.u1, () => q(db, "update public.universities set name = 'Hacked' where id = $1 returning id", [ks]));
  check("users can't rename universities", r.rows.length === 0, r.error?.code ?? "0 rows");

  // ---- Courses ----
  const addCourse = (who, uni, code, name, nameKo) =>
    as(who, () => q(db, "insert into public.courses (university_id, code, name, name_ko) values ($1, $2, $3, $4) returning id, code, name, name_ko", [uni, code, name, nameKo]));
  r = await addCourse(U.u1, ks, " cs201 ", "  Data   Structures ", "자료구조");
  check("course added, code and name tidied", !r.error && r.rows[0].code === "CS201" && r.rows[0].name === "Data Structures", r.error?.message ?? JSON.stringify(r.rows[0]));
  const cs201 = r.rows[0]?.id;
  r = await addCourse(U.u2, ks, "CS-201", "Something else", null);
  check("same code (ignoring case/punctuation) at the same university refused", r.error?.code === "23505", r.error?.code);
  r = await addCourse(U.u2, snu, "CS201", "Data Structures", null);
  check("same code at another university is fine", !r.error, r.error?.message);
  const snuCs = r.rows[0]?.id;
  r = await addCourse(U.u2, ks, null, "Operating Systems", null);
  check("course without a code", !r.error, r.error?.message);
  r = await addCourse(U.u2, ks, null, "operating systems", null);
  check("duplicate name without a code refused", r.error?.code === "23505", r.error?.code);
  r = await addCourse(U.u2, ks, null, "운영체제", null);
  check("Korean-only course name is also its Korean name", !r.error && r.rows[0].name_ko === "운영체제", r.error?.message ?? JSON.stringify(r.rows[0]));
  r = await addCourse(U.u2, ks, null, "Operating systems (KO)", "운영 체제");
  check("…and a duplicate Korean name (no code) is refused", r.error?.code === "23505", r.error?.code);
  r = await as("anon", () => q(db, "insert into public.courses (university_id, name) values ($1, 'Anon')", [ks]));
  check("logged-out visitors can't add courses", !!r.error, r.error?.code);
  r = await as(U.u2, () => q(db, "update public.courses set name = 'Hacked' where id = $1 returning id", [cs201]));
  check("users can't change courses", r.rows.length === 0, r.error?.code ?? "0 rows");
  r = await as(U.u2, () => q(db, "delete from public.courses where id = $1 returning id", [cs201]));
  check("users can't delete courses", r.rows.length === 0, r.error?.code ?? "0 rows");

  const courseSearch = async (uni, text) =>
    as("anon", async () => (await q(db, "select code, name, name_ko from public.search_courses($1, $2, 5)", [uni, text])).rows);
  const top = async (text) => {
    const rows = await courseSearch(ks, text);
    return rows[0] ? `${rows[0].code ?? "-"} ${rows[0].name}` : null;
  };
  check("'cs201' → CS201", (await top("cs201")) === "CS201 Data Structures", await top("cs201"));
  check("'cs 2' (partial code) → CS201", (await top("cs 2")) === "CS201 Data Structures", await top("cs 2"));
  check("'data str' → Data Structures", (await top("data str")) === "CS201 Data Structures");
  check("'자료' (Korean) → Data Structures", (await top("자료")) === "CS201 Data Structures", await top("자료"));
  check("typo 'opperating systms' → Operating Systems", (await top("opperating systms")) === "- Operating Systems", await top("opperating systms"));
  check("only the chosen university's courses", (await courseSearch(snu, "operating")).length === 0);
  check("'CS201 data' (code + word) → CS201", (await top("CS201 data")) === "CS201 Data Structures", await top("CS201 data"));
  check("'structures data' (any word order) → Data Structures", (await top("structures data")) === "CS201 Data Structures", await top("structures data"));
  check("'세종 고려대' (any word order) → 고려대학교 세종캠퍼스", (await first("세종 고려대")) === "고려대학교 세종캠퍼스", await first("세종 고려대"));
  check("'고려대' alone → 고려대학교 before its Sejong campus", (await first("고려대")) === "고려대학교", await first("고려대"));

  // ---- Materials ----
  await db.query("update public.profiles set is_admin = true where id = $1", [U.admin]);
  const insertMaterial = (who, fields) =>
    as(who, () =>
      q(
        db,
        `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at,
                                       university_id, course_id, professor_name, academic_year, term, language, university)
         values ($1, 'Computer Science', 'Lecture', 'Test', $2, $3, $4, 'f.pdf', 1, $5, now(), $6, $7, $8, $9, $10, $11, $12)
         returning id, university, university_id, course, professor_name, academic_year, term, language`,
        [fields.title, fields.visibility ?? "public", fields.text ?? EN_TEXT, `${who}/y/${fields.title}.pdf`, who, fields.universityId ?? null, fields.courseId ?? null,
         fields.professor ?? null, fields.year ?? null, fields.term ?? null, fields.language ?? null, fields.university ?? null],
      ),
    );
  r = await insertMaterial(U.u1, { title: "m1", courseId: cs201, universityId: snu, professor: "  Prof.  Kim   Minsu ", year: 2026, term: "spring", text: KO_TEXT });
  let row = r.rows[0];
  check("material with a course: saved", !r.error, r.error?.message);
  check("…university follows the course (not the one sent)", row?.university_id === ks && row?.university === "Kyungsung University", JSON.stringify(row));
  check("…course text shows the course", row?.course === "CS201 · Data Structures (자료구조)", row?.course);
  check("…professor title dropped, spaces tidied", row?.professor_name === "Kim Minsu", row?.professor_name);
  check("…year, term kept; Korean text → 'ko'", row?.academic_year === 2026 && row?.term === "spring" && row?.language === "ko", JSON.stringify(row));
  const m1 = row?.id;
  r = await insertMaterial(U.u1, { title: "m2", text: `${KO_TEXT} ${EN_TEXT} ${EN_TEXT}` });
  check("no university given → the uploader's; mixed text → 'mixed'", r.rows[0]?.university_id === ks && r.rows[0]?.language === "mixed", JSON.stringify(r.rows[0]) + (r.error?.message ?? ""));
  r = await insertMaterial(U.u1, { title: "m3", university: "서울대", text: KO_TEXT, language: "en" });
  check("university typed as text (older app) is linked: '서울대' → SNU", r.rows[0]?.university_id === snu && r.rows[0]?.university === "Seoul National University", JSON.stringify(r.rows[0]) + (r.error?.message ?? ""));
  check("a language the uploader chose is kept", r.rows[0]?.language === "en");
  r = await insertMaterial(U.u1, { title: "m4", term: "autumn" });
  check("unknown term refused", r.error?.code === "23514", r.error?.code);
  r = await insertMaterial(U.u1, { title: "m5", year: 1900 });
  check("impossible year refused", r.error?.code === "23514", r.error?.code);
  r = await insertMaterial(U.u1, { title: "m6", text: "x" });
  check("too little text: language left empty", !r.error && r.rows[0]?.language === null, JSON.stringify(r.rows[0]) + (r.error?.message ?? ""));

  r = await as(U.u1, () => q(db, "update public.materials set course_id = null where id = $1 returning course, university_id", [m1]));
  check("course removed → course text cleared, university kept", !r.error && r.rows[0]?.course === null && r.rows[0]?.university_id === ks, r.error?.message ?? JSON.stringify(r.rows[0]));
  r = await as(U.u1, () => q(db, "update public.materials set course_id = $2 where id = $1 returning course, university", [m1, snuCs]));
  check("course changed to one at another university → university follows", r.rows[0]?.university === "Seoul National University" && r.rows[0]?.course === "CS201 · Data Structures", JSON.stringify(r.rows[0]) + (r.error?.message ?? ""));
  r = await as(U.u2, () => q(db, "update public.materials set course_id = null where id = $1 returning id", [m1]));
  check("others can't change your material's course", r.rows.length === 0);
  r = await as(U.u1, () => q(db, "update public.materials set course = 'Old free text', title = 'Legacy' where title = 'old-en' returning course, university_id", []));
  check("old free-text course still editable (no course link)", !r.error && r.rows[0]?.course === "Old free text", r.error?.message ?? JSON.stringify(r.rows[0]));

  // ---- Professors ----
  await insertMaterial(U.u2, { title: "p1", courseId: cs201, professor: "kim  minsu" });
  await insertMaterial(U.u2, { title: "p3", courseId: cs201, professor: "Secret Person", visibility: "private" });
  await as(U.u1, () => q(db, "update public.materials set course_id = $2 where id = $1", [m1, cs201]));
  const profs = async (who) => as(who, async () => (await q(db, "select name, materials from public.course_professors($1)", [cs201])).rows);
  const seen3 = await profs(U.u3);
  check("professors: one entry per person; on a tie the capitalised spelling", seen3.length === 1 && seen3[0].name === "Kim Minsu" && seen3[0].materials === 2, JSON.stringify(seen3));
  await insertMaterial(U.u2, { title: "p2", courseId: cs201, professor: "kim minsu 교수님" });
  const seen3b = await profs(U.u3);
  check("professors: the most-used spelling wins", seen3b.length === 1 && seen3b[0].name === "kim minsu" && seen3b[0].materials === 3, JSON.stringify(seen3b));
  check("a private material's professor isn't shown to others", !seen3.some((x) => x.name === "Secret Person"));
  const seen2 = await profs(U.u2);
  check("…but is shown to its uploader", seen2.some((x) => x.name === "Secret Person"));

  // ---- My courses ----
  r = await as(U.u1, () => q(db, "insert into public.profile_courses (course_id) values ($1) returning user_id", [cs201]));
  check("save a course to My courses", !r.error && r.rows[0]?.user_id === U.u1, r.error?.message);
  r = await as(U.u1, () => q(db, "insert into public.profile_courses (course_id) values ($1)", [cs201]));
  check("saving it twice is refused", r.error?.code === "23505", r.error?.code);
  r = await as(U.u2, () => q(db, "select * from public.profile_courses"));
  check("others can't see your courses", r.rows.length === 0);
  r = await as(U.u2, () => q(db, "insert into public.profile_courses (user_id, course_id) values ($1, $2)", [U.u1, snuCs]));
  check("others can't add to your courses", !!r.error, r.error?.code);
  r = await as(U.u2, () => q(db, "delete from public.profile_courses where user_id = $1 returning course_id", [U.u1]));
  check("others can't remove your courses", r.rows.length === 0);
  r = await as(U.u1, () => q(db, "delete from public.profile_courses where course_id = $1 returning course_id", [cs201]));
  check("remove your own course", r.rows.length === 1);

  // ---- Admin tidy-up ----
  r = await as(U.admin, () => q(db, "update public.courses set name = 'Data Structures I' where id = $1 returning id", [cs201]));
  check("admins can rename a course", r.rows.length === 1, r.error?.message);
  const renamed = await one("select course from public.materials where id = $1", [m1]);
  check("…and its materials show the new name", renamed.course === "CS201 · Data Structures I (자료구조)", renamed.course);
  r = await as(U.admin, () => q(db, "update public.universities set verified = true, name = 'Some Unknown University' where name = 'Some Unknown College' returning id"));
  check("admins can verify and rename a university", r.rows.length === 1, r.error?.message);
  const relabeled = await one("select university from public.materials where title = 'old-unknown'");
  const relabeledProfile = await one("select university from public.profiles where id = $1", [U.u3]);
  check("…its materials and profiles show the new name", relabeled.university === "Some Unknown University" && relabeledProfile.university === "Some Unknown University", `${relabeled.university} / ${relabeledProfile.university}`);
  r = await as(U.admin, () => q(db, "delete from public.universities where id = $1", [ks]));
  check("a university with courses can't be deleted", !!r.error, r.error?.code);

  // ---- Profiles ----
  r = await as(U.u3, () => q(db, "update public.profiles set university_id = $2 where id = $1 returning university", [U.u3, snu]));
  check("profile: pick a university by id → name shown", r.rows[0]?.university === "Seoul National University", r.error?.message ?? JSON.stringify(r.rows[0]));
  r = await as(U.u3, () => q(db, "update public.profiles set university = 'korea university' where id = $1 returning university, university_id", [U.u3]));
  check("profile: older app typing a name → linked", r.rows[0]?.university === "Korea University" && r.rows[0]?.university_id === (await uniId("고려대학교")), JSON.stringify(r.rows[0]) + (r.error?.message ?? ""));
  r = await as(U.u3, () => q(db, "select university_id from public.profiles where id = $1", [U.u1]));
  check("profiles' university_id is readable", r.rows[0]?.university_id === ks, r.error?.message);

  // ---- Sign-up ----
  const signup = async (id, meta) => {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.com', $2)", [id, JSON.stringify(meta)]);
    return one("select university, university_id from public.profiles where id = $1", [id]);
  };
  let s = await signup("55555555-5555-4555-8555-555555555555", { full_name: "S1", university_id: snu, university: "Seoul National University" });
  check("sign-up with a university from the list", s.university_id === snu && s.university === "Seoul National University", JSON.stringify(s));
  s = await signup("66666666-6666-4666-8666-666666666666", { full_name: "S2", university: "부산대" });
  check("sign-up typing '부산대' → 부산대학교", s.university_id === (await uniId("부산대학교")), JSON.stringify(s));
  s = await signup("77777777-7777-4777-8777-777777777777", { full_name: "S3", university: "Brand New Institute" });
  const added = await one("select verified, created_by from public.universities where id = $1", [s.university_id]);
  check("sign-up with an unlisted university adds it (unverified)", s.university === "Brand New Institute" && added?.verified === false, JSON.stringify(s));
  s = await signup("88888888-8888-4888-8888-888888888888", { full_name: "S4", university_id: "not-a-uuid" });
  check("sign-up with a bad university_id still works", s && s.university_id === null, JSON.stringify(s));

  // ---- Language detection ----
  const lang = async (text) => (await one("select public.detect_language($1) as l", [text])).l;
  check("detect: English", (await lang(EN_TEXT)) === "en");
  check("detect: Korean with some English terms", (await lang(`${KO_TEXT} (Stack, Queue, Tree)`)) === "ko", await lang(`${KO_TEXT} (Stack, Queue, Tree)`));
  check("detect: Japanese → other", (await lang("データ構造は、データを効率的に保存し管理する方法を学ぶ科目です。配列、連結リスト、スタック、キュー、木、グラフを扱います。")) === "other");
  check("detect: too short → null", (await lang("hello")) === null);

  // ---- Helpers ----
  const key = async (t) => (await one("select public.text_key($1) as k", [t])).k;
  check("text_key: CS-201 = cs 201", (await key("CS-201")) === (await key("cs 201")) && (await key("cs 201")) === "cs201");
  check("text_key: C++ ≠ C", (await key("C++")) !== (await key("C")), `${await key("C++")} ${await key("C")}`);
  check("text_key: 경성 대학교 = 경성대학교", (await key("경성 대학교")) === "경성대학교");

}

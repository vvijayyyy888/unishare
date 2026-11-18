// add_browse_search.sql: the search key, suggestions, the Course and Professor filters, related courses.
const U = {
  u1: "11111111-1111-4111-8111-111111111111",
  u2: "22222222-2222-4222-8222-222222222222",
  u3: "33333333-3333-4333-8333-333333333333",
};
const KO = "자료구조는 데이터를 효율적으로 저장하고 관리하는 방법을 배우는 과목입니다. 배열, 스택, 큐를 다룹니다.";
const EN = "Lecture notes about stacks, queues and linked lists, with worked examples for the exam.";

async function q(db, sql, params) {
  try {
    return { rows: (await db.query(sql, params)).rows, error: null };
  } catch (e) {
    return { rows: [], error: { code: e.code, message: e.message } };
  }
}

export const title = 'Browse search and filters (add_browse_search.sql)';

export async function run({ db, as, migrate, apply, check }) {
  await migrate({ through: "migrations/add_courses.sql" });
  await apply("migrations/add_browse_search.sql");
  await apply("migrations/add_browse_search.sql");

  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const uni = async (ko) => (await one("select id from public.universities where name_ko = $1", [ko])).id;
  const KS = await uni("경성대학교");
  const PNU = await uni("부산대학교");
  const SNU = await uni("서울대학교");
  for (const [id, meta] of [[U.u1, { full_name: "One", university_id: KS }], [U.u2, { full_name: "Two", university_id: PNU }], [U.u3, { full_name: "Three" }]]) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.com', $2)", [id, JSON.stringify(meta)]);
  }
  const course = async (uniId, code, name, nameKo) =>
    (await one("insert into public.courses (university_id, code, name, name_ko) values ($1, $2, $3, $4) returning id", [uniId, code, name, nameKo])).id;
  const cs201 = await course(KS, "CS201", "Data Structures", "자료구조");
  const os = await course(KS, null, "Operating Systems", "운영체제");
  const pnuDs = await course(PNU, null, "Data Structures", null);
  const snuDs = await course(SNU, null, "자료구조", null);
  let n = 0;
  const material = async (uploader, f) =>
    (
      await one(
        `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at,
                                       course_id, university_id, professor_name, academic_year, term)
         values ($1, 'Computer Science', $2, $3, $4, $5, $6, 'f.pdf', 1, $7, now(), $8, $9, $10, $11, $12) returning id, search_key`,
        [f.title, f.type ?? "Lecture", f.description ?? "Notes", f.visibility ?? "public", f.text ?? EN, `${uploader}/b/${++n}.pdf`, uploader,
         f.course ?? null, f.university ?? null, f.professor ?? null, f.year ?? null, f.term ?? null],
      )
    );
  const m1 = await material(U.u1, { title: "Week 3 — Stacks and Queues", course: cs201, professor: "Kim Minsu", year: 2025, term: "fall", text: KO });
  await material(U.u2, { title: "Midterm review", course: cs201, professor: "kim minsu", year: 2026, term: "spring" });
  await material(U.u2, { title: "Process scheduling 정리", course: os, professor: "Lee Jiwon", year: 2026, term: "spring" });
  await material(U.u2, { title: "Linked lists", course: pnuDs, professor: "Park Sora", year: 2025, term: "fall" });
  await material(U.u1, { title: "Private notes", course: cs201, professor: "Secret Prof", visibility: "private" });
  await material(U.u3, { title: "Study tips", university: KS, description: "How to prepare for exams", type: "Other" });

  // ---- search_key ----
  check("search_key: title, course, professor, description as keys", m1.search_key.includes("|week3stacksandqueues|") && m1.search_key.includes("cs201datastructures자료구조") && m1.search_key.includes("|kimminsu|"), m1.search_key);
  const like = async (...words) => {
    const where = words.map((_, i) => `search_key like '%' || $${i + 1} || '%'`).join(" and ");
    return (await db.query(`select title from public.materials where visibility = 'public' and ${where} order by title`, words)).rows.map((r) => r.title);
  };
  check("search: Korean course name '자료' finds both CS201 materials", JSON.stringify(await like("자료")) === JSON.stringify(["Midterm review", "Week 3 — Stacks and Queues"]), JSON.stringify(await like("자료")));
  check("search: words in any order, across fields ('kim' + 'midterm')", JSON.stringify(await like("kim", "midterm")) === JSON.stringify(["Midterm review"]));
  check("search: code with a space ('cs 201' → cs201)", (await like("cs201")).length === 2);
  check("search: description too ('exams')", JSON.stringify(await like("exams")) === JSON.stringify(["Study tips"]));
  check("search: mixed Korean + English ('scheduling 정리')", JSON.stringify(await like("scheduling", "정리")) === JSON.stringify(["Process scheduling 정리"]));
  await db.query("update public.materials set title = 'Week 3 — Stacks, Queues' where id = $1", [m1.id]);
  check("search_key follows edits", (await one("select search_key from public.materials where id = $1", [m1.id])).search_key.includes("|week3stacksqueues|"));

  // ---- Suggestions ----
  const suggest = async (who, text, uniId = null, exceptMine = false) =>
    as(who, async () => (await q(db, "select * from public.browse_suggestions($1, $2, null, $3, 5)", [text, uniId, exceptMine])).rows);
  let s = await suggest("anon", "자료", KS);
  check("suggest '자료' at Kyungsung: CS201 first among courses", s.find((r) => r.kind === "course")?.label === "CS201 · Data Structures (자료구조)", JSON.stringify(s.filter((r) => r.kind === "course").map((r) => r.label)));
  check("…and its materials (course name matches)", s.filter((r) => r.kind === "material").length === 2, JSON.stringify(s.filter((r) => r.kind === "material").map((r) => r.label)));
  s = await suggest("anon", "kim");
  const kim = s.find((r) => r.kind === "professor");
  check("suggest 'kim': professor Kim Minsu, 2 public materials, with course", kim?.label === "Kim Minsu" && kim?.materials === 2 && kim?.detail === "CS201 · Data Structures (자료구조)", JSON.stringify(kim));
  check("…the private material's professor isn't suggested", !(await suggest(U.u1, "secret")).some((r) => r.kind === "professor"));
  s = await suggest(U.u1, "kim", null, true);
  check("leaving out the caller's own: Kim Minsu counts 1", s.find((r) => r.kind === "professor")?.materials === 1, JSON.stringify(s.find((r) => r.kind === "professor")));
  s = await suggest("anon", "kyungsung");
  check("suggest 'kyungsung': the university, first", s[0]?.kind === "university" && s[0]?.label === "Kyungsung University (경성대학교)" && s[0]?.materials === 4, JSON.stringify(s[0]));
  s = await suggest("anon", "dta structurs");
  check("typo 'dta structurs' → Data Structures courses (did you mean)", s.filter((r) => r.kind === "course").length >= 2, JSON.stringify(s.map((r) => `${r.kind}:${r.label}`)));
  s = await suggest("anon", "linkd lists");
  check("typo 'linkd lists' → the 'Linked lists' material", s.some((r) => r.kind === "material" && r.label === "Linked lists"), JSON.stringify(s.map((r) => `${r.kind}:${r.label}`)));
  s = await suggest("anon", "zzqxw");
  check("nonsense: no suggestions", s.length === 0, JSON.stringify(s));
  s = await suggest("anon", "data", KS);
  const courses = s.filter((r) => r.kind === "course");
  check("chosen university's course ranks first", courses[0]?.university_id === KS, JSON.stringify(courses.map((r) => r.detail)));
  check("professors and materials stay in the chosen university", !s.some((r) => r.kind === "material" && r.label === "Linked lists"));

  // ---- Course and Professor filters ----
  const bc = async (uniId, text) => (await as("anon", () => q(db, "select name, university, materials from public.browse_courses($1, $2, false, 10)", [uniId, text]))).rows;
  let r = await bc(KS, "");
  check("Course filter, no query: Kyungsung courses with materials, most first", JSON.stringify(r.map((c) => [c.name, c.materials])) === JSON.stringify([["Data Structures", 2], ["Operating Systems", 1]]), JSON.stringify(r));
  r = await bc(null, "data");
  check("Course filter, all universities: both Data Structures", r.length === 2 && r.some((c) => c.university === "Pusan National University"), JSON.stringify(r));
  r = await bc(KS, "운영");
  check("Course filter by Korean name", r[0]?.name === "Operating Systems", JSON.stringify(r));
  const bp = async (uniId, courseId, text) => (await as("anon", () => q(db, "select name, materials from public.browse_professors($1, $2, $3, false, 10)", [uniId, courseId, text]))).rows;
  r = await bp(KS, null, "");
  check("Professor filter at Kyungsung: Kim Minsu (2), Lee Jiwon (1)", JSON.stringify(r) === JSON.stringify([{ name: "Kim Minsu", materials: 2 }, { name: "Lee Jiwon", materials: 1 }]), JSON.stringify(r));
  r = await bp(null, os, "");
  check("Professor filter for one course", JSON.stringify(r.map((p) => p.name)) === JSON.stringify(["Lee Jiwon"]), JSON.stringify(r));
  r = await bp(null, null, "jiwn");
  check("Professor filter: close spelling 'jiwn'", r[0]?.name === "Lee Jiwon", JSON.stringify(r));

  // ---- Related courses ----
  r = (await as("anon", () => q(db, "select university, label, materials from public.related_courses($1, false, 5)", [cs201]))).rows;
  check("same course at other universities (with materials only)", r.length === 1 && r[0].university === "Pusan National University" && r[0].materials === 1, JSON.stringify(r));
  r = (await as("anon", () => q(db, "select university from public.related_courses($1, false, 5)", [snuDs]))).rows;
  check("…found by Korean name too (SNU 자료구조 → Kyungsung CS201)", r.some((x) => x.university === "Kyungsung University"), JSON.stringify(r));

}

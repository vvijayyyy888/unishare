// Universities, courses, professors and My courses (add_courses.sql) on the real
// Supabase project, through the same APIs the app uses: the public key and
// signed-in sessions. The service role only makes and deletes the temporary
// accounts and files.
import { randomUUID } from "node:crypto";
import { anonClient, loadEnv, reporter } from "../support/env.mjs";
import { testData } from "../support/fixtures.mjs";

loadEnv();
const { check, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const anon = anonClient();
const tag = randomUUID().slice(0, 6);
let n = 0;

async function upload(user, fields, text) {
  const path = `${user.id}/t-${randomUUID().slice(0, 6)}/1-n.txt`;
  await admin.storage.from("documents").upload(path, new Blob(["x"], { type: "text/plain" }), { contentType: "text/plain" });
  return user.db
    .from("materials")
    .insert({
      title: `Course test ${tag} ${++n}`, sector: "Computer Science", material_type: "Lecture", description: "Test",
      visibility: "public", extracted_text: text, file_path: path, file_name: "n.txt", file_size: 1, uploader_id: user.id,
      consent_at: new Date().toISOString(), ...fields,
    })
    .select("id, university, university_id, course, course_id, professor_name, academic_year, term, language")
    .single();
}

const KO = "자료구조는 데이터를 효율적으로 저장하고 관리하는 방법을 배우는 과목입니다. 배열, 연결 리스트, 스택, 큐, 트리, 그래프를 다룹니다.";

try {
  // ---- The list and search (logged out) ----
  let r = await anon.rpc("search_universities", { p_query: "경성", p_limit: 3 });
  check("search_universities works (add_courses.sql applied)", !r.error, r.error?.message);
  const ks = r.data?.[0];
  check("'경성' → Kyungsung University (경성대학교)", ks?.name === "Kyungsung University" && ks?.name_ko === "경성대학교", JSON.stringify(ks));
  r = await anon.rpc("search_universities", { p_query: "kyungsong univ", p_limit: 3 });
  check("typo 'kyungsong univ' still finds it", r.data?.[0]?.id === ks?.id, JSON.stringify(r.data?.[0] ?? r.error?.message));
  r = await anon.rpc("search_universities", { p_query: "카이스트", p_limit: 3 });
  check("'카이스트' → KAIST", r.data?.[0]?.name_ko === "한국과학기술원", JSON.stringify(r.data?.[0]));
  r = await anon.from("universities").select("id", { count: "exact", head: true }).eq("verified", true);
  check("the official list is there (203 verified universities or more)", (r.count ?? 0) >= 203, r.count ?? r.error?.message);
  const pnu = (await anon.rpc("search_universities", { p_query: "부산대학교", p_limit: 1 })).data?.[0];

  // ---- Sign-up ----
  const A = await makeUser("Test A", { university_id: ks.id, university: "Kyungsung University" });
  const B = await makeUser("Test B", { university: "부산대" });
  const C = await makeUser("Test C", { university: `Test College ${tag}` });
  const profile = async (u) => (await anon.from("profiles").select("university, university_id").eq("id", u.id).single()).data;
  check("sign-up with a listed university (by id)", (await profile(A))?.university_id === ks.id);
  const pB = await profile(B);
  check("sign-up typing '부산대' → 부산대학교", pB?.university_id === pnu?.id, JSON.stringify(pB));
  const pC = await profile(C);
  const newUni = (await anon.from("universities").select("id, name, verified").eq("id", pC?.university_id ?? randomUUID()).maybeSingle()).data;
  check("sign-up with an unlisted university adds it, unverified", newUni?.name === `Test College ${tag}` && newUni?.verified === false, JSON.stringify(newUni));
  r = await A.db.from("profiles").select("id, university_id, linked_university:universities(name_ko)").eq("id", A.id).single();
  check("profile → university embed works (the app's getProfile)", r.data?.linked_university?.name_ko === "경성대학교", r.error?.message ?? JSON.stringify(r.data));

  // ---- Courses ----
  const code = `T${tag.toUpperCase().replace(/[^A-Z0-9]/g, "")}1`;
  r = await A.db
    .from("courses")
    .insert({ university_id: ks.id, code: code.toLowerCase(), name: `Test Structures ${tag}`, name_ko: "자료구조 테스트" })
    .select("id, code, name, name_ko")
    .single();
  check("a signed-in user adds a course (code tidied)", !r.error && r.data.code === code, r.error?.message ?? JSON.stringify(r.data));
  const course = r.data;
  r = await B.db.from("courses").insert({ university_id: ks.id, code: `${code.slice(0, 2)}-${code.slice(2)}`, name: "Duplicate" }).select("id");
  check("the same code again (with a dash) is refused", r.error?.code === "23505", r.error?.code);
  r = await anon.from("courses").insert({ university_id: ks.id, name: "Anon course" }).select("id");
  check("logged-out visitors can't add courses", !!r.error, r.error?.code);
  r = await B.db.from("courses").update({ name: "Hacked" }).eq("id", course.id).select("id");
  check("users can't edit courses", (r.data ?? []).length === 0, r.error?.code ?? "0 rows");
  r = await anon.rpc("search_courses", { p_university: ks.id, p_query: code.toLowerCase(), p_limit: 5 });
  check("search_courses by code", r.data?.[0]?.id === course.id, r.error?.message ?? JSON.stringify(r.data?.[0]));
  r = await anon.rpc("search_courses", { p_university: ks.id, p_query: "자료구조 테스", p_limit: 5 });
  check("search_courses by Korean name (partial)", r.data?.some((c) => c.id === course.id), r.error?.message);

  // ---- Materials ----
  r = await upload(A, { university_id: pnu.id, course_id: course.id, professor_name: " Prof.  Lee  Test ", academic_year: 2026, term: "fall" }, KO);
  const m1 = r.data;
  check("upload with a course: saved through RLS and the column grants", !r.error, r.error?.message);
  check(
    "…the university follows the course; names filled in",
    m1?.university_id === ks.id && m1?.university === "Kyungsung University" && m1?.course === `${code} · Test Structures ${tag} (자료구조 테스트)`,
    JSON.stringify(m1),
  );
  check(
    "…professor tidied, year and term kept, language detected",
    m1?.professor_name === "Lee Test" && m1?.academic_year === 2026 && m1?.term === "fall" && m1?.language === "ko",
    JSON.stringify(m1),
  );
  r = await upload(B, { course_id: course.id, professor_name: "lee test" }, "English text about stacks, queues and trees, long enough to be detected as English.");
  check("another uploader, same course", !r.error && r.data.language === "en", r.error?.message ?? r.data?.language);
  r = await anon.rpc("course_professors", { p_course: course.id });
  check(
    "professors for the course: one person, both materials",
    r.data?.length === 1 && r.data[0].name === "Lee Test" && r.data[0].materials === 2,
    JSON.stringify(r.data ?? r.error?.message),
  );
  r = await A.db.from("materials").update({ course_id: null, course: null }).eq("id", m1.id).select("course, course_id, university_id").single();
  check(
    "Edit details: Not for a specific course",
    !r.error && r.data.course === null && r.data.course_id === null && r.data.university_id === ks.id,
    r.error?.message ?? JSON.stringify(r.data),
  );

  // ---- My courses ----
  r = await B.db.from("profile_courses").insert({ course_id: course.id }).select("user_id").single();
  check("save to My courses", !r.error && r.data.user_id === B.id, r.error?.message);
  r = await B.db.from("profile_courses").select("created_at, course:courses(id, code, university:universities(id, name, name_ko))").order("created_at");
  check("My courses embed works (the app's getMyCourses)", r.data?.[0]?.course?.university?.name_ko === "경성대학교", r.error?.message ?? JSON.stringify(r.data));
  r = await A.db.from("profile_courses").select("course_id");
  check("others can't see your courses", (r.data ?? []).length === 0);
  r = await B.db.from("profile_courses").delete().eq("course_id", course.id).select("course_id");
  check("remove from My courses", (r.data ?? []).length === 1, r.error?.message);
} catch (err) {
  error(err);
} finally {
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}

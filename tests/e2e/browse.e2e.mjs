// Browse: search (Korean, English, partial, mixed), grouped suggestions, the
// course, professor, year, term and language filters, URLs you can share and go
// back through, the empty state, My courses, the default university, and the
// phone filter sheet. Temporary accounts, courses and materials, deleted afterwards.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { BASE_URL as BASE, anonClient, loadEnv, reporter } from "../support/env.mjs";
import { launchBrowser, SHOTS, watchErrors } from "../support/browser.mjs";
import { testData } from "../support/fixtures.mjs";

loadEnv();
const { check, skip, error, finish } = reporter();
const { admin, makeUser, makeCourse, cleanup } = testData();
const anonDb = anonClient();
const tag = randomUUID().replace(/[^a-z]/g, "").slice(0, 5) || "tagx";
const pageErrors = [];
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `browse-${name}.png`), fullPage });
let n = 0;

async function makeMaterial(uploader, f) {
  const { data, error: err } = await admin
    .from("materials")
    .insert({
      title: `${f.title} ${tag}`, sector: "Computer Science", material_type: f.type ?? "Lecture", description: f.description ?? "Test material",
      visibility: f.visibility ?? "public", extracted_text: f.text ?? "", file_path: `${uploader}/browse-${tag}/${++n}.txt`, file_name: "n.txt",
      file_size: 1, uploader_id: uploader, consent_at: new Date().toISOString(), course_id: f.course ?? null, university_id: f.university ?? null,
      professor_name: f.professor ?? null, academic_year: f.year ?? null, term: f.term ?? null, language: f.language ?? null,
    })
    .select("id")
    .single();
  if (err) throw err;
  return data.id;
}

/** Waits until the list has settled, then the titles of this test's materials in it. */
async function titles(page) {
  await page.waitForFunction(
    () => !document.querySelector('[role=status][aria-label^="Loading"]') && !document.body.innerText.includes("Updating…"),
    null,
    { timeout: 20000 },
  );
  await page.waitForTimeout(250);
  const all = await page.locator("ul[aria-busy] article h3").allTextContents();
  return all.filter((t) => t.includes(tag)).map((t) => t.replace(` ${tag}`, "")).sort();
}
const param = (page, key) => new URL(page.url()).searchParams.get(key);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const urlHas = (page, key, value) => page.waitForFunction(([k, v]) => new URL(location.href).searchParams.get(k) === v, [key, value], { timeout: 10000 });

const KO = "자료구조는 데이터를 효율적으로 저장하고 관리하는 방법을 배우는 과목입니다.";
const browser = await launchBrowser();
try {
  const uni = async (ko) => (await admin.from("universities").select("id, name").eq("name_ko", ko).single()).data;
  const KS = await uni("경성대학교");
  const PNU = await uni("부산대학교");

  // ---- Test data: two courses at Kyungsung, one at Pusan National ----
  const A = await makeUser("Uploader A", { university_id: KS.id });
  const B = await makeUser("Uploader B", { university_id: PNU.id });
  const V = await makeUser("Viewer V", { university_id: KS.id });
  const ds = await makeCourse({ university_id: KS.id, code: `BT${tag}1`, name: "Data Structures", name_ko: "자료구조" });
  const os = await makeCourse({ university_id: KS.id, code: null, name: `Operating Systems ${tag}`, name_ko: "운영체제" });
  const pnuDs = await makeCourse({ university_id: PNU.id, code: `PN${tag}1`, name: "Data Structures", name_ko: null });
  await makeMaterial(A.id, { title: "Stacks and queues", course: ds, professor: "Kim Minsu", year: 2025, term: "fall", text: KO, language: "ko" });
  await makeMaterial(B.id, { title: "Midterm review", course: ds, professor: "kim minsu", year: 2026, term: "spring", language: "en" });
  await makeMaterial(B.id, { title: "Process scheduling 정리", course: os, professor: "Lee Jiwon", year: 2026, term: "spring", language: "mixed" });
  await makeMaterial(B.id, { title: "Linked lists", course: pnuDs, professor: "Park Sora", year: 2025, term: "fall", language: "en" });
  await makeMaterial(V.id, { title: "My own notes", course: ds, professor: "Kim Minsu", year: 2026, term: "spring" });
  await makeMaterial(A.id, { title: "Private notes", course: ds, professor: "Kim Minsu", visibility: "private" });
  await admin.from("profile_courses").insert({ user_id: V.id, course_id: ds }); // the viewer saved the course

  // ---- Database: search key and suggestions through the API ----
  let r = await anonDb.from("materials").select("title").like("search_key", "%자료%").like("title", `%${tag}%`);
  // Logged out, the viewer's own public material is listed too (own uploads are only hidden from their uploader).
  check("API: '자료' matches through search_key", !r.error && r.data.length === 3, r.error?.message ?? r.data.map((x) => x.title).join(", "));
  r = await anonDb.rpc("browse_suggestions", { p_query: "자료구조", p_university: KS.id, p_type: null, p_except_mine: false, p_limit: 5 });
  check(
    "API: suggestions for '자료구조' include the course and its materials",
    !r.error && r.data.some((s) => s.kind === "course" && s.id === ds) && r.data.some((s) => s.kind === "material"),
    r.error?.message ?? JSON.stringify(r.data?.map((s) => s.kind)),
  );

  // ---- Signed in: starts on the viewer's university ----
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  const page = await ctx.newPage();
  watchErrors(page, "desktop", pageErrors);
  await page.goto(`${BASE}/login?next=/`);
  await page.fill("#login-email", V.email);
  await page.fill("#login-password", V.password);
  await page.click("form button[type=submit]");
  await page.waitForURL(`${BASE}/`, { timeout: 30000 });
  let t = await titles(page);
  check("signed in: clean URL, own university by default", page.url() === `${BASE}/` && (await page.isVisible("button[aria-label='Remove filter: Kyungsung University']")), page.url());
  check("signed in: Kyungsung materials only; not your own, private or other universities'", same(t, ["Midterm review", "Process scheduling 정리", "Stacks and queues"]), JSON.stringify(t));
  check("'My courses' chip for the saved course", await page.isVisible(`[aria-label='My courses'] button:has-text('BT${tag}1')`));
  await shot(page, "1-default");

  // ---- Search: Korean, English, partial, mixed ----
  const search = page.locator("#materials-search");
  await search.fill("자료");
  await urlHas(page, "q", "자료");
  t = await titles(page);
  check("search Korean '자료' (the URL has q and uni)", same(t, ["Midterm review", "Stacks and queues"]) && param(page, "uni") === KS.id, `${JSON.stringify(t)} ${page.url()}`);
  await search.fill("stacks");
  await urlHas(page, "q", "stacks");
  check("search English 'stacks'", same(await titles(page), ["Stacks and queues"]));
  await search.fill("data str");
  await urlHas(page, "q", "data str");
  t = await titles(page);
  check("search partial 'data str'", same(t, ["Midterm review", "Stacks and queues"]), JSON.stringify(t));
  await search.fill("scheduling 정리");
  await urlHas(page, "q", "scheduling 정리");
  check("search mixed 'scheduling 정리'", same(await titles(page), ["Process scheduling 정리"]));

  // ---- Suggestions: grouped; picking one applies the filter ----
  await search.fill("자료구조");
  await page.waitForSelector("[role=option]:has-text('Data Structures (자료구조)')", { timeout: 10000 });
  const groups = await page.locator("[role=listbox] li[role=presentation]").allTextContents();
  check("suggestions grouped (Courses, Materials)", groups.includes("Courses") && groups.includes("Materials"), JSON.stringify(groups));
  await shot(page, "2-suggestions");
  await page.click(`[role=option]:has-text('BT${tag}1 · Data Structures (자료구조)')`);
  await urlHas(page, "course", ds);
  t = await titles(page);
  check("picking a course suggestion filters by it and clears the text", same(t, ["Midterm review", "Stacks and queues"]) && !param(page, "q") && (await search.inputValue()) === "", page.url());

  // ---- Filters one by one and combined ----
  await page.getByLabel("Professor", { exact: true }).click();
  await page.waitForSelector("[role=option]:has-text('Kim Minsu')", { timeout: 10000 });
  await page.click("[role=option]:has-text('Kim Minsu')");
  await urlHas(page, "prof", "Kim Minsu");
  check("professor filter (both spellings)", same(await titles(page), ["Midterm review", "Stacks and queues"]));
  await page.getByLabel("Year", { exact: true }).selectOption("2026");
  await urlHas(page, "year", "2026");
  check("+ year 2026", same(await titles(page), ["Midterm review"]));
  await page.getByLabel("Term", { exact: true }).selectOption("spring");
  await urlHas(page, "term", "spring");
  check("+ term spring", same(await titles(page), ["Midterm review"]));
  const shareUrl = page.url();
  await page.getByLabel("Language", { exact: true }).selectOption("ko");
  await urlHas(page, "lang", "ko");
  await page.waitForSelector("text=No materials found", { timeout: 15000 });
  check("+ language Korean: nothing, so the empty state shows", true);
  await page.waitForSelector("button:has-text('Remove “Korean”')", { timeout: 15000 });
  await shot(page, "3-empty-state", true);
  const summary = await page.locator("text=You looked").first().textContent().catch(() => "");
  check("the empty state says what was searched", /Data Structures/.test(summary ?? "") && /Spring/.test(summary ?? ""), summary);
  check("the empty state offers 'Upload one' for the course", (await page.getAttribute("a:has-text('Upload one')", "href")) === `/upload?course=${ds}`);

  // ---- Back button ----
  await page.goBack();
  await page.waitForFunction(() => !new URL(location.href).searchParams.get("lang"), null, { timeout: 10000 });
  check("the back button returns to the previous filters", same(await titles(page), ["Midterm review"]) && page.url() === shareUrl, page.url());
  await page.goForward();
  await urlHas(page, "lang", "ko");
  await page.click("button:has-text('Remove “Korean”')");
  await page.waitForFunction(() => !new URL(location.href).searchParams.get("lang"), null, { timeout: 10000 });
  check("'Remove “Korean”' brings the results back in one click", same(await titles(page), ["Midterm review"]));

  // ---- Empty state: the same course at other universities; did you mean ----
  await page.getByLabel("Year", { exact: true }).selectOption("2024");
  await page.waitForSelector("text=The same course at other universities", { timeout: 15000 });
  check("empty course: the same course at Pusan National is offered", await page.isVisible("text=Pusan National University"));
  await page.goto(`${BASE}/?uni=all&q=datastrctures`);
  await page.waitForSelector("text=Did you mean", { timeout: 15000 });
  check("typo 'datastrctures': 'Did you mean' suggests Data Structures", await page.isVisible("text=Data Structures"));

  // ---- A shared link, logged out ----
  const anon = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "dark" });
  const p2 = await anon.newPage();
  watchErrors(p2, "shared", pageErrors);
  await p2.goto(shareUrl);
  t = await titles(p2);
  // Same filters; logged out, the viewer's own upload (hidden from them) is listed too.
  check("a shared link (logged out) shows the same filters and results", same(t, ["Midterm review", "My own notes"]), JSON.stringify(t));
  await shot(p2, "4-shared-dark");
  await p2.goto(`${BASE}/`);
  t = await titles(p2);
  check(
    "logged out: no default university (every university)",
    !(await p2.isVisible("button[aria-label='Remove filter: Kyungsung University']")) && t.includes("Linked lists") && t.includes("Stacks and queues"),
    JSON.stringify(t),
  );
  check("logged out: private materials are never listed", !t.includes("Private notes"));

  // ---- My courses chip ----
  await page.goto(`${BASE}/`);
  await page.click(`[aria-label='My courses'] button:has-text('BT${tag}1')`);
  await urlHas(page, "course", ds);
  check("the 'My courses' chip applies the course", same(await titles(page), ["Midterm review", "Stacks and queues"]));

  // ---- Clearing the default university ----
  await page.goto(`${BASE}/`);
  await page.click("button[aria-label='Remove filter: Kyungsung University']");
  await urlHas(page, "uni", "all");
  t = await titles(page);
  check("removing the university chip shows every university (uni=all)", t.includes("Linked lists"), JSON.stringify(t));
  check("'+ My university' brings it back", await page.isVisible("button:has-text('+ My university')"));

  // ---- Phone: filter sheet with Apply and a count; sticky search ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark", storageState: await ctx.storageState(), isMobile: true, hasTouch: true });
  const p3 = await phone.newPage();
  watchErrors(p3, "phone", pageErrors);
  await p3.goto(`${BASE}/`);
  await titles(p3);
  const filtersButton = p3.locator("button[aria-label^='Filters']");
  check("phone: the Filters button shows 1 active (the university)", (await filtersButton.getAttribute("aria-label")) === "Filters, 1 active", await filtersButton.getAttribute("aria-label"));
  await filtersButton.click();
  await p3.waitForSelector("dialog.sheet[open]");
  await p3.locator("dialog.sheet").getByLabel("Term", { exact: true }).selectOption("fall");
  check("phone sheet: the count updates before Apply, the URL doesn't", (await p3.textContent("dialog.sheet button.btn-primary")) === "Apply (2)" && !param(p3, "term"));
  await shot(p3, "5-phone-sheet-dark");
  await p3.click("dialog.sheet button.btn-primary");
  await urlHas(p3, "term", "fall");
  check("phone sheet: Apply sets the filters", same(await titles(p3), ["Stacks and queues"]));
  // A long list (every university), scrolled to the end: the search box stays at the top.
  await p3.goto(`${BASE}/?uni=all`);
  await titles(p3);
  await p3.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await p3.waitForTimeout(400);
  const scrolled = await p3.evaluate(() => window.scrollY);
  if (scrolled <= 600) {
    skip("phone: the search box stays at the top when scrolling", `the list is too short to scroll (${scrolled}px)`);
  } else {
    const box = await p3.locator("#materials-search").boundingBox();
    check("phone: the search box stays at the top when scrolling", !!box && box.y >= 56 && box.y < 90, `scrollY ${scrolled}, box ${JSON.stringify(box)}`);
  }
  const overflow = await p3.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("phone: no sideways scrolling", overflow <= 0, overflow);
  await shot(p3, "6-phone-scrolled-dark");
  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)} · screenshots in ${SHOTS}`);
  finish();
}

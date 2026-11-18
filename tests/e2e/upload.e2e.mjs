// The upload form (university, course, professor, year, term, language), Edit
// details, My courses on the profile, a phone-width check in dark mode, and the
// sign-up university picker. Temporary account, deleted afterwards with its
// uploads and the course it adds.
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BASE_URL as BASE, loadEnv, reporter } from "../support/env.mjs";
import { launchBrowser, SHOTS, watchErrors } from "../support/browser.mjs";
import { currentTerm, testData } from "../support/fixtures.mjs";

loadEnv();
const { check, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const tag = randomUUID().slice(0, 6);
const code = `UIT${tag.replace(/[^0-9]/g, "").slice(0, 3) || "1"}`;
const year = new Date().getFullYear();
const term = currentTerm();
const termLabel = `${term[0].toUpperCase()}${term.slice(1)} ${year}`;
const pageErrors = [];
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `upload-${name}.png`), fullPage });

const browser = await launchBrowser();
try {
  const ks = (await admin.from("universities").select("id, name").eq("name_ko", "경성대학교").single()).data;
  const user = await makeUser("UI Test", { university_id: ks.id, university: ks.name });

  // ---- Sign in (light, desktop) ----
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  const page = await ctx.newPage();
  watchErrors(page, "desktop", pageErrors);
  await page.goto(`${BASE}/login?next=/upload`);
  await page.fill("#login-email", user.email);
  await page.fill("#login-password", user.password);
  await page.click("form button[type=submit]");
  await page.waitForURL(/\/upload/, { timeout: 30000 });

  // ---- Upload form defaults ----
  await page.waitForFunction(() => document.querySelector("#upload-university")?.value?.includes("Kyungsung"), null, { timeout: 20000 });
  check("University prefilled from the profile, both names", (await page.inputValue("#upload-university")) === "Kyungsung University (경성대학교)", await page.inputValue("#upload-university"));
  check("Year defaults to this year", (await page.inputValue("#upload-year")) === String(year));
  check(`Term defaults by the Korean calendar (now: ${term})`, (await page.inputValue("#upload-term")) === term, await page.inputValue("#upload-term"));
  check("Language defaults to 'Detect from the text'", (await page.inputValue("#upload-language")) === "");

  const file = join(SHOTS, `ui-notes-${tag}.txt`);
  writeFileSync(file, "Lecture notes about stacks, queues and linked lists. ".repeat(20));
  await page.setInputFiles("#upload-file", file);
  await page.waitForSelector(`text=ui-notes-${tag}.txt`);
  await page.selectOption("#upload-materialType", "Lecture");
  await page.fill("#upload-description", "UI test upload");
  await page.check("input[name=visibility][value=private]", { force: true });
  await page.check("#upload-consent");

  // Course is required.
  await page.click("form button[type=submit]");
  await page.waitForSelector("#upload-course-error", { timeout: 5000 }).catch(() => {});
  check("Course is required (error shown)", await page.isVisible("#upload-course-error"));

  // An empty course field offers "Not for a specific course".
  await page.click("#upload-course");
  await page.waitForSelector("[role=option]:has-text('Not for a specific course')", { timeout: 10000 });
  check("'Not for a specific course' offered", true);

  // Search, then add a new course.
  await page.fill("#upload-course", `UI Course ${tag}`);
  await page.waitForSelector("[role=option]:has-text('as a new course')", { timeout: 10000 });
  await shot(page, "1-course-search");
  await page.click("[role=option]:has-text('as a new course')");
  await page.fill("input[placeholder='CS201']", code.toLowerCase());
  check("Add course: name prefilled from the search", (await page.inputValue("input[placeholder^='As on your timetable']")) === `UI Course ${tag}`);
  await page.fill("input[placeholder='e.g. 자료구조']", "UI 테스트 과목");
  await page.click("button:has-text('Add course')");
  await page.waitForFunction((c) => document.querySelector("#upload-course")?.value?.startsWith(c), code, { timeout: 15000 });
  const courseLabel = await page.inputValue("#upload-course");
  check("new course added and chosen", courseLabel === `${code} · UI Course ${tag} (UI 테스트 과목)`, courseLabel);
  check("'Save to My courses' offered for the chosen course", await page.isVisible("button:has-text('Save to My courses')"));

  await page.fill("#upload-professor", "Prof. Kim UI");
  await shot(page, "2-form", true);
  await page.click("form button[type=submit]");
  await page.waitForURL(/\/materials\/[0-9a-f-]{36}/, { timeout: 90000 });
  const materialId = page.url().match(/materials\/([0-9a-f-]{36})/)[1];
  await page.waitForSelector("text=Prof. Kim UI", { timeout: 20000 });
  const header = (await page.locator("header", { has: page.locator("h1") }).first().textContent()) ?? "";
  check(
    "material page shows course, university, professor and term",
    header.includes(courseLabel) && header.includes("Kyungsung University") && header.includes("Prof. Kim UI") && header.includes(termLabel),
    header.replace(/\s+/g, " ").slice(0, 90),
  );
  await shot(page, "3-material-page");
  const m = (await admin.from("materials").select("course_id, university_id, professor_name, academic_year, term, language").eq("id", materialId).single()).data;
  check(
    "saved: course, university, professor (title dropped), year, term",
    !!m.course_id && m.university_id === ks.id && m.professor_name === "Kim UI" && m.academic_year === year && m.term === term,
    JSON.stringify(m),
  );
  check("saved: language detected as English", m.language === "en", m.language);

  // ---- Edit details (My uploads, card menu) ----
  await page.goto(`${BASE}/my-uploads`);
  await page.click("button[aria-label^='More actions for']", { timeout: 20000 });
  await page.click("[role=menuitem]:has-text('Edit details')");
  const dialog = page.locator("dialog[open]");
  await dialog.waitFor();
  const combos = dialog.locator("input[role=combobox]");
  await page.waitForFunction(() => document.querySelector("dialog[open] input[role=combobox]")?.value?.includes("경성대학교"), null, { timeout: 10000 }).catch(() => {});
  check(
    "Edit details: university (both names) and course prefilled",
    (await combos.nth(0).inputValue()) === "Kyungsung University (경성대학교)" && (await combos.nth(1).inputValue()) === courseLabel,
    `${await combos.nth(0).inputValue()} | ${await combos.nth(1).inputValue()}`,
  );
  check("Edit details: professor prefilled", (await dialog.getByLabel("Professor (optional)").inputValue()) === "Kim UI");
  const otherTerm = term === "spring" ? "fall" : "spring";
  await dialog.getByLabel("Term").selectOption(otherTerm);
  await dialog.getByLabel("Language").selectOption("mixed");
  await shot(page, "4-edit-details");
  await dialog.locator("button[type=submit]").click();
  await page.waitForSelector("dialog[open]", { state: "detached", timeout: 15000 }).catch(() => {});
  const edited = (await admin.from("materials").select("term, language, course_id").eq("id", materialId).single()).data;
  check("Edit details saved (term, language), course kept", edited.term === otherTerm && edited.language === "mixed" && edited.course_id === m.course_id, JSON.stringify(edited));

  // "Not for a specific course" from Edit details.
  await page.click("button[aria-label^='More actions for']");
  await page.click("[role=menuitem]:has-text('Edit details')");
  await dialog.waitFor();
  await dialog.locator("input[role=combobox]").nth(1).fill("");
  await page.waitForSelector("[role=option]:has-text('Not for a specific course')", { timeout: 10000 });
  await page.click("[role=option]:has-text('Not for a specific course')");
  await dialog.locator("button[type=submit]").click();
  await page.waitForSelector("dialog[open]", { state: "detached", timeout: 15000 }).catch(() => {});
  const cleared = (await admin.from("materials").select("course_id, course").eq("id", materialId).single()).data;
  check("Edit details: 'Not for a specific course' clears the course", cleared.course_id === null && cleared.course === null, JSON.stringify(cleared));

  // ---- Profile: My courses ----
  await page.goto(`${BASE}/profile`);
  await page.click("button:has-text('Add a course')", { timeout: 20000 });
  check("My courses: university prefilled", (await page.inputValue("#my-courses-university")).startsWith("Kyungsung University"));
  await page.fill("#my-courses-course", code);
  await page.waitForSelector(`[role=option]:has-text('${code}')`, { timeout: 10000 });
  check("My courses: no 'Not for a specific course' here", !(await page.isVisible("[role=option]:has-text('Not for a specific course')")));
  await page.click(`[role=option]:has-text('${code}')`);
  await page.waitForSelector(`ul[aria-label='My courses'] >> text=${code}`, { timeout: 10000 });
  await shot(page, "5-my-courses", true);
  const saved = (await admin.from("profile_courses").select("course_id").eq("user_id", user.id)).data;
  check("My courses: course saved and listed", saved?.length === 1, JSON.stringify(saved));

  // ---- Phone width, dark mode ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark", storageState: await ctx.storageState(), isMobile: true, hasTouch: true });
  const p2 = await phone.newPage();
  watchErrors(p2, "phone", pageErrors);
  await p2.goto(`${BASE}/upload`);
  await p2.waitForFunction(() => document.querySelector("#upload-university")?.value?.includes("Kyungsung"), null, { timeout: 20000 });
  await p2.click("#upload-course");
  await p2.waitForSelector("[role=option]", { timeout: 10000 });
  const first = (await p2.locator("[role=option]").first().textContent()) ?? "";
  check("phone: your saved course is offered first", first.includes(code), first);
  await p2.locator("#upload-course").scrollIntoViewIfNeeded();
  await shot(p2, "6-phone-dark");
  const overflow = await p2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("phone: no sideways scrolling", overflow <= 0, overflow);

  // ---- Sign-up (signed out) ----
  const anon = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  const p3 = await anon.newPage();
  watchErrors(p3, "sign-up", pageErrors);
  await p3.goto(`${BASE}/signup`);
  await p3.fill("#signup-university", "경성");
  await p3.waitForSelector("[role=option]:has-text('경성대학교')", { timeout: 10000 });
  const suggestion = (await p3.locator("[role=option]").first().textContent()) ?? "";
  check("sign-up: '경성' suggests Kyungsung University (경성대학교)", suggestion.startsWith("Kyungsung University (경성대학교)"), suggestion);
  check("sign-up: no 'not in the list yet' for a partial name", !(await p3.isVisible("[role=option]:has-text('not in the list yet')")));
  await p3.fill("#signup-university", "Some New Institute");
  await p3.waitForSelector("[role=option]:has-text('not in the list yet')", { timeout: 10000 });
  await p3.click("[role=option]:has-text('not in the list yet')");
  check("sign-up: an unlisted university can be chosen", await p3.isVisible("text=it will be added when your account is created"));
  await p3.fill("#signup-university", "kaist");
  await p3.waitForSelector("[role=option]", { timeout: 10000 });
  await p3.keyboard.press("ArrowDown");
  await p3.keyboard.press("ArrowUp");
  await p3.keyboard.press("Enter");
  check("sign-up: the keyboard picks a suggestion", (await p3.inputValue("#signup-university")).includes("KAIST"), await p3.inputValue("#signup-university"));
  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)} · screenshots in ${SHOTS}`);
  finish();
}

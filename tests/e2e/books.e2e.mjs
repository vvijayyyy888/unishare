// The Book material type (add_book_type.sql) and the Books page, plus Browse's
// Material type filter, sort order and the Sector filter in More filters.
// Temporary account and materials, deleted afterwards.
import { randomUUID } from "node:crypto";
import { BASE_URL as BASE, loadEnv, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";
import { testData } from "../support/fixtures.mjs";

loadEnv();
const { check, skip, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const tag = randomUUID().replace(/[^a-z]/g, "").slice(0, 5) || "tagy";
const pageErrors = [];

async function titles(page) {
  await page.waitForFunction(() => !document.querySelector('[role=status][aria-label^="Loading"]') && !document.body.innerText.includes("Updating…"), null, { timeout: 20000 });
  await page.waitForTimeout(250);
  return (await page.locator("ul[aria-busy] article h3").allTextContents()).filter((t) => t.includes(tag)).map((t) => t.replace(` ${tag}`, ""));
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const browser = await launchBrowser();
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watchErrors(page, "books", pageErrors);

  // ---- The empty Books page (only while the project has no books) ----
  const books = await admin.from("materials").select("id", { count: "exact", head: true }).eq("material_type", "Book").eq("visibility", "public").eq("moderation_status", "active");
  await page.goto(`${BASE}/books`);
  if (books.count === 0) {
    await page.waitForSelector("text=No books yet", { timeout: 20000 });
    check("Books with none yet: 'No books yet' with an upload link", (await page.getAttribute("a:has-text('Upload a book')", "href")) === "/upload?type=Book");
  } else {
    skip("Books with none yet: 'No books yet' with an upload link", `the project already has ${books.count} public books`);
  }
  await titles(page);
  check("Books: no Material type filter", !(await page.getByLabel("Material type", { exact: true }).count()));

  // ---- Saving a Book the way the upload form does (signed in, Row Level Security) ----
  const user = await makeUser("Books test");
  const insert = (fields) =>
    user.db
      .from("materials")
      .insert({
        sector: "Law", description: "Test", visibility: "public", extracted_text: "", file_size: 1, uploader_id: user.id,
        consent_at: new Date().toISOString(), file_path: `${user.id}/books-${tag}/${randomUUID().slice(0, 6)}.pdf`, file_name: "b.pdf", ...fields,
      })
      .select("id, material_type")
      .single();
  let r = await insert({ title: `Intro to Algorithms ${tag}`, sector: "Computer Science", material_type: "Book", extracted_text: "A textbook about algorithms and data structures." });
  check("a Book saves (the database accepts the type)", !r.error && r.data.material_type === "Book", r.error?.message);
  r = await insert({ title: `Project type check ${tag}`, material_type: "Projects" });
  check("the other types still save", !r.error, r.error?.message);
  r = await insert({ title: `Bad type ${tag}`, material_type: "Magazine" });
  check("an unknown type is refused", r.error?.code === "23514", r.error?.code);

  // Materials for sorting, a few days apart.
  for (const [title, type, daysAgo] of [["Old notes", "Questions", 3], ["New notes", "Questions", 1], ["Some lecture", "Lecture", 2]]) {
    const { error: err } = await admin.from("materials").insert({
      title: `${title} ${tag}`, sector: "Law", material_type: type, description: "Test", visibility: "public", extracted_text: "",
      file_path: `${user.id}/books-${tag}/${randomUUID().slice(0, 6)}.pdf`, file_name: "b.pdf", file_size: 1, uploader_id: user.id,
      consent_at: new Date().toISOString(), created_at: new Date(Date.now() - daysAgo * 86400000).toISOString(),
    });
    if (err) throw err;
  }

  // ---- Books page ----
  await page.goto(`${BASE}/books`);
  let t = await titles(page);
  check("the Books page lists the book (and nothing else)", same(t, ["Intro to Algorithms"]), JSON.stringify(t));
  await page.locator("#books-search").fill("algorith");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("q") === "algorith", null, { timeout: 10000 });
  check("Books search finds it ('algorith')", same(await titles(page), ["Intro to Algorithms"]));

  // ---- Browse: Material type, sort, sector ----
  await page.goto(`${BASE}/?type=Book`);
  check("Browse with Material type Book lists it", same(await titles(page), ["Intro to Algorithms"]));
  await page.goto(`${BASE}/?type=Questions`);
  t = await titles(page);
  check("Material type from the URL, newest first", same(t, ["New notes", "Old notes"]), JSON.stringify(t));
  check("…and the type select shows it", (await page.getByLabel("Material type", { exact: true }).inputValue()) === "Questions");
  await page.getByLabel("Sort", { exact: true }).selectOption("oldest");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("sort") === "oldest", null, { timeout: 10000 });
  t = await titles(page);
  check("sort Oldest first (in the URL)", same(t, ["Old notes", "New notes"]), JSON.stringify(t));
  await page.getByLabel("Material type", { exact: true }).selectOption("Lecture");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("type") === "Lecture", null, { timeout: 10000 });
  t = await titles(page);
  check("change the type to Lecture", same(t, ["Some lecture"]), JSON.stringify(t));
  await page.getByRole("button", { name: "More filters" }).click();
  await page.getByLabel("Sector", { exact: true }).selectOption("Law");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("sector") === "Law", null, { timeout: 10000 });
  check("Sector (in More filters)", same(await titles(page), ["Some lecture"]));
  await page.goto(`${BASE}/my-uploads`);
  check("My uploads, signed out: sent to log in", page.url().includes("/login"), page.url());
  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}

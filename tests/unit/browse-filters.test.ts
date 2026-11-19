// Browse's filters in the URL (lib/browse-filters.ts): defaults, clean URLs,
// shared links, invalid values and round trips.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BROWSE_PARAMS,
  activeFilterKeys,
  browseQueryString,
  defaultFilters,
  noFilters,
  readBrowseFilters,
  toMaterialFilters,
  withoutFilter,
  type BrowseDefaults,
  type BrowseFilters,
} from "@/lib/browse-filters";

const MINE = "ff8a0cb7-a8b3-4fcb-a1f3-2536887e200c";
const OTHER = "7040446d-43e0-4727-80aa-2b1c3d4e5f60";
const COURSE = "9ebf83f7-7cf4-41af-a7c5-77545e9a9133";
const signedIn: BrowseDefaults = { universityId: MINE };
const loggedOut: BrowseDefaults = { universityId: null };
const read = (qs: string, d: BrowseDefaults) => readBrowseFilters(new URLSearchParams(qs), d);

test("signed in: a clean URL is the user's university", () => {
  const f = read("", signedIn);
  assert.equal(f.universityId, MINE);
  assert.equal(browseQueryString(f, signedIn), "");
});

test("logged out: a clean URL is every university", () => {
  assert.equal(read("", loggedOut).universityId, null);
  assert.equal(browseQueryString(noFilters(), loggedOut), "");
});

test("uni=all overrides the user's university, and stays in the URL", () => {
  const f = read("uni=all", signedIn);
  assert.equal(f.universityId, null);
  assert.equal(browseQueryString(f, signedIn), "?uni=all");
});

test("once anything is set, the university is written too, so a shared link shows the same one", () => {
  const f = { ...defaultFilters(signedIn), query: "stack" };
  assert.equal(browseQueryString(f, signedIn), `?uni=${MINE}&q=stack`);
  // The reader of that link (another university) gets the same view.
  assert.equal(read(`uni=${MINE}&q=stack`, { universityId: OTHER }).universityId, MINE);
});

test("a course link without uni doesn't add the reader's own university", () => {
  assert.equal(read(`course=${COURSE}`, signedIn).universityId, null);
});

test("invalid values are ignored", () => {
  const f = read("uni=nope&course=x&year=1900&term=autumn&type=Magazine&lang=xx&sector=Cooking&by=admin&date=1y&sort=random", loggedOut);
  assert.deepEqual(f, noFilters());
});

test("every filter survives a trip through the URL", () => {
  const f: BrowseFilters = {
    query: "자료 구조",
    universityId: OTHER,
    courseId: COURSE,
    professor: "Kim Minsu",
    year: 2026,
    term: "fall",
    materialType: "Lecture",
    language: "mixed",
    sector: "Computer Science",
    role: "professor",
    date: "7d",
    sort: "oldest",
  };
  assert.deepEqual(read(browseQueryString(f, signedIn).slice(1), signedIn), f);
});

test("Books: the locked type is never in the URL, and always applied", () => {
  const books: BrowseDefaults = { universityId: null, lockedType: "Book" };
  const f = read("type=Lecture", books);
  assert.equal(f.materialType, "Book");
  assert.equal(browseQueryString({ ...f, sort: "oldest" }, books), "?sort=oldest");
  assert.equal(toMaterialFilters(f, books).materialType, "Book");
});

test("removing the university removes the course; removing the course keeps the university", () => {
  const f = { ...noFilters(), universityId: MINE, courseId: COURSE };
  assert.deepEqual([withoutFilter(f, "universityId").universityId, withoutFilter(f, "universityId").courseId], [null, null]);
  assert.deepEqual([withoutFilter(f, "courseId").universityId, withoutFilter(f, "courseId").courseId], [MINE, null]);
});

test("while a course is chosen, its university isn't a separate chip", () => {
  assert.deepEqual(activeFilterKeys({ ...noFilters(), universityId: MINE, courseId: COURSE, year: 2026 }, signedIn), ["courseId", "year"]);
  assert.deepEqual(activeFilterKeys(defaultFilters(signedIn), signedIn), ["universityId"]);
});

test("the database query gets every filter", () => {
  const m = toMaterialFilters({ ...noFilters(), universityId: MINE, professor: "Lee", term: "spring", year: 2025, language: "ko" }, signedIn);
  assert.deepEqual(
    [m.universityId, m.professor, m.term, m.year, m.language, m.sector, m.materialType, m.date],
    [MINE, "Lee", "spring", 2025, "ko", "all", "all", "any"],
  );
});

test("BROWSE_PARAMS names every parameter Browse reads (proxy.ts moves old /?… links to /browse with them)", () => {
  const read = new Set<string>();
  const params = { get: (key: string) => (read.add(key), null) } as unknown as URLSearchParams;
  readBrowseFilters(params, signedIn);
  assert.ok(read.size >= 10, `only ${read.size} parameters read`);
  for (const key of read) assert.ok((BROWSE_PARAMS as readonly string[]).includes(key), `"${key}" is missing from BROWSE_PARAMS`);
});

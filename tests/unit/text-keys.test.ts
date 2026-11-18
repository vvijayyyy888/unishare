// lib/courses.ts: the browser's textKey must match the database's text_key exactly
// (the Professor filter compares them), plus search words, terms and labels.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { courseLabel, searchWords, termOf, termYearLabel, textKey, universityLabel } from "@/lib/courses";

// The newest definition of text_key: the last of these migrations that defines it.
// (Add a file here when a newer migration redefines text_key.)
const DEFINED_IN = ["add_courses.sql", "add_browse_search.sql", "fix_text_key_spaces.sql"];
const textKeySql = DEFINED_IN.map((f) => readFileSync(`supabase/migrations/${f}`, "utf8").match(/create or replace function public\.text_key[\s\S]*?\$\$;/)?.[0])
  .filter(Boolean)
  .at(-1);

const SAMPLES = [
  "CS-201",
  "cs 201",
  "C++",
  "C#",
  "Week 4 — Sorting Algorithms",
  "자료구조ㆍ알고리즘",
  "경성 대학교",
  "Kyungsung University (경성대학교)",
  "  Data   Structures  ",
  "Prof. Kim Min-su",
  "Ｆｕｌｌ－ｗｉｄｔｈ　ＣＳ２０１",
  "café 3.0 «notes»",
  "Kim Minsu",
  "Ideographic　space and﻿bom",
  "",
];

test("textKey matches the database's text_key", async () => {
  assert.ok(textKeySql, "text_key not found in add_browse_search.sql");
  const db = new PGlite();
  await db.exec(textKeySql);
  for (const sample of SAMPLES) {
    const { rows } = await db.query<{ k: string | null }>("select public.text_key($1) as k", [sample]);
    assert.equal(textKey(sample) || null, rows[0].k, `textKey(${JSON.stringify(sample)})`);
  }
});

test("search words: split on spaces and punctuation, one-letter words dropped when there are longer ones", () => {
  assert.deepEqual(searchWords("Data-Str 자료"), ["data", "str", "자료"]);
  assert.deepEqual(searchWords("big o notation"), ["big", "notation"]);
  assert.deepEqual(searchWords("C"), ["c"]);
  assert.deepEqual(searchWords("  "), []);
});

test("term from the date, on the Korean calendar", () => {
  const term = (month: number) => termOf(new Date(2026, month - 1, 15));
  assert.deepEqual([1, 2, 3, 6, 7, 8, 9, 12].map(term), ["winter", "winter", "spring", "spring", "summer", "summer", "fall", "fall"]);
  assert.equal(termYearLabel("fall", 2026), "Fall 2026");
  assert.equal(termYearLabel(null, 2025), "2025");
  assert.equal(termYearLabel(null, null), "");
});

test("labels show both names only when they differ", () => {
  assert.equal(universityLabel({ name: "Kyungsung University", nameKo: "경성대학교" }), "Kyungsung University (경성대학교)");
  assert.equal(universityLabel({ name: "경성대학교", nameKo: "경성대학교" }), "경성대학교");
  assert.equal(courseLabel({ code: "CS201", name: "Data Structures", nameKo: "자료구조" }), "CS201 · Data Structures (자료구조)");
  assert.equal(courseLabel({ code: null, name: "운영체제", nameKo: "운영체제" }), "운영체제");
});

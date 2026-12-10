// Merging Browse's keyword results with matches by meaning (lib/browse-semantic.ts), and the rule that matches
// are only ever loaded through Browse's own query, with its visibility rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addMeaningMatches, meaningFilters, meaningSources, mergeResults, type MeaningSources } from "@/lib/browse-semantic";
import type { Database } from "@/lib/supabase/database.types";
import type { Material, MaterialFilters } from "@/lib/types";

/** Day 1 is the oldest. */
const m = (id: string, day = 1) => ({ id, title: id, uploadedAt: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z` }) as Material;
const ids = (materials: Material[]) => materials.map((x) => x.id);

test("in both lists beats in one; meaning-only matches join the list", () => {
  const keyword = { materials: [m("k1", 3), m("both", 2), m("k2", 1)], total: 3 };
  const r = mergeResults({ keyword, matchIds: ["s1", "both"], found: [m("s1"), m("both", 2)], alsoWorded: new Set(["both"]), exact: [], sort: "newest" });
  assert.deepEqual(ids(r.materials), ["both", "k1", "s1", "k2"]);
  assert.equal(r.total, 4);
  assert.equal(r.related, false);
});

test("exact matches come first, whatever their scores", () => {
  const keyword = { materials: [m("new", 9), m("exact", 2)], total: 2 };
  const r = mergeResults({ keyword, matchIds: ["new", "s1"], found: [m("new", 9), m("s1")], alsoWorded: new Set(["new"]), exact: [m("exact", 2), m("older", 1)], sort: "newest" });
  assert.deepEqual(ids(r.materials), ["exact", "older", "new", "s1"]);
});

test("a match with the words further down the keyword list is not counted twice", () => {
  const keyword = { materials: [m("k1", 5), m("k2", 4)], total: 30 };
  const r = mergeResults({ keyword, matchIds: ["deep", "s1"], found: [m("deep"), m("s1")], alsoWorded: new Set(["deep"]), exact: [], sort: "newest" });
  assert.equal(r.total, 31);
  assert.equal(ids(r.materials)[0], "deep");
});

test("with oldest first chosen, the order is by date", () => {
  const keyword = { materials: [m("k1", 2), m("k2", 6)], total: 2 };
  const r = mergeResults({ keyword, matchIds: ["s1"], found: [m("s1", 4)], alsoWorded: new Set(), exact: [], sort: "oldest" });
  assert.deepEqual(ids(r.materials), ["k1", "s1", "k2"]);
});

const sources = (found: Material[]) => {
  const asked: string[] = [];
  const s: MeaningSources = {
    byIds: async (_ids, withWords) => (asked.push(withWords ? "worded" : "ids"), withWords ? [] : found),
    exact: async () => (asked.push("exact"), []),
  };
  return { s, asked };
};

test("with no matches the keyword results are left alone", async () => {
  const { s, asked } = sources([]);
  assert.equal(await addMeaningMatches({ materials: [m("k1")], total: 1 }, [], s, "newest"), null);
  assert.deepEqual(asked, []);
  assert.equal(await addMeaningMatches({ materials: [], total: 0 }, [{ id: "gone", similarity: 0.9 }], s, "newest"), null, "nothing Browse may show");
});

test("with no keyword results, matches are shown as related", async () => {
  const { s, asked } = sources([m("s2"), m("s1")]);
  const r = await addMeaningMatches({ materials: [], total: 0 }, [{ id: "s1", similarity: 0.9 }, { id: "s2", similarity: 0.7 }], s, "newest");
  assert.deepEqual(ids(r!.materials), ["s1", "s2"], "closest first");
  assert.equal(r!.related, true);
  assert.equal(r!.total, 2);
  assert.deepEqual(asked, ["ids"], "there is nothing exact or worded to look for");
});

const FILTERS: MaterialFilters = { query: "CS 201", sector: "all", materialType: "all", role: "all", date: "any", sort: "newest", visibility: "all", university: "all" };

test("filters that are off are not sent to the meaning search", () => {
  assert.deepEqual(meaningFilters(FILTERS, true), {
    universityId: null, courseId: null, professor: null, year: null, term: null, materialType: null, language: null, sector: null, role: null, date: null, exceptMine: true,
  });
});

test("matches are loaded through Browse's own query: public, active, not your own, with the filters", async () => {
  const queries: [string, ...unknown[]][][] = [];
  const builder = (table: string) => {
    const calls: [string, ...unknown[]][] = [["from", table]];
    queries.push(calls);
    const chain: unknown = new Proxy(
      {},
      {
        get: (_, name: string) =>
          name === "then"
            ? (resolve: (value: unknown) => void) => resolve({ data: table === "courses" ? [{ id: "c1" }] : [], error: null, count: 0 })
            : (...args: unknown[]) => (calls.push([name, ...args]), chain),
      },
    );
    return chain;
  };
  const supabase = { from: builder } as unknown as SupabaseClient<Database>;
  const found = meaningSources(supabase, { ...FILTERS, year: 2026 }, { kind: "exceptUploader", uploaderId: "me" });
  await found.byIds(["x"], false);
  await found.byIds(["x"], true);
  await found.exact();

  const material = queries.filter((q) => q[0][1] === "materials");
  assert.equal(material.length, 5, "by id twice, then title, professor and course code");
  const has = (q: [string, ...unknown[]][], ...call: unknown[]) => q.some((c) => JSON.stringify(c) === JSON.stringify(call));
  for (const q of material) {
    assert.ok(has(q, "eq", "visibility", "public") && has(q, "eq", "moderation_status", "active") && has(q, "neq", "uploader_id", "me") && has(q, "eq", "academic_year", 2026));
  }
  assert.ok(!has(material[0], "like", "search_key", "%cs%"), "without the words");
  assert.ok(has(material[1], "like", "search_key", "%cs%"), "with them");
  assert.ok(has(material[2], "like", "search_key", "|cs201|%"));
  assert.ok(has(material[3], "eq", "professor_key", "cs201"));
  assert.ok(has(material[4], "in", "course_id", ["c1"]));
});

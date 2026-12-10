// Browse's meaning search end to end on the real database rules: materials are embedded (lib/ai/search-embedding.ts)
// into an in-memory Postgres with every migration, searched (lib/ai/semantic-search.ts) and merged with keyword
// results (lib/browse-semantic.ts). The embedding model is a fake that knows a few topics, so words that mean the
// same thing are close and nothing here calls a real AI.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { AiError } from "@/lib/ai/errors";
import { embedMaterial, toSearchMaterial, type SearchEmbedDeps } from "@/lib/ai/search-embedding";
import { createSemanticState, semanticSearch, type SemanticDeps } from "@/lib/ai/semantic-search";
import { addMeaningMatches, type MeaningFilters, type MeaningSources } from "@/lib/browse-semantic";
import { searchWords, textKey } from "@/lib/courses";
import type { Material } from "@/lib/types";
import { createDatabase } from "../../db/harness.mjs";

delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const logged: string[] = [];
console.warn = (...args: unknown[]) => void logged.push(args.join(" "));
console.error = () => {};

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const READER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// Each topic is one direction: a text is close to a search when they are about the same topics.
const TOPICS = [
  ["supply", "demand", "equilibrium", "surplus", "shortage", "price", "prices", "buyers", "sellers", "market", "markets", "elasticity", "economics", "econ"],
  ["stack", "stacks", "queue", "queues", "recursion", "algorithm", "algorithms", "pointers"],
  ["mitosis", "chromosome", "membrane", "enzyme", "cells"],
];
function topicVector(text: string) {
  const v = new Array<number>(768).fill(0);
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) TOPICS.forEach((words, i) => words.includes(word) && v[i]++);
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

let database: Awaited<ReturnType<typeof createDatabase>>;
const ids: Record<string, string> = {};
let econCourse: string;

const query = <T>(who: string, sql: string, params: unknown[] = []) =>
  database.as(who, async () => (await database.db.query<T>(sql, params)).rows) as Promise<T[]>;

const embedDeps: SearchEmbedDeps = {
  store: {
    async material(id) {
      const [row] = await query<Parameters<typeof toSearchMaterial>[0] & { course_id: string | null }>("service", "select * from public.materials where id = $1", [id]);
      if (!row) return null;
      const [course] = await query<{ code: string; name: string; name_ko: null }>("service", "select code, name, name_ko from public.courses where id = $1", [row.course_id]);
      return toSearchMaterial(row, course, null);
    },
    async hash(id) {
      const [row] = await query<{ source_hash: string }>("service", "select source_hash from public.material_embeddings where material_id = $1", [id]);
      return row?.source_hash ?? null;
    },
    async save(row) {
      await query("service", "insert into public.material_embeddings (material_id, embedding, source_hash) values ($1, $2::extensions.vector, $3) on conflict (material_id) do update set embedding = excluded.embedding, source_hash = excluded.source_hash", [row.material_id, row.embedding, row.source_hash]);
    },
    async remove(id) {
      await query("service", "delete from public.material_embeddings where material_id = $1", [id]);
    },
    async claimEmbeddings(count) {
      return (await query<{ ok: boolean }>("service", "select public.claim_embeddings($1) as ok", [count]))[0].ok;
    },
  },
  embed: async (texts) => texts.map(topicVector),
  sleep: async () => {},
};

const NO_FILTERS: MeaningFilters = { universityId: null, courseId: null, professor: null, year: null, term: null, materialType: null, language: null, sector: null, role: null, date: null, exceptMine: false };

const searchDeps = (who: string, embed = async (text: string) => topicVector(text)): SemanticDeps => ({
  ready: async () => (await query("service", "select 1 from public.material_embeddings limit 1")).length > 0,
  claimEmbedding: () => embedDeps.store.claimEmbeddings(1),
  embed,
  async search(vector, f) {
    const rows = await query<{ material_id: string; similarity: number }>(
      who,
      "select * from public.search_materials_semantic(p_query_embedding => $1::extensions.vector, p_course => $2, p_type => $3, p_except_mine => $4)",
      [vector, f.courseId, f.materialType, f.exceptMine],
    );
    return rows.map((r) => ({ id: r.material_id, similarity: r.similarity }));
  },
  now: Date.now,
});

/** What Browse's keyword query does: public, active, every word in search_key, newest first. */
async function browse(who: string, filters: MeaningFilters, where = "true", params: unknown[] = []) {
  const rows = await query<{ id: string; title: string; created_at: Date }>(
    who,
    `select id, title, created_at from public.materials
     where visibility = 'public' and moderation_status = 'active' and ($1::uuid is null or course_id = $1) and (${where})
     order by created_at desc`,
    [filters.courseId, ...params],
  );
  return rows.map((r) => ({ id: r.id, title: r.title, uploadedAt: r.created_at.toISOString() }) as Material);
}
const withWords = (typed: string, from: number) => searchWords(typed).map((_, i) => `search_key like '%' || $${from + i} || '%'`).join(" and ") || "true";

/** A submitted search, as BrowseView runs it. */
async function submit(typed: string, { who = READER, filters = NO_FILTERS, embed = undefined as ((text: string) => Promise<number[]>) | undefined } = {}) {
  const materials = await browse(who, filters, withWords(typed, 2), searchWords(typed));
  const keyword = { materials, total: materials.length };
  const matches = await semanticSearch(who, typed, filters, searchDeps(who, embed), createSemanticState());
  const sources: MeaningSources = {
    byIds: (wanted, worded) =>
      worded
        ? browse(who, filters, `id = any($2) and ${withWords(typed, 3)}`, [wanted, ...searchWords(typed)])
        : browse(who, filters, "id = any($2)", [wanted]),
    exact: () => {
      const key = textKey(typed);
      return browse(who, filters, "search_key like '|' || $2 || '|%' or professor_key = $2 or course_id in (select id from public.courses where code_key = $2)", [key]);
    },
  };
  const merged = await addMeaningMatches(keyword, matches, sources, "newest");
  const shown = merged ?? { ...keyword, related: false };
  return { keyword, matches, titles: shown.materials.map((m) => m.title), related: shown.related, total: shown.total };
}

before(async () => {
  database = await createDatabase();
  await database.migrate();
  for (const [id, email] of [[OWNER, "a@example.com"], [READER, "b@example.com"]]) {
    await database.db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')", [id, email]);
  }
  const [{ id: university }] = (await database.db.query<{ id: string }>("select id from public.universities where name_ko = '부산대학교'")).rows;
  [{ id: econCourse }] = (await database.db.query<{ id: string }>("insert into public.courses (university_id, code, name) values ($1, 'ECON101', 'Principles') returning id", [university])).rows;

  const add = async (title: string, text: string, { course = null as string | null, description = "", visibility = "public", moderation = "active", daysAgo = 0 } = {}) => {
    const [{ id }] = (await database.db.query<{ id: string }>(
      `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at, course_id)
       values ($1, 'Law', 'Lecture', $2, $3, $4, $5, 'f.pdf', 1, $6, now(), $7) returning id`,
      [title, description, visibility, text, `${OWNER}/p/${title}.pdf`, OWNER, course],
    )).rows;
    await database.db.query("update public.materials set moderation_status = $2, created_at = now() - ($3 || ' days')::interval where id = $1", [id, moderation, String(daysAgo)]);
    ids[title] = id;
  };
  const MARKETS = "Equilibrium happens where buyers and sellers agree on a price. A surplus or a shortage moves it.";
  await add("Chapter 4 handout", `${MARKETS} The worked algorithm is on the last page.`, { course: econCourse, daysAgo: 30 });
  await add("Revision sheet", "Equilibrium, surplus, shortage, elasticity: how a market sets prices.", { description: "For the ECON101 market exam" });
  await add("Stacks and queues", "A stack is last in, first out. Recursion uses a stack; queues are first in, first out.");
  await add("Cell division", "Mitosis separates each chromosome; the membrane of the cells pinches.");
  await add("My private markets notes", MARKETS, { visibility: "private" });
  await add("Hidden markets notes", MARKETS, { moderation: "hidden" });

  const outcomes = await Promise.all(Object.values(ids).map((id) => embedMaterial(id, embedDeps)));
  assert.deepEqual(outcomes.sort(), ["embedded", "embedded", "embedded", "embedded", "unlisted", "unlisted"]);
});

test("only public materials were embedded, and an unchanged one is left as it is", async () => {
  const stored = await query<{ material_id: string }>("service", "select material_id from public.material_embeddings");
  assert.equal(stored.length, 4);
  assert.equal(await embedMaterial(ids["Chapter 4 handout"], embedDeps), "unchanged");
});

test("a search with other words finds the material that means it", async () => {
  const r = await submit("notes about supply and demand");
  assert.equal(r.keyword.total, 0, "no material has these words");
  assert.deepEqual(r.titles, ["Revision sheet", "Chapter 4 handout"]);
  assert.equal(r.related, true, "so the results are shown as related");
});

test("an exact course code still comes first", async () => {
  const r = await submit("ECON101");
  assert.equal(r.matches[0].id, ids["Revision sheet"], "by meaning the revision sheet is closer");
  assert.equal(r.keyword.materials[0].title, "Revision sheet", "and by keyword it is newer");
  assert.equal(r.titles[0], "Chapter 4 handout", "but the course's own material is pinned first");
  assert.equal(r.related, false);
});

test("filters narrow the meaning results too", async () => {
  const r = await submit("supply and demand", { filters: { ...NO_FILTERS, courseId: econCourse } });
  assert.deepEqual(r.titles, ["Chapter 4 handout"]);
});

test("private and hidden materials never come back, not even to their owner", async () => {
  for (const who of [READER, OWNER, "anon"]) {
    const r = await submit("supply and demand", { who });
    assert.deepEqual(r.titles, ["Revision sheet", "Chapter 4 handout"], who);
  }
});

test("when embedding fails, the keyword results stand and the search is not logged", async () => {
  logged.length = 0;
  const failing = async () => {
    throw new AiError("busy");
  };
  const r = await submit("stack", { embed: failing });
  assert.deepEqual(r.matches, []);
  assert.deepEqual(r.titles, ["Stacks and queues"]);
  const empty = await submit("notes about supply and demand", { embed: failing });
  assert.deepEqual(empty.titles, []);
  assert.equal(logged.length, 2);
  assert.ok(logged.every((line) => line.includes("busy") && !line.includes("supply") && !line.includes("stack") && !line.includes(READER)), logged.join("; "));
});

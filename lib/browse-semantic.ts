import type { SupabaseClient } from "@supabase/supabase-js";
import { textKey } from "./courses";
import { narrowedMaterials, type MaterialScope } from "./materials";
import type { Database } from "./supabase/database.types";
import type { Material, MaterialFilters, SortOrder } from "./types";

// Browse's search by meaning (add_browse_semantic.sql), in the browser: a submitted search also asks the server
// for the materials closest in meaning (app/api/browse/semantic), and the two lists are merged. Anything that
// goes wrong leaves the keyword results as they are. Typing and suggestions stay keyword only.

/** The shortest search that is also looked up by meaning (characters). */
export const SEMANTIC_MIN_QUERY = 3;
/** Reciprocal rank fusion: how much the very first places count for over the next ones. */
const RRF_K = 60;
const REQUEST_TIMEOUT_MS = 8_000;

export interface Match {
  id: string;
  similarity: number;
}

/** Browse's filters as the meaning search takes them: the same ones searchMaterials applies. */
export interface MeaningFilters {
  universityId: string | null;
  courseId: string | null;
  professor: string | null;
  year: number | null;
  term: string | null;
  materialType: string | null;
  language: string | null;
  sector: string | null;
  role: "student" | "professor" | null;
  date: "24h" | "7d" | "30d" | null;
  exceptMine: boolean;
}

export function meaningFilters(f: MaterialFilters, exceptMine: boolean): MeaningFilters {
  return {
    universityId: f.universityId ?? null,
    courseId: f.courseId ?? null,
    professor: f.professor ?? null,
    year: f.year ?? null,
    term: f.term ?? null,
    materialType: f.materialType === "all" ? null : f.materialType,
    language: f.language ?? null,
    sector: f.sector === "all" ? null : f.sector,
    role: f.role === "all" ? null : f.role,
    date: f.date === "any" ? null : f.date,
    exceptMine,
  };
}

/** The server's matches for a search, or none. Never fails. */
export async function fetchMatches(query: string, filters: MeaningFilters): Promise<Match[]> {
  try {
    const response = await fetch("/api/browse/semantic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, filters }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as { matches?: Match[] };
    return Array.isArray(body.matches) ? body.matches : [];
  } catch {
    return [];
  }
}

/** What the merge reads, besides the keyword results. */
export interface MeaningSources {
  /** The materials among these that Browse would show with the same filters, with or without the typed words. */
  byIds(ids: string[], withWords: boolean): Promise<Material[]>;
  /** The materials whose title, professor or course code is exactly what was typed. */
  exact(): Promise<Material[]>;
}

export interface Keyword {
  /** The first page, in its order. */
  materials: Material[];
  total: number;
}

export interface Merged {
  materials: Material[];
  total: number;
  /** Nothing has the typed words: everything shown is related by meaning. */
  related: boolean;
}

export function meaningSources(supabase: SupabaseClient<Database>, filters: MaterialFilters, scope: MaterialScope): MeaningSources {
  const wordless = { ...filters, query: "" };
  return {
    byIds: (ids, withWords) => narrowedMaterials(supabase, withWords ? filters : wordless, scope, { ids }),
    async exact() {
      const key = textKey(filters.query);
      if (!key) return [];
      const courses = await supabase.from("courses").select("id").eq("code_key", key).limit(20);
      const courseIds = (courses.data ?? []).map((c) => c.id);
      const lists = await Promise.all([
        narrowedMaterials(supabase, wordless, scope, { exactTitle: key }),
        narrowedMaterials(supabase, wordless, scope, { exactProfessor: key }),
        courseIds.length ? narrowedMaterials(supabase, wordless, scope, { courseIds }) : [],
      ]);
      return lists.flat();
    },
  };
}

/**
 * Exact matches first; then everything else by reciprocal rank fusion of its place in the keyword list and its
 * place by meaning. With "oldest first" chosen, by date instead, so the chosen order holds.
 */
export function mergeResults({
  keyword,
  matchIds,
  found,
  alsoWorded,
  exact,
  sort,
}: {
  keyword: Keyword;
  /** The meaning search's ids, closest first. */
  matchIds: string[];
  /** The matched materials Browse may show. */
  found: Material[];
  /** Those of them that also have the typed words. */
  alsoWorded: Set<string>;
  exact: Material[];
  sort: SortOrder;
}): Merged {
  const byId = new Map([...found, ...keyword.materials, ...exact].map((m) => [m.id, m]));
  const keywordRank = new Map(keyword.materials.map((m, i) => [m.id, i + 1]));
  // A match with the words that is further down the keyword list than its first page.
  for (const id of alsoWorded) if (!keywordRank.has(id) && byId.has(id)) keywordRank.set(id, keyword.materials.length + 1);
  const meaningRank = new Map(matchIds.filter((id) => byId.has(id)).map((id, i) => [id, i + 1]));

  const place = (ranks: Map<string, number>, id: string) => ranks.get(id) ?? Number.MAX_SAFE_INTEGER;
  const score = (id: string) =>
    (keywordRank.has(id) ? 1 / (RRF_K + keywordRank.get(id)!) : 0) + (meaningRank.has(id) ? 1 / (RRF_K + meaningRank.get(id)!) : 0);
  const age = (a: string, b: string) => byId.get(a)!.uploadedAt.localeCompare(byId.get(b)!.uploadedAt);

  const exactIds = [...new Set(exact.map((m) => m.id))].sort((a, b) => (sort === "oldest" ? age(a, b) : age(b, a)));
  const pinned = new Set(exactIds);
  const rest = [...byId.keys()]
    .filter((id) => !pinned.has(id))
    .sort((a, b) => (sort === "oldest" ? age(a, b) : score(b) - score(a) || place(keywordRank, a) - place(keywordRank, b) || place(meaningRank, a) - place(meaningRank, b)));

  const materials = [...exactIds, ...rest].map((id) => byId.get(id)!);
  // Found by meaning only: not counted in the keyword total.
  const extra = [...meaningRank.keys()].filter((id) => !keywordRank.has(id) && !pinned.has(id)).length;
  return { materials, total: Math.max(keyword.total + extra, materials.length), related: keyword.total === 0 && materials.length > 0 };
}

/** The keyword results with the meaning matches merged in, or null to leave them as they are. */
export async function addMeaningMatches(keyword: Keyword, matches: Match[], sources: MeaningSources, sort: SortOrder): Promise<Merged | null> {
  if (!matches.length) return null;
  const matchIds = matches.map((m) => m.id);
  // With no keyword results there is nothing that has the words, and nothing exact.
  const none = keyword.total === 0;
  const [found, worded, exact] = await Promise.all([
    sources.byIds(matchIds, false),
    none ? [] : sources.byIds(matchIds, true),
    none ? [] : sources.exact(),
  ]);
  const merged = mergeResults({ keyword, matchIds, found, alsoWorded: new Set(worded.map((m) => m.id)), exact, sort });
  return merged.materials.length ? merged : null;
}

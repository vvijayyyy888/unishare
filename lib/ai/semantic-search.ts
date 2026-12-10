import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SEMANTIC_MIN_QUERY, type Match, type MeaningFilters } from "../browse-semantic";
import { DATE_WINDOW_MS } from "../materials";
import { createAdminClient } from "../supabase/admin";
import type { Database } from "../supabase/database.types";
import { apiKeyFor } from "./config";
import { embed, searchQueryInput, vectorLiteral } from "./embeddings";
import { AiError } from "./errors";

// The query side of Browse's meaning search (app/api/browse/semantic): the search is embedded and compared with
// the materials' embeddings under the searcher's own row level security. It costs no student's daily AI limit.
// A per-user limit, a short cache of query embeddings and the site-wide embedding cap bound it. Any problem
// gives no matches, and Browse shows its keyword results. What was searched is never logged.

export const SEMANTIC = {
  /** Matches by meaning merged into a search. */
  results: 20,
  maxQueryChars: 200,
  /** Searches a signed-in user may have looked up by meaning (on one server instance). */
  perMinute: 20,
  perHour: 100,
  /** How long a query's embedding is reused, and how many are kept. */
  cacheMs: 10 * 60_000,
  cacheEntries: 500,
  timeoutMs: 5_000,
} as const;

export interface SemanticDeps {
  /** False before the migration and while no material has an embedding: then nothing is sent anywhere. */
  ready(): Promise<boolean>;
  /** One embedding against today's site-wide cap. */
  claimEmbedding(): Promise<boolean>;
  embed(text: string): Promise<number[]>;
  search(vector: string, filters: MeaningFilters): Promise<Match[]>;
  now(): number;
}

export const createSemanticState = () => ({
  vectors: new Map<string, { vector: string; at: number }>(),
  /** When each user's recent searches were. */
  searches: new Map<string, number[]>(),
});
type State = ReturnType<typeof createSemanticState>;
const shared = createSemanticState();

const HOUR = 3_600_000;

/** Count this search, unless the user is over a limit. */
function allow(searches: State["searches"], userId: string, now: number) {
  const recent = (searches.get(userId) ?? []).filter((at) => now - at < HOUR);
  const ok = recent.length < SEMANTIC.perHour && recent.filter((at) => now - at < 60_000).length < SEMANTIC.perMinute;
  if (ok) recent.push(now);
  searches.set(userId, recent);
  // Users who haven't searched for an hour are forgotten.
  if (searches.size > 5_000) for (const [id, times] of searches) if (now - (times.at(-1) ?? 0) >= HOUR) searches.delete(id);
  return ok;
}

export async function semanticSearch(userId: string, query: string, filters: MeaningFilters, deps: SemanticDeps, state: State = shared): Promise<Match[]> {
  const text = Array.from(query.normalize("NFC").replace(/\s+/g, " ").trim()).slice(0, SEMANTIC.maxQueryChars).join("");
  if (Array.from(text).length < SEMANTIC_MIN_QUERY) return [];
  try {
    if (!(await deps.ready())) return [];
    const now = deps.now();
    if (!allow(state.searches, userId, now)) return [];

    const key = text.toLowerCase();
    const kept = state.vectors.get(key);
    let vector = kept && now - kept.at < SEMANTIC.cacheMs ? kept.vector : null;
    if (!vector) {
      if (!(await deps.claimEmbedding())) return [];
      vector = vectorLiteral(await deps.embed(searchQueryInput(text)));
      state.vectors.delete(key);
      state.vectors.set(key, { vector, at: now });
      // The oldest goes first.
      if (state.vectors.size > SEMANTIC.cacheEntries) state.vectors.delete(state.vectors.keys().next().value!);
    }
    return await deps.search(vector, filters);
  } catch (err) {
    const code = err instanceof AiError ? err.code : ((err as { code?: string }).code ?? (err as Error).name);
    console.warn("[search] meaning search unavailable:", code);
    return [];
  }
}

const failed = (code: string) => Object.assign(new Error("search failed"), { code });

/** Null without the service role key or the Gemini key. `supabase` is the searcher's own client. */
export function defaultSemanticDeps(supabase: SupabaseClient<Database>): SemanticDeps | null {
  const admin = createAdminClient();
  if (!admin || !apiKeyFor("gemini")) return null;
  return {
    async ready() {
      const { data, error } = await admin.from("material_embeddings").select("material_id").limit(1);
      return !error && !!data?.length;
    },
    async claimEmbedding() {
      const { data, error } = await admin.rpc("claim_embeddings", { p_count: 1 });
      if (error) throw failed(error.code);
      return !!data;
    },
    embed: async (text) => (await embed([text], AbortSignal.timeout(SEMANTIC.timeoutMs)))[0],
    async search(vector, filters) {
      const window = filters.date ? DATE_WINDOW_MS[filters.date] : null;
      const { data, error } = await supabase.rpc("search_materials_semantic", {
        p_query_embedding: vector,
        p_match_count: SEMANTIC.results,
        p_university: filters.universityId,
        p_course: filters.courseId,
        p_professor: filters.professor,
        p_year: filters.year,
        p_term: filters.term,
        p_type: filters.materialType,
        p_language: filters.language,
        p_sector: filters.sector,
        p_role: filters.role,
        p_since: window ? new Date(Date.now() - window).toISOString() : null,
        p_except_mine: filters.exceptMine,
      });
      if (error) throw failed(error.code);
      return (data ?? []).map((row) => ({ id: row.material_id, similarity: row.similarity }));
    },
    now: Date.now,
  };
}

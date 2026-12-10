import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "../supabase/admin";
import type { Database } from "../supabase/database.types";
import { embed, queryInput, vectorLiteral } from "./embeddings";
import type { Excerpt } from "./excerpts";
import type { IndexStatus } from "./material-index";
import type { AiMessage } from "./provider";

// Finding the parts of a long material that a question is about. The search runs with the student's own client,
// so row level security decides what can come back: chunks of materials they can't read never do.

/** The most excerpts sent with one question. */
const MATCH_COUNT = 8;
/** Searching that takes longer than this isn't worth waiting for. */
const EMBED_TIMEOUT_MS = 8_000;

type Client = SupabaseClient<Database>;

export interface RetrievalDeps {
  /** Counts the question's embedding against the site-wide daily cap (not against the student). */
  claim(): Promise<boolean>;
  embed(texts: string[], signal?: AbortSignal): Promise<number[][]>;
}

const defaultDeps: RetrievalDeps = {
  claim: async () => {
    const admin = createAdminClient();
    if (!admin) return false;
    const { data, error } = await admin.rpc("claim_embeddings", { p_count: 1 });
    if (error) console.warn("[retrieval] couldn't count the question's embedding", error.message);
    return !!data;
  },
  embed,
};

/** Where a material's processing stands; null when it hasn't been processed (or the database isn't ready). */
export async function indexStatus(supabase: Client, materialId: string): Promise<IndexStatus | null> {
  const { data, error } = await supabase.from("material_index").select("status").eq("material_id", materialId).maybeSingle();
  if (error) {
    // Before add_tutor_retrieval.sql there is no table: the tutor works as it did.
    if (error.code !== "PGRST205" && error.code !== "42P01") console.warn("[retrieval] couldn't read the index status", error.message);
    return null;
  }
  return data?.status ?? null;
}

/** What to search for: the question, with the one before it when it's short ("and the second one?"). */
export function searchQuestion(conversation: AiMessage[]): string {
  const asked = conversation.filter((m) => m.role === "user").map((m) => m.content.trim());
  const last = asked.at(-1) ?? "";
  return last.length < 100 && asked.length > 1 ? `${asked.at(-2)}\n${last}` : last;
}

/**
 * The excerpts that fit the question best, best first. Empty when they can't be had (not processed, cap reached,
 * the model or database failed): the tutor then reads the material as before, so this never throws.
 */
export async function retrieveExcerpts(
  supabase: Client,
  materialId: string,
  conversation: AiMessage[],
  signal?: AbortSignal,
  deps: RetrievalDeps = defaultDeps,
): Promise<Excerpt[]> {
  try {
    const question = searchQuestion(conversation);
    if (!question || !(await deps.claim())) return [];
    const timeout = AbortSignal.timeout(EMBED_TIMEOUT_MS);
    const [vector] = await deps.embed([queryInput(question)], signal ? AbortSignal.any([signal, timeout]) : timeout);
    const { data, error } = await supabase.rpc("match_material_chunks", {
      p_material_id: materialId,
      p_query_embedding: vectorLiteral(vector),
      p_query_text: question,
      p_match_count: MATCH_COUNT,
    });
    if (error) throw new Error(error.message);
    if (!data?.length) return [];
    // File names only matter when there are several files: page numbers start over in each.
    const files = await supabase.from("material_files").select("id, file_name").eq("material_id", materialId);
    const names = new Map((files.data && files.data.length > 1 ? files.data : []).map((f) => [f.id, f.file_name]));
    return data.map((row) => ({
      chunkIndex: row.chunk_index,
      fileId: row.file_id,
      fileName: row.file_id ? names.get(row.file_id) : undefined,
      page: row.page,
      pageEnd: row.page_end,
      content: row.content,
    }));
  } catch (err) {
    if (!signal?.aborted) console.warn("[retrieval] search failed; reading the material instead", err);
    return [];
  }
}

// Embedding the materials uploaded before Browse's meaning search (scripts/backfill-search-embeddings.ts):
// what it would take, and doing it.

import { EMBEDDING, vectorLiteral } from "./embeddings";
import { AiError } from "./errors";
import { DOLLARS_PER_MILLION_TOKENS } from "./material-backfill";
import { searchText, sourceHash, withRetries, type SearchEmbedDeps, type SearchMaterial } from "./search-embedding";

export interface SearchCandidate {
  id: string;
  material: SearchMaterial;
  /** The hash of the stored embedding, or null. */
  storedHash: string | null;
}

/** Between English (about 4 characters a token) and Korean (about 1.5). */
const CHARS_PER_TOKEN = 3;

export function planSearchBackfill(candidates: SearchCandidate[]) {
  const listed = candidates.filter((c) => c.material.listed);
  const todo = listed
    .map((c) => {
      const input = searchText(c.material);
      return { id: c.id, input, hash: sourceHash(input), stored: c.storedHash };
    })
    .filter((c) => c.hash !== c.stored);
  const tokens = todo.reduce((sum, c) => sum + Math.ceil(c.input.length / CHARS_PER_TOKEN), 0);
  return {
    todo,
    /** Private, hidden or removed: never embedded. */
    unlisted: candidates.length - listed.length,
    upToDate: listed.length - todo.length,
    /** One embedding for each material: what counts against the daily cap. */
    requests: Math.ceil(todo.length / EMBEDDING.batchSize),
    tokens,
    dollars: (tokens / 1_000_000) * DOLLARS_PER_MILLION_TOKENS,
  };
}

/** Embed what the plan lists, a batch at a time, until done or today's cap is used up. */
export async function runSearchBackfill(todo: ReturnType<typeof planSearchBackfill>["todo"], deps: SearchEmbedDeps, log: (line: string) => void) {
  let embedded = 0;
  let failed = 0;
  let stopped: "limit" | "not_configured" | null = null;
  for (let from = 0; from < todo.length && !stopped; from += EMBEDDING.batchSize) {
    const batch = todo.slice(from, from + EMBEDDING.batchSize);
    try {
      if (!(await deps.store.claimEmbeddings(batch.length))) {
        stopped = "limit";
        break;
      }
      const vectors = await withRetries(() => deps.embed(batch.map((c) => c.input)), deps.sleep);
      for (const [i, c] of batch.entries()) {
        await deps.store.save({ material_id: c.id, embedding: vectorLiteral(vectors[i]), source_hash: c.hash });
        embedded++;
      }
    } catch (err) {
      failed += batch.length;
      log(`A batch failed: ${err instanceof Error ? err.message : err}`);
      if (err instanceof AiError && err.code === "not_configured") stopped = "not_configured";
    }
    log(`${Math.min(from + batch.length, todo.length)}/${todo.length} done`);
  }
  return { embedded, failed, stopped };
}

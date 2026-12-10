// What preparing the materials uploaded before retrieval would take (scripts/backfill-material-index.ts). Pure.

import { RETRIEVAL_MIN_CHARS } from "../tutor-limits";
import { CHUNK_SETTINGS } from "./chunking";
import { EMBEDDING } from "./embeddings";
import type { IndexStatus } from "./material-index";

/** gemini-embedding-2, US dollars per million tokens of text (check the current price before a large run). */
export const DOLLARS_PER_MILLION_TOKENS = 0.2;
/** A "pending" run older than this has stopped (the same as claim_material_index). */
const STALE_MS = 10 * 60_000;

export interface Candidate {
  id: string;
  /** Length of the material's text. */
  chars: number;
  status: IndexStatus | null;
  updatedAt: string | null;
}

/** About 4 characters a token, and each chunk repeats a little of the one before. */
export const estimateChunks = (chars: number) => Math.ceil(chars / ((CHUNK_SETTINGS.targetTokens - CHUNK_SETTINGS.overlapTokens) * 4));

export function planBackfill(candidates: Candidate[], now = Date.now()) {
  const long = candidates.filter((c) => c.chars >= RETRIEVAL_MIN_CHARS);
  const running = (c: Candidate) => c.status === "pending" && now - Date.parse(c.updatedAt ?? "") < STALE_MS;
  const todo = long.filter((c) => c.status !== "ready" && !running(c));
  const chunks = todo.map((c) => estimateChunks(c.chars));
  const total = chunks.reduce((sum, n) => sum + n, 0);
  const tokens = total * CHUNK_SETTINGS.targetTokens;
  return {
    todo,
    short: candidates.length - long.length,
    ready: long.filter((c) => c.status === "ready").length,
    running: long.filter(running).length,
    /** One embedding for each chunk: what counts against the daily cap. */
    chunks: total,
    requests: chunks.reduce((sum, n) => sum + Math.ceil(n / EMBEDDING.batchSize), 0),
    tokens,
    dollars: (tokens / 1_000_000) * DOLLARS_PER_MILLION_TOKENS,
  };
}

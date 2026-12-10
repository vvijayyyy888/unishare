import "server-only";
import { geminiEmbed } from "./provider";

/**
 * The embedding model for retrieval: gemini-embedding-2, Google's current one (text is billed per token),
 * with 768 numbers per vector, one of the sizes Google recommends. Vectors from different models can't be
 * compared: changing either value re-indexes materials (lib/ai/material-index.ts).
 */
export const EMBEDDING = {
  model: "gemini-embedding-2",
  dimensions: 768,
  /** Texts per request: small enough for per-minute token limits. */
  batchSize: 20,
} as const;

// This model takes its task as part of the text (it ignores a task type setting).
export const documentInput = (title: string, text: string) => `title: ${title.replace(/[|\s]+/g, " ").trim() || "none"} | text: ${text}`;
export const queryInput = (question: string) => `task: question answering | query: ${question}`;
/** A search typed in Browse (the tutor's questions use queryInput). */
export const searchQueryInput = (query: string) => `task: search result | query: ${query}`;

/** One vector for each text, in order. Server only: uses GEMINI_API_KEY. */
export const embed = (texts: string[], signal?: AbortSignal) =>
  geminiEmbed(texts, { model: EMBEDDING.model, dimensions: EMBEDDING.dimensions, signal });

/** A vector as Postgres reads it. */
export const vectorLiteral = (vector: number[]) => `[${vector.join(",")}]`;

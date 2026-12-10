import "server-only";
import { createHash } from "node:crypto";
import { cleanExtractedText } from "../clean-text";
import { BUCKET } from "../materials";
import { createAdminClient } from "../supabase/admin";
import { RETRIEVAL_MIN_CHARS } from "../tutor-limits";
import { CHUNK_SETTINGS, chunkPages, pagesFromMarkers, type Chunk, type PageText } from "./chunking";
import { apiKeyFor } from "./config";
import { documentInput, embed, EMBEDDING, vectorLiteral } from "./embeddings";
import { AiError } from "./errors";
import { readPdfPages } from "./pdf-pages";

// A long material is prepared for the tutor's search: its text is cut into chunks, each chunk gets an embedding,
// and both are stored (supabase/migrations/add_tutor_retrieval.sql). Server only: it works with the service role,
// so callers decide who may ask for it (the route checks the owner; the tutor, that the material is readable).
// It costs no student's daily AI limit; a site-wide cap on embeddings bounds it instead.

/** Bump to split every material again. */
const INDEX_VERSION = "v1";
/** Waits before the two retries of a request that failed (rate limits are per minute). */
const RETRY_DELAYS_MS = [2_000, 15_000];
const EMBED_TIMEOUT_MS = 30_000;

export type IndexStatus = "pending" | "ready" | "failed";
/** "short": sent whole instead. "limit": today's cap is used up. "busy": rate limited, or another run has it. */
export type IndexOutcome = "ready" | "short" | "busy" | "limit" | "failed" | "unavailable";

export interface IndexedMaterial {
  title: string;
  text: string;
  fileName: string;
  filePath: string;
}

export interface IndexedFile {
  id: string;
  fileName: string;
  filePath: string;
  text: string;
}

export interface ChunkRow {
  material_id: string;
  file_id: string | null;
  chunk_index: number;
  page: number | null;
  page_end: number | null;
  content: string;
  embedding: string;
}

/** What processing reads and writes. */
export interface IndexStore {
  material(id: string): Promise<IndexedMaterial | null>;
  /** In their order. */
  files(id: string): Promise<IndexedFile[]>;
  status(id: string): Promise<{ status: IndexStatus; sourceHash: string | null } | null>;
  /** False when there's nothing to do or another run has the material. */
  claim(id: string, hash: string, retryFailed: boolean): Promise<boolean>;
  chunks(id: string): Promise<Omit<ChunkRow, "material_id" | "embedding">[]>;
  /** All of a material's chunks, or those from `fromIndex` on. */
  deleteChunks(id: string, fromIndex?: number): Promise<void>;
  insertChunks(rows: ChunkRow[]): Promise<void>;
  /** Changes the status only while it is still about `hash`: false once the text has changed. */
  setStatus(id: string, hash: string, patch: { status: IndexStatus; chunks?: number; error?: string | null }): Promise<boolean>;
  claimEmbeddings(count: number): Promise<boolean>;
  download(path: string): Promise<Uint8Array>;
  /** Forget a material that doesn't need searching. */
  remove(id: string): Promise<void>;
}

export interface IndexDeps {
  store: IndexStore;
  embed(texts: string[]): Promise<number[][]>;
  readPdf(data: Uint8Array): Promise<string[]>;
  sleep(ms: number): Promise<unknown>;
}

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

function check<T>(what: string, result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.code ?? ""} ${result.error.message}`.trim());
  return result.data;
}

export function adminStore(admin: Admin): IndexStore {
  return {
    async material(id) {
      const row = check("read material", await admin.from("materials").select("title, extracted_text, file_name, file_path").eq("id", id).maybeSingle());
      return row && { title: row.title, text: row.extracted_text, fileName: row.file_name, filePath: row.file_path };
    },
    async files(id) {
      const rows = check("read files", await admin.from("material_files").select("id, file_name, file_path, extracted_text").eq("material_id", id).order("sort_order"));
      return (rows ?? []).map((f) => ({ id: f.id, fileName: f.file_name, filePath: f.file_path, text: f.extracted_text }));
    },
    async status(id) {
      const row = check("read status", await admin.from("material_index").select("status, source_hash").eq("material_id", id).maybeSingle());
      return row && { status: row.status, sourceHash: row.source_hash };
    },
    async claim(id, hash, retryFailed) {
      return !!check("claim material", await admin.rpc("claim_material_index", { p_material_id: id, p_source_hash: hash, p_retry_failed: retryFailed }));
    },
    async chunks(id) {
      const all: Awaited<ReturnType<IndexStore["chunks"]>> = [];
      // The API returns at most 1,000 rows at a time.
      for (let from = 0; ; from += 1000) {
        const rows = check(
          "read chunks",
          await admin.from("material_chunks").select("file_id, chunk_index, page, page_end, content").eq("material_id", id).order("chunk_index").range(from, from + 999),
        );
        all.push(...(rows ?? []));
        if ((rows?.length ?? 0) < 1000) return all;
      }
    },
    async deleteChunks(id, fromIndex = 0) {
      check("delete chunks", await admin.from("material_chunks").delete().eq("material_id", id).gte("chunk_index", fromIndex));
    },
    async insertChunks(rows) {
      check("save chunks", await admin.from("material_chunks").upsert(rows, { onConflict: "material_id,chunk_index" }));
    },
    async setStatus(id, hash, patch) {
      const rows = check(
        "save status",
        await admin
          .from("material_index")
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq("material_id", id)
          .eq("source_hash", hash)
          .select("material_id"),
      );
      return !!rows?.length;
    },
    async claimEmbeddings(count) {
      return !!check("claim embeddings", await admin.rpc("claim_embeddings", { p_count: count }));
    },
    async download(path) {
      const file = check("download", await admin.storage.from(BUCKET).download(path));
      if (!file) throw new Error("download: no file");
      return new Uint8Array(await file.arrayBuffer());
    },
    async remove(id) {
      check("delete chunks", await admin.from("material_chunks").delete().eq("material_id", id));
      check("delete status", await admin.from("material_index").delete().eq("material_id", id));
    },
  };
}

/** Null when this server can't do it (no service role key or no Gemini key). */
export function defaultIndexDeps(): IndexDeps | null {
  const admin = createAdminClient();
  if (!admin || !apiKeyFor("gemini")) return null;
  return {
    store: adminStore(admin),
    embed: (texts) => embed(texts, AbortSignal.timeout(EMBED_TIMEOUT_MS)),
    readPdf: readPdfPages,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

/**
 * Pages read again from a PDF are used only when they hold the text saved at upload (not so for a scanned PDF,
 * whose text came from text recognition): samples of the saved text are looked up in them, ignoring spacing.
 */
export function pagesMatchText(pages: string[], text: string): boolean {
  const size = 40;
  const saved = text.replace(/\s+/g, "");
  const read = pages.join("").replace(/\s+/g, "");
  if (saved.length < size || read.length < size) return false;
  const samples = Math.min(20, Math.floor(saved.length / size));
  const step = samples > 1 ? (saved.length - size) / (samples - 1) : 0;
  let found = 0;
  for (let i = 0; i < samples; i++) {
    const at = Math.round(i * step);
    if (read.includes(saved.slice(at, at + size))) found++;
  }
  return found / samples >= 0.8;
}

/**
 * cleanExtractedText over all pages at once (headers repeated on every page are only found that way), with the
 * pages marked by lines it keeps and can't write itself.
 */
function tidyPages(pages: PageText[]): PageText[] {
  const marked = pages.map((p) => (p.page === null ? p.text : `## ⟦page ${p.page}⟧\n\n${p.text}`)).join("\n\n");
  const parts = cleanExtractedText(marked).split(/^## ⟦page (\d+)⟧$/m);
  const tidied: PageText[] = parts[0].trim() ? [{ page: null, text: parts[0] }] : [];
  for (let i = 1; i < parts.length; i += 2) tidied.push({ page: Number(parts[i]), text: parts[i + 1] ?? "" });
  return tidied;
}

interface Source {
  fileId: string | null;
  fileName: string;
  path: string;
  text: string;
}

/** Page numbers come from the PDF itself, or from text recognition's page marks. Otherwise there are none. */
async function pagesOf(source: Source, deps: IndexDeps): Promise<PageText[]> {
  if (!/\.pdf$/i.test(source.fileName)) return tidyPages([{ page: null, text: source.text }]);
  try {
    const read = await deps.readPdf(await deps.store.download(source.path));
    if (pagesMatchText(read, source.text)) return tidyPages(read.map((text, i) => ({ page: i + 1, text })));
  } catch (err) {
    console.warn("[retrieval] couldn't read a PDF's pages; indexing its text without them", err);
  }
  return tidyPages(pagesFromMarkers(source.text));
}

interface Piece extends Chunk {
  fileId: string | null;
  /** What the embedding is told the chunk comes from. */
  title: string;
}

// The database refuses NUL and half of a surrogate pair.
const storable = (text: string) => text.replace(/\u0000/g, "").replace(/\p{Surrogate}/gu, "�").slice(0, 12_000);

/** The chunks of every file of a material, in order. */
async function split(material: IndexedMaterial, files: IndexedFile[], deps: IndexDeps): Promise<Piece[]> {
  const withText = files.filter((f) => f.text.trim());
  const sources: Source[] = withText.length
    ? withText.map((f) => ({ fileId: f.id, fileName: f.fileName, path: f.filePath, text: f.text }))
    : // A material from before files had rows of their own.
      [{ fileId: null, fileName: material.fileName, path: material.filePath, text: material.text }];
  const pieces: Piece[] = [];
  for (const source of sources) {
    const title = sources.length > 1 ? `${material.title}, ${source.fileName}` : material.title;
    for (const chunk of chunkPages(await pagesOf(source, deps))) {
      const content = storable(chunk.content);
      if (content) pieces.push({ ...chunk, content, fileId: source.fileId, title });
    }
  }
  return pieces;
}

/** Of everything the chunks are made from, so unchanged materials are left alone. */
function fingerprint(material: IndexedMaterial, files: IndexedFile[]): string {
  const source = [INDEX_VERSION, CHUNK_SETTINGS, EMBEDDING.model, EMBEDDING.dimensions, material.text, files.map((f) => [f.id, f.filePath, f.text])];
  return createHash("sha256").update(JSON.stringify(source)).digest("hex");
}

async function withRetries<T>(fn: () => Promise<T>, sleep: IndexDeps["sleep"]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const temporary = !(err instanceof AiError) || err.code === "busy" || err.code === "failed";
      if (!temporary || attempt >= RETRY_DELAYS_MS.length) throw err;
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * Split, embed and store one material, or leave it be if that's done. Safe to call at any time: a run that
 * stopped part of the way (time limit, rate limit, daily cap) continues with the chunks that are missing.
 */
export async function indexMaterial(
  materialId: string,
  options: { retryFailed?: boolean } = {},
  deps: IndexDeps | null = defaultIndexDeps(),
): Promise<IndexOutcome> {
  if (!deps) return "unavailable";
  const { store } = deps;
  let hash: string | null = null; // set once this run has the material
  try {
    const material = await store.material(materialId);
    if (!material) return "unavailable";
    if (material.text.trim().length < RETRIEVAL_MIN_CHARS) {
      await store.remove(materialId);
      return "short";
    }
    const files = await store.files(materialId);
    const current = fingerprint(material, files);
    const before = await store.status(materialId);
    if (before?.status === "ready" && before.sourceHash === current) return "ready";
    if (!(await store.claim(materialId, current, options.retryFailed ?? false))) return before?.status === "failed" ? "failed" : "busy";
    hash = current;
    // The text changed: the old chunks go first.
    if (before && before.sourceHash !== current) await store.deleteChunks(materialId);

    const pieces = await split(material, files, deps);
    if (!pieces.length) {
      await store.remove(materialId);
      return "short";
    }
    await store.deleteChunks(materialId, pieces.length);
    const stored = new Map((await store.chunks(materialId)).map((c) => [c.chunk_index, c]));
    const missing = pieces
      .map((piece, index) => ({ ...piece, index }))
      .filter((p) => {
        const c = stored.get(p.index);
        return !c || c.content !== p.content || c.file_id !== p.fileId || c.page !== p.page || c.page_end !== p.pageEnd;
      });

    for (let at = 0; at < missing.length; at += EMBEDDING.batchSize) {
      const batch = missing.slice(at, at + EMBEDDING.batchSize);
      // Keeps this run's claim fresh, and stops it when the text has changed meanwhile.
      if (!(await store.setStatus(materialId, hash, { status: "pending" }))) return "busy";
      if (!(await store.claimEmbeddings(batch.length))) {
        await store.setStatus(materialId, hash, { status: "pending", error: "daily_limit" });
        return "limit";
      }
      const vectors = await withRetries(() => deps.embed(batch.map((p) => documentInput(p.title, p.content))), deps.sleep);
      await store.insertChunks(
        batch.map((p, i) => ({
          material_id: materialId,
          file_id: p.fileId,
          chunk_index: p.index,
          page: p.page,
          page_end: p.pageEnd,
          content: p.content,
          embedding: vectorLiteral(vectors[i]),
        })),
      );
    }
    return (await store.setStatus(materialId, hash, { status: "ready", chunks: pieces.length, error: null })) ? "ready" : "busy";
  } catch (err) {
    console.error(`[retrieval] couldn't index material ${materialId}`, err);
    if (!hash) return "unavailable";
    const code = err instanceof AiError ? err.code : "failed";
    // A rate limit passes: left "pending", so a later question continues where this stopped.
    const status: IndexStatus = code === "busy" ? "pending" : "failed";
    await store.setStatus(materialId, hash, { status, error: code }).catch(() => false);
    return status === "failed" ? "failed" : "busy";
  }
}

import "server-only";
import { createHash } from "node:crypto";
import { cleanExtractedText } from "../clean-text";
import { createAdminClient } from "../supabase/admin";
import { apiKeyFor } from "./config";
import { documentInput, embed, EMBEDDING, vectorLiteral } from "./embeddings";
import { AiError } from "./errors";

// Browse's meaning search: each public material gets one embedding of a short text about it
// (supabase/migrations/add_browse_semantic.sql). Server only: it works with the service role, so callers decide
// who may ask for it (the route checks the owner). Nothing new is generated for it: a saved summary is used if
// there is one, otherwise the start of the material's own text. It costs no student's daily AI limit; the
// site-wide cap on embeddings bounds it.

/** Bump to embed every material again. */
const RECIPE_VERSION = "b1";
/** How much of the saved summary, or else of the material's text, goes in. */
export const ABOUT_CHARS = 1_000;
const DESCRIPTION_CHARS = 1_000;
/** Cleaning looks at this much of a long text: enough to be left with ABOUT_CHARS. */
const RAW_CHARS = 6_000;
/** Waits before the two retries of a request that failed (rate limits are per minute). */
const RETRY_DELAYS_MS = [2_000, 15_000];
const EMBED_TIMEOUT_MS = 30_000;

const LANGUAGES: Record<string, string> = { en: "English", ko: "Korean", mixed: "Korean and English" };

export interface SearchMaterial {
  title: string;
  /** Code and name of the course, or the text typed for it. */
  course: string | null;
  university: string | null;
  professor: string | null;
  materialType: string;
  language: string | null;
  description: string;
  text: string;
  /** The newest saved study summary (ai_outputs), if any. */
  summary: unknown;
  /** Public and active: the only materials Browse shows. */
  listed: boolean;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const clip = (text: string, max: number) => Array.from(text).slice(0, max).join("");

/** What a saved study summary says the material is about: its topic, purpose and section headings. */
function fromSummary(result: unknown) {
  const summary = result as { overview?: { topic?: unknown; purpose?: unknown }; sections?: unknown } | null | undefined;
  const sections = Array.isArray(summary?.sections) ? (summary.sections as { heading?: unknown }[]).map((s) => s?.heading) : [];
  return oneLine([summary?.overview?.topic, summary?.overview?.purpose, ...sections].filter((part): part is string => typeof part === "string").join(". "));
}

function about(material: SearchMaterial) {
  const summary = fromSummary(material.summary);
  if (summary) return clip(summary, ABOUT_CHARS);
  // "## Page 3" marks (scans and slides) say nothing about the material.
  const text = cleanExtractedText(material.text.slice(0, RAW_CHARS)).replace(/^## Page \d+$/gm, "");
  return clip(oneLine(text), ABOUT_CHARS);
}

/** The one text embedded for a material, in the embedding model's document format. */
export function searchText(material: SearchMaterial) {
  const description = clip(oneLine(material.description), DESCRIPTION_CHARS);
  const lines = [
    material.course && `Course: ${oneLine(material.course)}`,
    material.university && `University: ${oneLine(material.university)}`,
    material.professor && `Professor: ${oneLine(material.professor)}`,
    `Type: ${material.materialType}`,
    LANGUAGES[material.language ?? ""] && `Language: ${LANGUAGES[material.language ?? ""]}`,
    description && `Description: ${description}`,
    about(material),
  ];
  return documentInput(material.title, lines.filter(Boolean).join("\n"));
}

export const sourceHash = (input: string) =>
  createHash("sha256").update(JSON.stringify([RECIPE_VERSION, EMBEDDING.model, EMBEDDING.dimensions, input])).digest("hex");

export interface SearchRow {
  material_id: string;
  embedding: string;
  source_hash: string;
}

/** What the job reads and writes. */
export interface SearchStore {
  material(id: string): Promise<SearchMaterial | null>;
  /** The hash of what is stored for a material, or null. */
  hash(id: string): Promise<string | null>;
  save(row: SearchRow): Promise<void>;
  remove(id: string): Promise<void>;
  claimEmbeddings(count: number): Promise<boolean>;
}

export interface SearchEmbedDeps {
  store: SearchStore;
  embed(texts: string[]): Promise<number[][]>;
  sleep(ms: number): Promise<unknown>;
}

/** "unlisted": not shown in Browse. "queued": a run for it is under way and will look again. */
export type EmbedOutcome = "embedded" | "unchanged" | "unlisted" | "missing" | "queued" | "limit" | "failed" | "unavailable";

/** The migration (or the one before it) hasn't been run. */
class NotSetUp extends Error {}

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

export function check<T>(what: string, result: { data: T; error: { message: string; code?: string } | null }): T {
  const code = result.error?.code ?? "";
  if (["PGRST202", "PGRST205", "42883", "42P01"].includes(code)) throw new NotSetUp(what);
  if (result.error) throw new Error(`${what}: ${code} ${result.error.message}`.trim());
  return result.data;
}

export const SEARCH_MATERIAL_COLUMNS =
  "id, title, course, course_id, university, professor_name, material_type, language, description, extracted_text, visibility, moderation_status";

export function toSearchMaterial(
  row: {
    title: string;
    course: string | null;
    university?: string | null;
    professor_name?: string | null;
    material_type: string;
    language?: string | null;
    description: string;
    extracted_text: string | null;
    visibility: string;
    moderation_status?: string;
  },
  course: { code: string | null; name: string; name_ko: string | null } | null | undefined,
  summary: unknown,
): SearchMaterial {
  return {
    title: row.title,
    course: course ? [course.code, course.name, course.name_ko].filter(Boolean).join(" ") : row.course,
    university: row.university ?? null,
    professor: row.professor_name ?? null,
    materialType: row.material_type,
    language: row.language ?? null,
    description: row.description,
    text: row.extracted_text ?? "",
    summary,
    listed: row.visibility === "public" && row.moderation_status === "active",
  };
}

export function adminSearchStore(admin: Admin): SearchStore {
  return {
    async material(id) {
      const row = check("read material", await admin.from("materials").select(SEARCH_MATERIAL_COLUMNS).eq("id", id).maybeSingle());
      if (!row) return null;
      const course = row.course_id ? check("read course", await admin.from("courses").select("code, name, name_ko").eq("id", row.course_id).maybeSingle()) : null;
      const summaries = check(
        "read summary",
        await admin.from("ai_outputs").select("result").eq("material_id", id).eq("tool", "summary").order("created_at", { ascending: false }).limit(1),
      );
      return toSearchMaterial(row, course, summaries?.[0]?.result);
    },
    async hash(id) {
      const row = check("read embedding", await admin.from("material_embeddings").select("source_hash").eq("material_id", id).maybeSingle());
      return row?.source_hash ?? null;
    },
    async save(row) {
      check("save embedding", await admin.from("material_embeddings").upsert({ ...row, updated_at: new Date().toISOString() }));
    },
    async remove(id) {
      check("remove embedding", await admin.from("material_embeddings").delete().eq("material_id", id));
    },
    async claimEmbeddings(count) {
      return !!check("claim embeddings", await admin.rpc("claim_embeddings", { p_count: count }));
    },
  };
}

/** Null without the service role key or the Gemini key: nothing can be done. */
export function defaultSearchDeps(): SearchEmbedDeps | null {
  const admin = createAdminClient();
  if (!admin || !apiKeyFor("gemini")) return null;
  return {
    store: adminSearchStore(admin),
    embed: (texts) => embed(texts, AbortSignal.timeout(EMBED_TIMEOUT_MS)),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

/** The call, tried twice more after a failure that may pass. */
export async function withRetries<T>(call: () => Promise<T>, sleep: SearchEmbedDeps["sleep"]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (err) {
      const temporary = !(err instanceof AiError) || err.code === "busy" || err.code === "failed";
      if (!temporary || attempt >= RETRY_DELAYS_MS.length) throw err;
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
}

async function embedOnce(id: string, { store, embed, sleep }: SearchEmbedDeps): Promise<EmbedOutcome> {
  try {
    const material = await store.material(id);
    if (!material) return "missing";
    // Private, hidden and removed materials never appear in Browse: nothing of theirs is sent or kept.
    if (!material.listed) {
      await store.remove(id);
      return "unlisted";
    }
    const input = searchText(material);
    const hash = sourceHash(input);
    if ((await store.hash(id)) === hash) return "unchanged";
    if (!(await store.claimEmbeddings(1))) return "limit";
    const [vector] = await withRetries(() => embed([input]), sleep);
    await store.save({ material_id: id, embedding: vectorLiteral(vector), source_hash: hash });
    return "embedded";
  } catch (err) {
    if (err instanceof NotSetUp) return "unavailable";
    // Keyword search still finds the material; the backfill script picks it up again.
    console.error("[search] couldn't embed a material", id, err instanceof Error ? err.message : err);
    return "failed";
  }
}

/** Materials being embedded; true: it changed meanwhile, so look once more. */
const running = new Map<string, boolean>();

/**
 * Bring one material's embedding up to date: embed it if it is public and its text for search changed, drop
 * it if it is no longer public. Never throws.
 */
export async function embedMaterial(id: string, deps: SearchEmbedDeps | null = defaultSearchDeps()): Promise<EmbedOutcome> {
  if (!deps) return "unavailable";
  if (running.has(id)) {
    running.set(id, true);
    return "queued";
  }
  try {
    let outcome: EmbedOutcome;
    do {
      running.set(id, false);
      outcome = await embedOnce(id, deps);
    } while (running.get(id));
    return outcome;
  } finally {
    running.delete(id);
  }
}

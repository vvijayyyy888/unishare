import "server-only";
import { z } from "zod";
import { getMaterial } from "../materials";
import { createAdminClient } from "../supabase/admin";
import type { Json } from "../supabase/database.types";
import { createClient } from "../supabase/server";
import type { Material } from "../types";
import { PROVIDER_SETTINGS, providerFor, type AiTool } from "./config";
import { AI_ERROR_STATUS, AiError } from "./errors";
import type { StepTimer } from "./timing";
import type { ToolContext } from "./tools";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Bump when prompts or result shapes change, so old cached results are no longer used. */
const CACHE_VERSION = "v1";

/**
 * What the client asks for. Only "generate" and "regenerate" may call the AI:
 *   lookup      the saved result for these options, or null. Never calls the AI, never counts.
 *   generate    the saved result if there is one, otherwise a new one (counts one use).
 *   regenerate  always a new one, replacing the saved one (counts one use).
 */
export const aiActionSchema = z.enum(["lookup", "generate", "regenerate"]);
export type AiAction = z.infer<typeof aiActionSchema>;

export interface AiRequestContext<B> {
  supabase: Supabase;
  userId: string;
  material: Material;
  body: B;
  tool: ToolContext;
}

/**
 * Shared start of every AI route: signed-in user, valid body, existing material
 * (read with the user's own session, so private materials stay private).
 * Throws AiError, which `aiErrorResponse` turns into a friendly JSON error.
 */
export async function startAiRequest<S extends z.ZodType<{ materialId: string }>>(
  request: Request,
  tool: AiTool,
  bodySchema: S,
): Promise<AiRequestContext<z.infer<S>>> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new AiError("unauthenticated");

  const parsed = bodySchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) throw new AiError("invalid");
  const body = parsed.data;

  const material = await getMaterial(supabase, body.materialId).catch((err) => {
    console.error("[ai] couldn't load material", err);
    throw new AiError("failed", "We couldn't load this material. Please try again.");
  });
  if (!material) throw new AiError("not_found");

  return {
    supabase,
    userId: auth.user.id,
    material,
    body,
    tool: {
      provider: providerFor(tool),
      materialTitle: material.title,
      // Scanned PDFs have no text layer; fall back to the title and description.
      materialText: material.content.trim()
        ? material.content
        : `# ${material.title}\n\n## About this document\n${material.description}`,
      signal: request.signal,
    },
  };
}

// ---- One request at a time per user, material, tool and options ----

/**
 * Generations running now, by user + material + tool + options. In-memory, so
 * it covers one server process (enough to stop double clicks and a second tab).
 */
const inFlight = new Set<string>();

export const inFlightKey = (userId: string, materialId: string, tool: AiTool, optionsKey: string) =>
  `${userId}|${materialId}|${tool}|${optionsKey}`;

/** Mark a generation as running; throws "duplicate" if the same one already is. Returns the release function. */
export function claimInFlight(key: string): () => void {
  if (inFlight.has(key)) throw new AiError("duplicate");
  inFlight.add(key);
  let released = false;
  return () => {
    if (!released) inFlight.delete(key);
    released = true;
  };
}

export async function withInFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const release = claimInFlight(key);
  try {
    return await fn();
  } finally {
    release();
  }
}

// ---- The daily limit ----

/** The limit itself lives in the database (app_settings.ai_daily_limit), out of the caller's reach. */
export async function claimAiCall(supabase: Supabase, tool: AiTool): Promise<string> {
  const { data, error } = await supabase.rpc("claim_ai_call", { p_tool: tool });
  if (error) {
    console.error("[ai] daily limit check failed", error);
    throw /claim_ai_call|function|schema cache/i.test(error.message)
      ? new AiError(
          "not_configured",
          "AI study tools need a database update. Run supabase/migrations/add_ai.sql, then fix_ai_limits.sql.",
        )
      : new AiError("failed", "Couldn't check your daily AI limit. Please try again.");
  }
  if (!data) throw new AiError("daily_limit");
  return data;
}

/**
 * Give back a claimed use. Only the server can (service role): users have no
 * way to delete their own rows, so the limit can't be reset from the browser.
 * Used only when the student cancelled before any result was produced.
 */
export async function refundAiCall(claimId: string) {
  const admin = createAdminClient();
  if (!admin) return;
  const { error } = await admin.from("ai_calls").delete().eq("id", claimId);
  if (error) console.error("[ai] refund failed", error);
  else console.info("[ai] cancelled before a result: use refunded", claimId);
}

/**
 * Count one AI use, then run `fn`. The use is claimed first, so parallel
 * requests can't slip past the limit. If the student cancels (the request is
 * aborted) before a result exists, the use is given back. Other failures still
 * count, as before.
 */
export async function generateCounted<T>(
  ctx: Pick<AiRequestContext<unknown>, "supabase" | "tool">,
  tool: AiTool,
  fn: () => Promise<T>,
  timer?: StepTimer,
): Promise<T> {
  const counted = await claimCounted(ctx, tool, timer);
  return counted(ctx.tool.signal, fn);
}

/**
 * generateCounted in two steps, for answers that are streamed: the use is claimed first (so the
 * daily limit is still a normal error, sent before the stream opens), then the returned function runs
 * the generation with the same rule: if `signal` is aborted (the student cancelled) before a result
 * exists, the use is given back; other failures still count.
 */
export async function claimCounted(ctx: Pick<AiRequestContext<unknown>, "supabase">, tool: AiTool, timer?: StepTimer) {
  const claim = () => claimAiCall(ctx.supabase, tool);
  const claimId = timer ? await timer.time("claim daily call", claim) : await claim();
  console.info(`[ai] AI call: ${tool}`);
  return async <T>(signal: AbortSignal | undefined, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (signal?.aborted) await refundAiCall(claimId);
      throw err;
    }
  };
}

/** Uses left today for the signed-in user (null when unknown). */
export async function aiUsage(supabase: Supabase, userId: string) {
  let limit = 20;
  const admin = createAdminClient();
  if (admin) {
    const { data } = await admin.from("app_settings").select("value").eq("key", "ai_daily_limit").maybeSingle();
    if (data?.value != null) limit = Math.max(0, data.value);
  }
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { count, error } = await supabase
    .from("ai_calls")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", startOfDay.toISOString());
  if (error) return null;
  const used = count ?? 0;
  const resetsAt = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000).toISOString();
  return { limit, used, remaining: Math.max(0, limit - used), resetsAt };
}

// ---- The shared cache ----

/** Cache key for a tool's options, e.g. "v1:length=short". */
export function optionsKey(options: Record<string, string | number>): string {
  const parts = Object.keys(options)
    .sort()
    .map((k) => `${k}=${options[k]}`);
  return [CACHE_VERSION, ...parts].join(":");
}

/** A cached result, if there is one and it still matches `schema`. */
export async function readCache<S extends z.ZodType>(
  supabase: Supabase,
  key: { materialId: string; tool: AiTool; optionsKey: string },
  schema: S,
): Promise<z.infer<S> | null> {
  const { data, error } = await supabase
    .from("ai_outputs")
    .select("result")
    .eq("material_id", key.materialId)
    .eq("tool", key.tool)
    .eq("options_key", key.optionsKey)
    .maybeSingle();
  if (error) {
    console.error("[ai] cache read failed", error);
    return null;
  }
  if (!data) return null;
  const parsed = schema.safeParse(data.result);
  return parsed.success ? parsed.data : null;
}

/** Save a result for everyone. Failures are logged, never shown: the user already has their result. */
export async function writeCache(
  key: { materialId: string; tool: AiTool; optionsKey: string },
  result: unknown,
  provider: ToolContext["provider"],
) {
  const admin = createAdminClient();
  if (!admin) return;
  const { error } = await admin.from("ai_outputs").upsert({
    material_id: key.materialId,
    tool: key.tool,
    options_key: key.optionsKey,
    result: result as Json,
    provider,
    model: PROVIDER_SETTINGS[provider].models.quality.join(" | "),
    created_at: new Date().toISOString(),
  });
  if (error) console.error("[ai] cache write failed", error);
}

/**
 * The result for this material, tool and options, by action:
 *   lookup      the cached result or null (no AI call, nothing counted)
 *   generate    the cached result, or a new one (counts one use, then cached)
 *   regenerate  a new one that replaces the cached one (counts one use)
 * A second identical generation from the same user while one runs is rejected.
 */
export async function cachedOrGenerate<S extends z.ZodType>(
  ctx: AiRequestContext<unknown>,
  options: { tool: AiTool; optionsKey: string; action: AiAction; schema: S; generate: () => Promise<z.infer<S>>; timer?: StepTimer },
): Promise<{ result: z.infer<S> | null; cached: boolean }> {
  const key = { materialId: ctx.material.id, tool: options.tool, optionsKey: options.optionsKey };
  const timer = options.timer;
  if (options.action !== "regenerate") {
    const read = () => readCache(ctx.supabase, key, options.schema);
    const hit = timer ? await timer.time("cache read", read) : await read();
    if (hit !== null || options.action === "lookup") return { result: hit, cached: hit !== null };
  }
  return withInFlight(inFlightKey(ctx.userId, key.materialId, key.tool, key.optionsKey), async () => {
    const result = await generateCounted(ctx, options.tool, options.generate, timer);
    const write = () => writeCache(key, result, ctx.tool.provider);
    await (timer ? timer.time("cache write", write) : write());
    return { result, cached: false };
  });
}

export function aiJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Every failure becomes `{ error, code }` with a message the UI can show as is. */
export function aiErrorResponse(err: unknown) {
  if (!(err instanceof AiError)) {
    if (!(err instanceof Error && err.name === "AbortError")) console.error("[ai] unexpected error", err);
    err = new AiError("failed");
  }
  const e = err as AiError;
  return aiJson({ error: e.message, code: e.code }, AI_ERROR_STATUS[e.code]);
}

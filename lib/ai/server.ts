import "server-only";
import type { z } from "zod";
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

export interface AiRequestContext<B> {
  supabase: Supabase;
  material: Material;
  body: B;
  tool: ToolContext;
}

/**
 * Shared start of every AI route: signed-in user, valid body, existing material.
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

/**
 * Count one AI call against the user's daily limit, then run `fn`. The call is
 * claimed before generating and is not given back if generation fails, so
 * parallel requests can't slip past the limit.
 */
export async function withDailyLimit<T>(supabase: Supabase, tool: AiTool, fn: () => Promise<T>): Promise<T> {
  await claimAiCall(supabase, tool);
  return fn();
}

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
 * The cached result for this material, tool and options, or a new one (which
 * counts against the daily limit and is then cached). `fresh` skips the cache
 * read and replaces the cached result.
 */
export async function cachedOrGenerate<S extends z.ZodType>(
  ctx: AiRequestContext<unknown>,
  options: { tool: AiTool; optionsKey: string; fresh?: boolean; schema: S; generate: () => Promise<z.infer<S>>; timer?: StepTimer },
): Promise<{ result: z.infer<S>; cached: boolean }> {
  const key = { materialId: ctx.material.id, tool: options.tool, optionsKey: options.optionsKey };
  if (!options.fresh) {
    const read = () => readCache(ctx.supabase, key, options.schema);
    const hit = options.timer ? await options.timer.time("cache read", read) : await read();
    if (hit !== null) return { result: hit, cached: true };
  }
  const timer = options.timer;
  const result = timer
    ? await timer.time("claim daily call", () => claimAiCall(ctx.supabase, options.tool)).then(options.generate)
    : await withDailyLimit(ctx.supabase, options.tool, options.generate);
  const write = () => writeCache(key, result, ctx.tool.provider);
  await (timer ? timer.time("cache write", write) : write());
  return { result, cached: false };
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

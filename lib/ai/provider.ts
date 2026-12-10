import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ApiError as GeminiApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import Groq from "groq-sdk";
import { apiKeyFor, PROVIDER_SETTINGS, SUMMARY_SETTINGS, type ModelTier, type ProviderId } from "./config";
import { AiError } from "./errors";

const GEMINI_THINKING = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
} as const;

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
  /** PDFs or images sent with a user message. Only for providers with `maxFileBytes` > 0. */
  files?: AiFile[];
}

export interface AiFile {
  mimeType: "application/pdf" | "image/png" | "image/jpeg";
  /** Base64 of the file's bytes. */
  data: string;
}

export interface GenerateOptions {
  system: string;
  /** Oldest first. Must start with a user message. */
  messages: AiMessage[];
  /** Ask the model for a JSON object. The caller still validates it. */
  json?: boolean;
  /** Return the text as it is written instead of all at once. */
  stream?: boolean;
  provider: ProviderId;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  /** The most one model may take for its whole answer (default 40 s; long summaries need more). */
  timeoutMs?: number;
  /**
   * How long to wait for a model's first words before trying the next one.
   * Default: 10 s, 25 s for large inputs, 45 s when files are attached.
   */
  firstTextTimeoutMs?: number;
  /** "fast" uses the provider's quicker, cheaper models (bulk steps); default "quality". */
  tier?: ModelTier;
  /** Called before waiting out a short rate limit, so the UI can say so. */
  onWait?: (info: { seconds: number; model: string }) => void;
}

const DEFAULT_TIMEOUT_MS = 40_000;

// ---- Speed: don't wait on models that are stuck or overloaded ----
//
// Providers' top models are often overloaded (especially on free tiers): they
// either answer "503 overloaded" or say nothing until the timeout. Two rules
// keep students from waiting on them:
//   1. A model that hasn't started answering within the first-text timeout is
//      given up on, and the next model is tried. Once text flows, only the
//      overall timeout applies, so long answers are never cut short.
//   2. A model that timed out, was overloaded or used up its quota is skipped
//      for a while, so only the first request pays the wait. If every model is
//      being skipped, they're all tried anyway (soonest to recover first).

/** No text within this long: the model is stuck or overloaded, try the next one. Healthy models start within ~2 s. */
const FIRST_TEXT_TIMEOUT_MS = 10_000;
/** How long a struggling model is skipped. */
const COOLDOWN_MS = { overloaded: 5 * 60_000, quota: 60 * 60_000 } as const;

/**
 * `${provider}:${model}` → skip it until this time (ms). In memory, per server
 * process. Kept on globalThis because Next.js bundles each route separately:
 * a module-level Map would give every API route its own list, so a model found
 * overloaded by the quiz would still be tried first by the summary.
 */
const cooling: Map<string, number> = ((globalThis as { __unishareAiCooling?: Map<string, number> }).__unishareAiCooling ??= new Map());

function firstTextTimeout(options: GenerateOptions, timeoutMs: number): number {
  if (options.firstTextTimeoutMs) return Math.min(options.firstTextTimeoutMs, timeoutMs);
  // Bigger inputs take longer before the first word: the model reads everything first.
  const files = options.messages.some((m) => m.files?.length);
  const chars = options.system.length + options.messages.reduce((n, m) => n + m.content.length, 0);
  return Math.min(files ? 45_000 : chars > 30_000 ? 25_000 : FIRST_TEXT_TIMEOUT_MS, timeoutMs);
}

/** The tier's models, healthy ones first (in their configured order), then the ones being skipped. */
function modelsInOrder(provider: ProviderId, models: readonly string[]): string[] {
  const now = Date.now();
  const until = (m: string) => cooling.get(`${provider}:${m}`) ?? 0;
  return [...models.filter((m) => until(m) <= now), ...models.filter((m) => until(m) > now).sort((a, b) => until(a) - until(b))];
}

function coolDown(provider: ProviderId, model: string, ms: number, why: string) {
  cooling.set(`${provider}:${model}`, Date.now() + ms);
  const minutes = ms / 60_000;
  console.warn(`[ai] ${model}: ${why}; skipping it for ${minutes >= 1 ? `${Math.round(minutes)} min` : `${Math.round(ms / 1000)} s`}.`);
}

/** Thrown when a model hasn't started answering within the first-text timeout. */
class NoTextYet extends Error {
  override name = "NoTextYet";
}

/**
 * One call to the configured AI provider, trying its models in order (see the
 * speed rules above). Errors are thrown as AiError: "busy" when every model is
 * rate-limited, overloaded or too slow, "not_configured" when the provider's key
 * is missing or rejected, "failed" otherwise.
 */
export function generate(options: GenerateOptions & { stream: true }): Promise<AsyncIterable<string>>;
export function generate(options: GenerateOptions & { stream?: false }): Promise<string>;
export async function generate(options: GenerateOptions): Promise<string | AsyncIterable<string>> {
  const settings = PROVIDER_SETTINGS[options.provider];
  const apiKey = apiKeyFor(options.provider);
  if (!apiKey) {
    console.error(`[ai] ${settings.keyEnv} is not set; ${options.provider} can't be used.`);
    throw new AiError("not_configured");
  }
  if (!settings.maxFileBytes && options.messages.some((m) => m.files?.length)) {
    throw new Error(`${options.provider} can't read files; send the document's text instead.`);
  }
  const impl = IMPLEMENTATIONS[options.provider];
  const tier = options.tier ?? "quality";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const firstMs = firstTextTimeout(options, timeoutMs);
  const requestFor = (model: string): ProviderRequest => ({
    ...options,
    model,
    apiKey,
    thinking: settings.thinking[tier],
    maxOutputTokens: options.maxOutputTokens ?? settings.maxOutputTokens,
    timeoutMs,
  });

  // A short rate limit or overload that's worth one more try if every model fails.
  let retryLater: { model: string; seconds: number } | null = null;

  for (const model of modelsInOrder(options.provider, settings.models[tier])) {
    try {
      return await attempt(impl, requestFor(model), firstMs);
    } catch (err) {
      if (options.signal?.aborted) throw err;
      const failure = classify(err, options.provider, model, firstMs);
      if (failure.kind === "fatal") throw failure.error;
      coolDown(options.provider, model, failure.cooldownMs, failure.why);
      if (failure.retryInSeconds !== null && !retryLater) retryLater = { model, seconds: failure.retryInSeconds };
    }
  }

  // Every model failed. If one should recover within seconds (a short rate limit or a
  // brief overload), wait once and try it again, telling the caller. Providers with a
  // single model per tier rely on this.
  if (retryLater && retryLater.seconds <= SUMMARY_SETTINGS.maxRetryWaitSeconds) {
    console.warn(`[ai] every model is busy; retrying ${retryLater.model} in ${retryLater.seconds}s.`);
    options.onWait?.({ seconds: retryLater.seconds, model: retryLater.model });
    await sleep(retryLater.seconds * 1000, options.signal);
    try {
      return await attempt(impl, requestFor(retryLater.model), firstMs);
    } catch (err) {
      if (options.signal?.aborted) throw err;
      const failure = classify(err, options.provider, retryLater.model, firstMs);
      if (failure.kind === "fatal") throw failure.error;
      coolDown(options.provider, retryLater.model, failure.cooldownMs, failure.why);
    }
  }
  throw new AiError("busy");
}

type Failure =
  | { kind: "fatal"; error: AiError }
  | { kind: "busy"; cooldownMs: number; retryInSeconds: number | null; why: string };

/** What a failed attempt means: give up now (fatal), or try another model (and skip this one for a while). */
function classify(err: unknown, provider: ProviderId, model: string, firstMs: number): Failure {
  if (err instanceof NoTextYet) {
    return { kind: "busy", cooldownMs: COOLDOWN_MS.overloaded, retryInSeconds: null, why: `no answer within ${firstMs / 1000}s` };
  }
  // An abort the caller didn't ask for is a timeout: the model is too slow right now.
  if ((err instanceof Error && err.name === "AbortError") || isTimeout(err)) {
    return { kind: "busy", cooldownMs: COOLDOWN_MS.overloaded, retryInSeconds: null, why: "timed out" };
  }
  const error = toAiError(err, provider, model);
  if (error.code !== "busy") return { kind: "fatal", error };
  if (statusOf(err) === 429) {
    const message = err instanceof Error ? err.message : String(err);
    // A used-up daily quota won't clear in seconds.
    if (/exceeded your current quota|per day|daily/i.test(message)) {
      return { kind: "busy", cooldownMs: COOLDOWN_MS.quota, retryInSeconds: null, why: "quota used up" };
    }
    const seconds = retryAfterSeconds(err) ?? 2;
    return { kind: "busy", cooldownMs: Math.max(seconds, 10) * 1000, retryInSeconds: seconds, why: "rate-limited" };
  }
  // 500 / 502 / 503 / 504 / 529: overloaded. Usually passes within seconds, but other models are tried first.
  return { kind: "busy", cooldownMs: COOLDOWN_MS.overloaded, retryInSeconds: 2, why: `overloaded (${statusOf(err) ?? "error"})` };
}

/**
 * One model, one try. The answer is always received as a stream, so a model
 * that says nothing within `firstMs` can be told apart from one that's still
 * writing. Non-streamed callers get the whole text; streamed callers get it as
 * it arrives. (Groq can't stream JSON, so those requests are sent normally.)
 */
async function attempt(impl: ProviderImpl, req: ProviderRequest, firstMs: number): Promise<string | AsyncIterable<string>> {
  const started = performance.now();
  if (!req.stream && req.json && !impl.streamsJson) {
    const text = await impl.complete(req);
    answered(req, started, null);
    return text;
  }

  // Our own controller: aborted by the caller, or by the first-text timer.
  const controller = new AbortController();
  const caller = req.signal;
  const forward = () => controller.abort(caller?.reason);
  if (caller?.aborted) throw caller.reason;
  caller?.addEventListener("abort", forward, { once: true });
  let noText = false;
  const timer = setTimeout(() => {
    noText = true;
    controller.abort(new NoTextYet());
  }, firstMs);
  let finished = false;
  const release = () => {
    clearTimeout(timer);
    caller?.removeEventListener("abort", forward);
    // The caller stopped reading early: stop the request too.
    if (!finished) controller.abort();
  };

  let iterator: AsyncIterator<string>;
  let first: IteratorResult<string>;
  try {
    iterator = (await impl.stream({ ...req, signal: controller.signal }))[Symbol.asyncIterator]();
    first = await iterator.next();
  } catch (err) {
    finished = true;
    release();
    if (noText) throw new NoTextYet();
    throw err;
  }
  clearTimeout(timer);
  const firstAt = performance.now() - started;

  if (!req.stream) {
    try {
      let text = first.done ? "" : first.value;
      for (let r = await iterator.next(); !r.done; r = await iterator.next()) text += r.value;
      finished = true;
      answered(req, started, firstAt);
      return text;
    } finally {
      release();
    }
  }

  const provider = req.provider;
  const model = req.model;
  return (async function* () {
    try {
      if (!first.done) yield first.value;
      for (let r = await iterator.next(); !r.done; r = await iterator.next()) yield r.value;
      finished = true;
      answered(req, started, firstAt);
    } catch (err) {
      // Text was already sent, so it's too late to switch models: report the error.
      finished = true;
      if (caller?.aborted) throw err;
      throw toAiError(err, provider, model);
    } finally {
      release();
      Promise.resolve(iterator.return?.()).catch(() => {});
    }
  })();
}

/** Log which model answered and how fast; a model that works again is no longer skipped. */
function answered(req: ProviderRequest, started: number, firstAt: number | null) {
  cooling.delete(`${req.provider}:${req.model}`);
  const total = ((performance.now() - started) / 1000).toFixed(1);
  console.info(`[ai] ${req.model} answered in ${total}s${firstAt !== null ? ` (first text after ${(firstAt / 1000).toFixed(1)}s)` : ""}`);
}

/** Seconds to wait before retrying the same model: a 429's Retry-After (or Gemini's retryDelay, else 2 s), 2 s for overload; null to switch model at once. */
function retryAfterSeconds(err: unknown): number | null {
  const status = statusOf(err);
  // "Overloaded / high demand" usually passes within seconds.
  if (status === 503 || status === 529) return 2;
  if (status !== 429) return null;
  const header = (err as { headers?: Headers }).headers?.get?.("retry-after");
  if (header && Number.isFinite(Number(header))) return Math.max(1, Math.ceil(Number(header)));
  const message = String((err as Error).message);
  const hinted = message.match(/retry(?:Delay"?:\s*"?| in )(\d+(?:\.\d+)?)s/i);
  if (hinted) return Math.max(1, Math.ceil(Number(hinted[1])));
  // A used-up daily quota won't clear in seconds: switch model at once.
  if (/exceeded your current quota|per day|daily/i.test(message)) return null;
  return 2;
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    }, { once: true });
  });
}

interface ProviderRequest extends GenerateOptions {
  model: string;
  apiKey: string;
  thinking: "minimal" | "low" | "medium" | "high";
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface ProviderImpl {
  /** Whether JSON answers can be streamed (otherwise `complete` is used for them). */
  streamsJson: boolean;
  complete(req: ProviderRequest): Promise<string>;
  stream(req: ProviderRequest): Promise<AsyncIterable<string>>;
}

// One client per key, reused across requests.
const clients = new Map<string, unknown>();
function client<T>(provider: ProviderId, apiKey: string, make: () => T): T {
  const key = `${provider}:${apiKey}`;
  if (!clients.has(key)) clients.set(key, make());
  return clients.get(key) as T;
}

const gemini: ProviderImpl = {
  streamsJson: true,
  async complete(req) {
    const response = await geminiClient(req).models.generateContent(geminiParams(req));
    return response.text ?? "";
  },
  async stream(req) {
    const chunks = await geminiClient(req).models.generateContentStream(geminiParams(req));
    return (async function* () {
      for await (const chunk of chunks) if (chunk.text) yield chunk.text;
    })();
  },
};

function geminiClient({ apiKey }: { apiKey: string }) {
  // The SDK's default is 5 attempts with waits of up to 60 s, which leaves the
  // student staring at a spinner; fail fast and let generate() fall back instead.
  return client("gemini", apiKey, () => new GoogleGenAI({ apiKey, httpOptions: { timeout: 40_000, retryOptions: { attempts: 1 } } }));
}

/**
 * Gemini embeddings: one vector of `dimensions` numbers for each text, in order. Used by retrieval
 * (lib/ai/embeddings.ts), whatever provider writes the answers.
 */
export async function geminiEmbed(texts: string[], options: { model: string; dimensions: number; signal?: AbortSignal }): Promise<number[][]> {
  const apiKey = apiKeyFor("gemini");
  if (!apiKey) throw new AiError("not_configured");
  try {
    const response = await geminiClient({ apiKey }).models.embedContent({
      model: options.model,
      // One Content for each text. A plain list of strings would be merged into a single vector (gemini-embedding-2).
      contents: texts.map((text) => ({ parts: [{ text }] })),
      config: { outputDimensionality: options.dimensions, abortSignal: options.signal },
    });
    const vectors = (response.embeddings ?? []).map((e) => e.values ?? []);
    if (vectors.length !== texts.length || vectors.some((v) => v.length !== options.dimensions)) {
      console.error(`[ai] ${options.model} returned the wrong number or size of vectors (${vectors.length} for ${texts.length} texts)`);
      throw new AiError("bad_output");
    }
    return vectors;
  } catch (err) {
    throw toAiError(err, "gemini", options.model);
  }
}

function geminiParams(req: ProviderRequest) {
  return {
    model: req.model,
    contents: req.messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [...(m.files ?? []).map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.data } })), { text: m.content }],
    })),
    config: {
      systemInstruction: req.system,
      maxOutputTokens: req.maxOutputTokens,
      abortSignal: req.signal,
      thinkingConfig: { thinkingLevel: GEMINI_THINKING[req.thinking] },
      httpOptions: { timeout: req.timeoutMs, retryOptions: { attempts: 1 } },
      ...(req.json ? { responseMimeType: "application/json" } : {}),
    },
  };
}

const groq: ProviderImpl = {
  // Groq's JSON mode doesn't stream.
  streamsJson: false,
  async complete(req) {
    const completion = await groqClient(req).chat.completions.create(groqParams(req), { signal: req.signal, timeout: req.timeoutMs });
    return completion.choices[0]?.message?.content ?? "";
  },
  async stream(req) {
    const chunks = await groqClient(req).chat.completions.create({ ...groqParams(req), stream: true }, { signal: req.signal, timeout: req.timeoutMs });
    return (async function* () {
      for await (const chunk of chunks) {
        const text = chunk.choices[0]?.delta?.content;
        if (text) yield text;
      }
    })();
  },
};

function groqClient(req: ProviderRequest) {
  return client("groq", req.apiKey, () => new Groq({ apiKey: req.apiKey, maxRetries: 1, timeout: 60_000 }));
}

function groqParams(req: ProviderRequest) {
  return {
    model: req.model,
    messages: [{ role: "system" as const, content: req.system }, ...req.messages.map(({ role, content }) => ({ role, content }))],
    max_completion_tokens: req.maxOutputTokens,
    // Reasoning tokens count against Groq's per-minute limit; keep them few and out of the reply.
    reasoning_effort: (req.thinking === "minimal" ? "low" : req.thinking) as "low" | "medium" | "high",
    include_reasoning: false,
    ...(req.json ? { response_format: { type: "json_object" as const } } : {}),
  };
}

const REFUSAL = "The AI declined to answer this one. Try rephrasing.";

const anthropic: ProviderImpl = {
  streamsJson: true,
  async complete(req) {
    const message = await anthropicClient(req).beta.messages.create(anthropicParams(req), { signal: req.signal, timeout: req.timeoutMs });
    if (message.stop_reason === "refusal") throw new AiError("failed", REFUSAL);
    return message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  },
  async stream(req) {
    const stream = anthropicClient(req).beta.messages.stream(anthropicParams(req), { signal: req.signal, timeout: req.timeoutMs });
    return (async function* () {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
      }
      if ((await stream.finalMessage()).stop_reason === "refusal") throw new AiError("failed", REFUSAL);
    })();
  },
};

function anthropicClient(req: ProviderRequest) {
  return client("anthropic", req.apiKey, () => new Anthropic({ apiKey: req.apiKey, maxRetries: 1, timeout: 120_000 }));
}

function anthropicParams(req: ProviderRequest): Anthropic.Beta.MessageCreateParamsNonStreaming {
  return {
    model: req.model,
    // If a safety classifier declines, the API retries on a suitable fallback model in the same call
    // (not available for Haiku, which is only used for quick bulk steps).
    ...(req.model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    output_config: { effort: req.thinking === "minimal" ? "low" : req.thinking },
    max_tokens: req.maxOutputTokens,
    system: req.json ? `${req.system}\n\nReply with a single JSON object and nothing else.` : req.system,
    messages: req.messages.map((m) => ({
      role: m.role,
      content: m.files?.length
        ? [
            ...m.files.map((f) =>
              f.mimeType === "application/pdf"
                ? { type: "document" as const, source: { type: "base64" as const, media_type: f.mimeType, data: f.data } }
                : { type: "image" as const, source: { type: "base64" as const, media_type: f.mimeType, data: f.data } },
            ),
            { type: "text" as const, text: m.content },
          ]
        : m.content,
    })),
  };
}

/** Exported so tests can put a fake streaming provider in place of a real one (tests/unit/ai). */
export const IMPLEMENTATIONS: Record<ProviderId, ProviderImpl> = { gemini, groq, anthropic };

/** Whether the provider can stream a JSON answer (Groq's JSON mode can't). */
export function canStreamJson(provider: ProviderId): boolean {
  return IMPLEMENTATIONS[provider].streamsJson;
}

function toAiError(err: unknown, provider: ProviderId, model?: string): AiError {
  if (err instanceof AiError) return err;
  const status = statusOf(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529 || isTimeout(err)) {
    console.warn(`[ai] ${model ?? provider} is rate-limited or overloaded (${status}).`);
    return new AiError("busy");
  }
  // The request was bigger than the model accepts (HTTP 413, or a 400 saying the prompt is too long).
  if (status === 413 || (status === 400 && /prompt is too long|context.?(length|window)|too many tokens|token count exceeds|request too large|maximum context/i.test(String((err as Error).message)))) {
    console.warn(`[ai] ${model ?? provider} says the request is too large (${status}).`);
    return new AiError("too_large");
  }
  if (status === 401 || status === 403) {
    console.error(`[ai] ${provider} rejected the API key (${status}). Check ${PROVIDER_SETTINGS[provider].keyEnv}.`);
    return new AiError("not_configured");
  }
  console.error(`[ai] ${provider} request failed`, err);
  return new AiError("failed");
}

function isTimeout(err: unknown) {
  return (
    err instanceof Anthropic.APIConnectionTimeoutError ||
    err instanceof Groq.APIConnectionTimeoutError ||
    (err instanceof Error && (err.name === "TimeoutError" || /timed? ?out/i.test(err.message)))
  );
}

function statusOf(err: unknown): number | undefined {
  if (err instanceof Anthropic.APIError || err instanceof Groq.APIError || err instanceof GeminiApiError) return err.status;
  return undefined;
}

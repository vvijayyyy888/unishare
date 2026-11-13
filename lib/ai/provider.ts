import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ApiError as GeminiApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";

const GEMINI_THINKING = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
} as const;
import Groq from "groq-sdk";
import { apiKeyFor, PROVIDER_SETTINGS, SUMMARY_SETTINGS, type ModelTier, type ProviderId } from "./config";
import { AiError } from "./errors";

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
  /** Give up on one model after this long and try the next (default 40 s; reading large files needs more). */
  timeoutMs?: number;
  /** "fast" uses the provider's quicker, cheaper models (bulk steps); default "quality". */
  tier?: ModelTier;
  /** Called before waiting out a short rate limit, so the UI can say so. */
  onWait?: (info: { seconds: number; model: string }) => void;
}

const DEFAULT_TIMEOUT_MS = 40_000;

/**
 * One call to the configured AI provider. Errors are thrown as AiError:
 * "busy" for rate limits and overload (429/503/529), "not_configured" when the
 * provider's key is missing, "failed" otherwise.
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
  const models = settings.models[tier];
  for (const [i, model] of models.entries()) {
    const request = {
      ...options,
      model,
      apiKey,
      thinking: settings.thinking[tier],
      maxOutputTokens: options.maxOutputTokens ?? settings.maxOutputTokens,
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    };
    for (let attempt = 0; ; attempt++) {
      try {
        if (!options.stream) return await impl.complete(request);
        return guardStream(await impl.stream(request), options.provider);
      } catch (err) {
        // An abort the caller didn't ask for is our own timeout: the model is too slow right now.
        const timedOut = !options.signal?.aborted && err instanceof Error && err.name === "AbortError";
        const error = timedOut ? new AiError("busy") : toAiError(err, options.provider, model);
        if (timedOut) console.warn(`[ai] ${model} didn't answer within ${request.timeoutMs / 1000}s.`);
        if (error.code !== "busy" || options.signal?.aborted) throw error;
        // A short rate limit: wait it out once on the same model, telling the caller.
        const wait = attempt === 0 ? retryAfterSeconds(err) : null;
        if (wait !== null && wait <= SUMMARY_SETTINGS.maxRetryWaitSeconds) {
          console.warn(`[ai] ${model} rate-limited; retrying in ${wait}s.`);
          options.onWait?.({ seconds: wait, model });
          await sleep(wait * 1000, options.signal);
          continue;
        }
        break;
      }
    }
    const next = models[i + 1];
    if (next) console.warn(`[ai] ${model} is busy; trying ${next}.`);
  }
  throw new AiError("busy");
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

interface ProviderImpl {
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

function geminiClient(req: ProviderRequest) {
  // The SDK's default is 5 attempts with waits of up to 60 s, which leaves the
  // student staring at a spinner; fail fast and let generate() fall back instead.
  return client("gemini", req.apiKey, () =>
    new GoogleGenAI({ apiKey: req.apiKey, httpOptions: { timeout: 40_000, retryOptions: { attempts: 1 } } }),
  );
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

const anthropic: ProviderImpl = {
  async complete(req) {
    const message = await anthropicClient(req).beta.messages.create(anthropicParams(req), { signal: req.signal, timeout: req.timeoutMs });
    if (message.stop_reason === "refusal") throw new AiError("failed", "The AI declined to answer this one. Try rephrasing.");
    return message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  },
  async stream(req) {
    const stream = anthropicClient(req).beta.messages.stream(anthropicParams(req), { signal: req.signal, timeout: req.timeoutMs });
    return (async function* () {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
      }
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

const IMPLEMENTATIONS: Record<ProviderId, ProviderImpl> = { gemini, groq, anthropic };

/** Errors thrown while a stream is being read are mapped the same way as up-front ones. */
async function* guardStream(source: AsyncIterable<string>, provider: ProviderId): AsyncIterable<string> {
  try {
    yield* source;
  } catch (err) {
    throw toAiError(err, provider);
  }
}

function toAiError(err: unknown, provider: ProviderId, model?: string): AiError {
  if (err instanceof AiError) return err;
  const status = statusOf(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529 || isTimeout(err)) {
    console.warn(`[ai] ${model ?? provider} is rate-limited or overloaded (${status}).`);
    return new AiError("busy");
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

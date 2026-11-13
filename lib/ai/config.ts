import "server-only";

export type ProviderId = "gemini" | "groq" | "anthropic";
export type AiTool = "summary" | "quiz" | "mindmap" | "concepts" | "tutor" | "ocr";

export const PROVIDERS: readonly ProviderId[] = ["gemini", "groq", "anthropic"];

/** Which provider each study tool uses. AI_PROVIDER, when set, overrides all of them. */
const TOOL_PROVIDERS: Record<AiTool, ProviderId> = {
  summary: "gemini",
  quiz: "gemini",
  mindmap: "gemini",
  concepts: "gemini",
  tutor: "groq",
  ocr: "gemini",
};

export type ModelTier = "quality" | "fast";

export const PROVIDER_SETTINGS: Record<
  ProviderId,
  {
    /**
     * Models per tier, tried in order: when one is rate-limited or overloaded,
     * the next is used. "quality" writes final results (the study summary);
     * "fast" does bulk steps such as notes on each section of a long document.
     */
    models: Record<ModelTier, readonly string[]>;
    /**
     * How much the model "thinks" before answering, per tier. Less is faster.
     * Gemini: "minimal" | "low" | "medium" | "high"; Claude: effort; Groq: reasoning effort.
     */
    thinking: Record<ModelTier, "minimal" | "low" | "medium" | "high">;
    keyEnv: "GEMINI_API_KEY" | "GROQ_API_KEY" | "ANTHROPIC_API_KEY";
    /**
     * Most document text sent in one request, in characters (~4 per token).
     * Set well under each model's context window so free-tier per-minute token
     * limits hold too: Groq's free tier allows about 8K tokens a minute.
     */
    maxInputChars: number;
    maxOutputTokens: number;
    /** Output allowance for long structured results such as the study summary. */
    maxLongOutputTokens: number;
    /** Largest PDF or image sent as a file (the model then sees tables, figures and scanned pages); 0 = text only. */
    maxFileBytes: number;
    /** Requests run at the same time for one summary (keep under the provider's rate limits). */
    parallelRequests: number;
  }
> = {
  gemini: {
    models: {
      quality: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"],
      fast: ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.6-flash"],
    },
    thinking: { quality: "low", fast: "minimal" },
    keyEnv: "GEMINI_API_KEY",
    maxInputChars: 200_000,
    maxOutputTokens: 8_192,
    maxLongOutputTokens: 32_768,
    maxFileBytes: 14 * 1024 * 1024,
    parallelRequests: 3,
  },
  // Groq reads text only, and its free tier allows ~8K tokens per minute in total.
  groq: {
    models: { quality: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"], fast: ["openai/gpt-oss-20b", "openai/gpt-oss-120b"] },
    thinking: { quality: "low", fast: "low" },
    keyEnv: "GROQ_API_KEY",
    maxInputChars: 12_000,
    maxOutputTokens: 2_048,
    maxLongOutputTokens: 4_096,
    maxFileBytes: 0,
    parallelRequests: 1,
  },
  // Refusals fall back server-side (see provider.ts); overload is retried by the SDK.
  anthropic: {
    models: { quality: ["claude-opus-5-5"], fast: ["claude-haiku-5-5"] },
    thinking: { quality: "medium", fast: "low" },
    keyEnv: "ANTHROPIC_API_KEY",
    maxInputChars: 400_000,
    maxOutputTokens: 16_000,
    maxLongOutputTokens: 16_000,
    maxFileBytes: 20 * 1024 * 1024,
    parallelRequests: 4,
  },
};

/** How the study summary reads a document. */
export const SUMMARY_SETTINGS = {
  /** Documents up to this many characters are summarised in one request, without sections. */
  singleCallChars: 80_000,
  /** Longer documents are split into sections of about this size (capped by the provider's maxInputChars). */
  sectionChars: 45_000,
  /** At most this many sections (very long documents are sampled evenly first). */
  maxSections: 8,
  /**
   * When to send a PDF itself instead of its text. Reading the file lets the
   * model see figures, but is much slower; "scanned-only" sends the file only
   * when the PDF has no usable text.
   */
  pdfInput: "scanned-only" as "scanned-only" | "always",
  /** Wait at most this long when a provider asks us to retry after a rate limit; longer waits switch model instead. */
  maxRetryWaitSeconds: 6,
};

/** The provider a tool uses: AI_PROVIDER if set and valid, otherwise the tool's default. */
export function providerFor(tool: AiTool): ProviderId {
  const override = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (override && (PROVIDERS as readonly string[]).includes(override)) return override as ProviderId;
  if (override) console.warn(`[ai] Ignoring AI_PROVIDER="${override}". Use one of: ${PROVIDERS.join(", ")}.`);
  return TOOL_PROVIDERS[tool];
}

/**
 * The provider for reading images and scanned PDFs: the OCR default (or
 * AI_PROVIDER) if it can see files and has a key, otherwise any provider that
 * can. Groq reads text only, so it is never used here.
 */
export function visionProviderFor(): ProviderId {
  const preferred = providerFor("ocr");
  const canSee = (p: ProviderId) => PROVIDER_SETTINGS[p].maxFileBytes > 0 && !!apiKeyFor(p);
  if (canSee(preferred)) return preferred;
  return (["gemini", "anthropic"] as const).find(canSee) ?? (PROVIDER_SETTINGS[preferred].maxFileBytes ? preferred : "gemini");
}

export function apiKeyFor(provider: ProviderId): string | undefined {
  return process.env[PROVIDER_SETTINGS[provider].keyEnv]?.trim() || undefined;
}

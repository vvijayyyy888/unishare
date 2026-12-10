// A fake streaming AI provider for tests: it takes the place of a real provider's implementation
// (lib/ai/provider.ts IMPLEMENTATIONS), so the real fallback, timeout and streaming code runs, but
// no request ever leaves the machine. Each call plays a scripted answer, cut into chunks, on a
// schedule; it can fail before its first chunk (like an overloaded model) or after a few chunks
// (like a dropped connection), hold its last chunk until the test says so, and it stops as soon as
// its signal is aborted, as the real SDKs do.
import { ApiError } from "@google/genai";
import type { ProviderId } from "@/lib/ai/config";
import { IMPLEMENTATIONS, type ProviderImpl } from "@/lib/ai/provider";

export interface FakeAnswer {
  /** The answer as the model would stream it. */
  chunks: string[];
  /** Before the first chunk (ms). */
  firstDelayMs?: number;
  /** Between chunks (ms). */
  gapMs?: number;
  /** Fail before the first chunk with this error (see `overloaded`). */
  failBefore?: Error;
  /** Fail after sending this many chunks. */
  failAfterChunks?: number;
  /** The last chunk waits for this. */
  holdLast?: Promise<void>;
}

export interface FakeCall {
  model: string;
  json: boolean;
  /** A file (the PDF) was attached. */
  files: boolean;
  /** The instructions and the conversation the model was given. */
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  /** The signal the provider code gave this call. */
  signal: AbortSignal | undefined;
  /** How many chunks were handed out. */
  sent: number;
  /** When the last chunk was handed out (performance.now()), if it was. */
  lastAt: number | null;
}

/** An "overloaded" answer from the API (HTTP 503), which makes the provider code try the next model. */
export const overloaded = () => new ApiError({ message: "The model is overloaded.", status: 503 });

/** `text` cut into pieces of `size` characters. */
export const chunked = (text: string, size: number) => Array.from({ length: Math.ceil(text.length / size) }, (_, i) => text.slice(i * size, (i + 1) * size));

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
}

function until<T>(promise: Promise<T>, signal?: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    signal?.addEventListener("abort", () => reject(signal.reason ?? new DOMException("Aborted", "AbortError")), { once: true });
    promise.then(resolve, reject);
  });
}

/**
 * Put the fake in place of `provider` until `restore()`. `answer(model, n)` scripts the n-th call
 * (0-based). The provider's API key check is satisfied with a placeholder. While installed, network
 * access (fetch) is blocked, so a real provider could never be reached by mistake: it would fail.
 * `implementations`: the provider module's table to patch (a script outside the repo passes its own).
 */
export function installFakeProvider(
  provider: ProviderId,
  answer: (model: string, n: number) => FakeAnswer,
  implementations: Record<ProviderId, ProviderImpl> = IMPLEMENTATIONS,
) {
  const real = implementations[provider];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("Network access is blocked while the fake AI provider is installed.");
  }) as typeof fetch;
  const keyEnv = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", anthropic: "ANTHROPIC_API_KEY" }[provider];
  const realKey = process.env[keyEnv];
  process.env[keyEnv] = "fake-key-for-tests";
  // Models a test made "overloaded" are skipped for a while; start every install with none.
  (globalThis as { __unishareAiCooling?: Map<string, number> }).__unishareAiCooling?.clear();

  const calls: FakeCall[] = [];
  const play = async function* (script: FakeAnswer, call: FakeCall, signal?: AbortSignal): AsyncGenerator<string> {
    await wait(script.firstDelayMs ?? 0, signal);
    if (script.failBefore) throw script.failBefore;
    for (let i = 0; i < script.chunks.length; i++) {
      if (i > 0) await wait(script.gapMs ?? 0, signal);
      if (script.failAfterChunks !== undefined && i === script.failAfterChunks) throw new Error("The connection was reset.");
      if (i === script.chunks.length - 1) {
        if (script.holdLast) await until(script.holdLast, signal);
        call.lastAt = performance.now();
      }
      call.sent++;
      yield script.chunks[i];
    }
  };
  const fake: ProviderImpl = {
    streamsJson: real.streamsJson,
    async complete(req) {
      const call: FakeCall = {
        model: req.model,
        json: !!req.json,
        files: req.messages.some((m) => !!m.files?.length),
        system: req.system,
        messages: req.messages.map(({ role, content }) => ({ role, content })),
        signal: req.signal,
        sent: 0,
        lastAt: null,
      };
      const script = answer(req.model, calls.push(call) - 1);
      let text = "";
      for await (const piece of play(script, call, req.signal)) text += piece;
      return text;
    },
    async stream(req) {
      const call: FakeCall = {
        model: req.model,
        json: !!req.json,
        files: req.messages.some((m) => !!m.files?.length),
        system: req.system,
        messages: req.messages.map(({ role, content }) => ({ role, content })),
        signal: req.signal,
        sent: 0,
        lastAt: null,
      };
      const script = answer(req.model, calls.push(call) - 1);
      return play(script, call, req.signal);
    },
  };
  implementations[provider] = fake;
  return {
    calls,
    restore() {
      implementations[provider] = real;
      globalThis.fetch = realFetch;
      if (realKey === undefined) delete process.env[keyEnv];
      else process.env[keyEnv] = realKey;
    },
  };
}

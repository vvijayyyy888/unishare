import "server-only";
import { AiError, type AiErrorCode } from "./errors";

/**
 * Streamed answers of the summary and the quiz (app/api/ai/summary, app/api/ai/quiz): newline-
 * delimited JSON, one event per line, each sent the moment it exists. Version 1:
 *
 *   {"type":"start","v":1}                              at once, before any AI work
 *   {"type":"progress","stage":"sections","message":"Reading section 2 of 5…"}   summary: what it is doing
 *   {"type":"text","text":"{\"title\":\"Lab"}           summary: the next piece of the model's JSON, as it arrives
 *   {"type":"question","question":{...}}                quiz: a finished question that passed the question schema
 *   {"type":"done", ...result, "cached": false}         the complete, checked result: exactly what is saved
 *   {"type":"error","message":"...","code":"busy"}      it stopped; nothing is saved
 *
 * The browser shows the text and questions as they come and replaces them with "done"'s result
 * (lib/ai.ts). Problems found before the stream starts (login, access, limits, duplicates) and saved
 * results are plain JSON responses, as before.
 */
export const STREAM_VERSION = 1;

/** No caching, and nothing in between (compression, a proxy or CDN) may hold the stream back or change it. */
export const STREAM_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-cache, no-store, no-transform",
  "X-Accel-Buffering": "no",
} as const;

export type StreamEvent = { type: string } & Record<string, unknown>;
export type Send = (event: StreamEvent) => void;

/**
 * A streamed answer. The "start" event goes out first, so the browser has bytes before the AI has
 * written anything; `run` sends the rest. Its signal aborts when the reader cancels (Cancel, a
 * closed tab) or the request is closed, whichever the runtime reports. `onClose` runs once at the end.
 */
export function ndjsonResponse(request: Request, run: (send: Send, signal: AbortSignal) => Promise<void>, onClose?: () => void): Response {
  const encoder = new TextEncoder();
  const stop = new AbortController();
  const abort = () => stop.abort(new DOMException("Cancelled", "AbortError"));
  request.signal.addEventListener("abort", abort, { once: true });
  if (request.signal.aborted) abort();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    request.signal.removeEventListener("abort", abort);
    onClose?.();
  };
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send: Send = (event) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The reader left.
          open = false;
        }
      };
      send({ type: "start", v: STREAM_VERSION });
      try {
        await run(send, stop.signal);
      } finally {
        open = false;
        close();
        try {
          controller.close();
        } catch {
          // Already closed or cancelled.
        }
      }
    },
    cancel() {
      abort();
      close();
    },
  });
  return new Response(stream, { headers: STREAM_HEADERS });
}

/** A failure as the stream's last event, with the same safe message a JSON error would have. */
export function errorEvent(err: unknown, what: string): { type: "error"; message: string; code: AiErrorCode } {
  if (!(err instanceof AiError) && !(err instanceof Error && err.name === "AbortError")) console.error(`[ai] ${what} failed`, err);
  const e = err instanceof AiError ? err : new AiError("failed");
  return { type: "error", message: e.message, code: e.code };
}

import "server-only";
import type { z } from "zod";
import { AiError } from "./errors";
import { generate, type GenerateOptions } from "./provider";

const RETRY_PROMPT =
  "Your previous reply could not be used: it was not valid JSON in the required format. Reply again with only the JSON object, following the format exactly.";

/**
 * Ask for JSON and validate it with `schema`. Free models sometimes return
 * broken or incomplete JSON, so one failed attempt is retried with a reminder;
 * a second failure throws AiError("bad_output"). Rate limits are not retried.
 */
export async function generateJson<S extends z.ZodType>(
  schema: S,
  options: Omit<GenerateOptions, "json" | "stream">,
  attempts = 2,
): Promise<z.infer<S>> {
  let messages = options.messages;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const raw = await generate({ ...options, messages, json: true });
    const parsed = schema.safeParse(parseJsonLoosely(raw));
    if (parsed.success) return parsed.data;
    console.warn(`[ai] ${options.provider} returned unusable JSON (attempt ${attempt})`, parsed.error.issues.slice(0, 3));
    messages = [...options.messages, { role: "assistant", content: raw.slice(0, 4_000) || "(empty)" }, { role: "user", content: RETRY_PROMPT }];
  }
  throw new AiError("bad_output");
}

/**
 * Like generateJson, but streamed: `onText` receives each piece of the answer
 * as soon as the model sends it (nothing is held back), so the page can show
 * the answer as it is written. The finished answer is validated with `schema`;
 * if it doesn't pass, one more (non-streamed) attempt is made with a reminder.
 */
export async function streamJson<S extends z.ZodType>(
  schema: S,
  options: Omit<GenerateOptions, "json" | "stream">,
  onText: (text: string) => void,
): Promise<z.infer<S>> {
  const tokens = await generate({ ...options, json: true, stream: true });
  let raw = "";
  for await (const piece of tokens) {
    raw += piece;
    onText(piece);
  }
  const parsed = schema.safeParse(parseJsonLoosely(raw));
  if (parsed.success) return parsed.data;
  console.warn(`[ai] ${options.provider} streamed unusable JSON`, parsed.error.issues.slice(0, 3));
  return generateJson(
    schema,
    { ...options, messages: [...options.messages, { role: "assistant", content: raw.slice(0, 4_000) || "(empty)" }, { role: "user", content: RETRY_PROMPT }] },
    1,
  );
}

// Re-exported for the server code that imported it from here; the browser imports ./partial-json.
export { parsePartialJson } from "./partial-json";

/** JSON.parse that tolerates code fences and text around the object. Returns undefined when nothing parses. */
export function parseJsonLoosely(raw: string): unknown {
  const unfenced = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  for (const candidate of [unfenced, between(unfenced, "{", "}"), between(unfenced, "[", "]")]) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next candidate
    }
  }
  return undefined;
}

function between(text: string, open: string, close: string) {
  const start = text.indexOf(open);
  const end = text.lastIndexOf(close);
  return start >= 0 && end > start ? text.slice(start, end + 1) : null;
}

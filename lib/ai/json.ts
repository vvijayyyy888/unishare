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
 * Like generateJson, but streamed: `onPartial` receives a best-effort parse of
 * the JSON written so far (at most every `intervalMs`), so the page can show
 * the answer as it is written. The finished answer is validated with `schema`;
 * if it doesn't pass, one more (non-streamed) attempt is made with a reminder.
 */
export async function streamJson<S extends z.ZodType>(
  schema: S,
  options: Omit<GenerateOptions, "json" | "stream">,
  onPartial: (partial: unknown) => void,
  intervalMs = 250,
): Promise<z.infer<S>> {
  const tokens = await generate({ ...options, json: true, stream: true });
  let raw = "";
  let last = 0;
  for await (const piece of tokens) {
    raw += piece;
    if (Date.now() - last < intervalMs) continue;
    last = Date.now();
    const partial = parsePartialJson(raw);
    if (partial !== undefined) onPartial(partial);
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

/**
 * The value of a JSON document that is still being written, e.g.
 * `{"title":"Lab 3","sections":[{"heading":"Ai` → `{title:"Lab 3", sections:[{heading:"Ai"}]}`.
 * Open strings, arrays and objects are closed; a half-written key is dropped.
 * Returns undefined if nothing usable has arrived yet.
 */
export function parsePartialJson(raw: string): unknown {
  const fenced = raw.replace(/^\s*```(?:json)?\s*/i, "");
  const start = fenced.indexOf("{");
  if (start < 0) return undefined;
  const text = fenced.slice(start);
  let cut = text.length;
  for (let tries = 0; tries < 12 && cut > 0; tries++) {
    try {
      return JSON.parse(closeJson(text.slice(0, cut)));
    } catch {
      // Back off to the previous comma or opening bracket and try again.
      const prev = Math.max(text.lastIndexOf(",", cut - 1), text.lastIndexOf("{", cut - 1), text.lastIndexOf("[", cut - 1));
      if (prev <= 0) return undefined;
      cut = text[prev] === "," ? prev : prev + 1;
    }
  }
  return undefined;
}

/** Close whatever strings, arrays and objects are still open at the end of `s`. */
function closeJson(s: string): string {
  const closers: string[] = [];
  let inString = false;
  let escaped = false;
  for (const ch of s) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") closers.push("}");
    else if (ch === "[") closers.push("]");
    else if (ch === "}" || ch === "]") closers.pop();
  }
  let out = s;
  if (inString) out = (escaped ? out.slice(0, -1) : out) + '"';
  out = out.trimEnd();
  if (out.endsWith(",")) out = out.slice(0, -1);
  if (out.endsWith(":")) out += "null";
  return out + closers.reverse().join("");
}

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

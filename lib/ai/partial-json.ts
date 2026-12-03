/**
 * The value of a JSON document that is still being written, e.g.
 * `{"title":"Lab 3","sections":[{"heading":"Ai` → `{title:"Lab 3", sections:[{heading:"Ai"}]}`.
 * Open strings, arrays and objects are closed; a half-written key is dropped.
 * Returns undefined if nothing usable has arrived yet.
 *
 * Shared by the server and the browser: the summary streams the model's raw JSON, and the page
 * parses what has arrived so far, once per frame (components/SummaryPanel.tsx).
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

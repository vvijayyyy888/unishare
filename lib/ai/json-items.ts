/**
 * The items of one array in a JSON object that is still being written, each returned as soon as its
 * value is complete: for `{"estimatedTopics": 8, "questions": [{...}, {...` and key "questions",
 * every finished question object, once, in order, and never one that is only partly written.
 *
 * Feed it the text in pieces of any size (a piece may end inside a string, an escape sequence or a
 * surrogate pair). It tracks whether it is inside a string, escapes, and the depth of braces and
 * brackets, so braces, brackets, quotes and the key name inside strings don't count. Only objects
 * directly inside the top-level object's `key` array are items; an item that isn't valid JSON is
 * skipped. Text around the object (a code fence, a sentence) is ignored. No dependencies, so it is
 * easy to test (tests/unit/ai/json-items.test.ts).
 */
export function jsonArrayItems(key: string) {
  let text = "";
  /** The next character to read. */
  let i = 0;
  /** Open braces and brackets: 0 before the top-level object, 1 inside it, 2 inside its arrays, 3 inside their items. */
  let depth = 0;
  let inString = false;
  let escaped = false;
  /** Where the string being read began, when it is directly inside the top-level object (it may be a key). */
  let stringStart = -1;
  /** The last string read directly inside the top-level object; it is a key if a colon follows. */
  let lastString: string | null = null;
  /** The key whose value is being read, directly inside the top-level object. */
  let currentKey: string | null = null;
  /** Inside the top-level object's `key` array. */
  let inArray = false;
  /** Where the item being read began. */
  let itemStart = -1;
  /** The top-level object is complete: the rest is ignored. */
  let finished = false;

  return {
    /** Read the next piece of text; returns the items completed in it, in order. */
    push(piece: string): unknown[] {
      text += piece;
      const items: unknown[] = [];
      for (; i < text.length && !finished; i++) {
        const ch = text[i];
        if (inString) {
          if (escaped) escaped = false;
          else if (ch === "\\") escaped = true;
          else if (ch === '"') {
            inString = false;
            if (stringStart >= 0) lastString = parse(text.slice(stringStart, i + 1)) as string | null;
            stringStart = -1;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
          if (depth === 1) stringStart = i;
        } else if (ch === ":") {
          if (depth === 1) currentKey = lastString;
        } else if (ch === ",") {
          if (depth === 1) currentKey = lastString = null;
        } else if (ch === "{" || ch === "[") {
          depth++;
          if (depth === 2 && ch === "[" && currentKey === key) inArray = true;
          else if (depth === 3 && ch === "{" && inArray) itemStart = i;
        } else if (ch === "}" || ch === "]") {
          if (depth === 3 && ch === "}" && itemStart >= 0) {
            const item = parse(text.slice(itemStart, i + 1));
            if (item !== undefined) items.push(item);
            itemStart = -1;
          }
          if (depth > 0) depth--;
          if (depth === 1) inArray = false;
          if (depth === 0 && ch === "}") finished = true;
        }
      }
      return items;
    },
  };
}

function parse(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

// Settings → General and Feedback: the inline script that applies text size and font before the
// first paint (including when storage is blocked), the slider's keys, the server's check of saved
// settings, and the feedback check. Also that the CSS and the database allow exactly the values
// the app offers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { characterCount, checkFeedback, FEEDBACK_MAX, FEEDBACK_MIN } from "@/lib/feedback";
import { appearanceScript, cleanAppearance, FONT_KEY, FONTS, LOGO_STYLE_KEY, TEXT_SIZE_KEY, TEXT_SIZES, textSizeStep } from "@/lib/settings";
import { parseSettings } from "@/lib/settings-schema";

/** Runs the inline script against a fake <html> and storage; returns the attributes it set. */
function runScript(stored: Record<string, string> | "blocked") {
  const attrs: Record<string, string> = {};
  const localStorage = {
    getItem(key: string) {
      if (stored === "blocked") throw new Error("SecurityError: storage is blocked");
      return stored[key] ?? null;
    },
  };
  const document = { documentElement: { setAttribute: (name: string, value: string) => (attrs[name] = value) } };
  vm.runInNewContext(appearanceScript, { document, localStorage });
  return attrs;
}

test("text size stops: the five sizes asked for, in order", () => {
  assert.deepEqual(
    TEXT_SIZES.map((s) => [s.label, s.scale]),
    [["Extra small", 0.85], ["Small", 0.92], ["Default", 1], ["Large", 1.12], ["Extra large", 1.25]],
  );
});

test("the inline script applies a saved text size and font before the first paint", () => {
  assert.deepEqual(runScript({ [TEXT_SIZE_KEY]: "xl", [FONT_KEY]: "lora" }), { "data-text-size": "xl", "data-font": "lora" });
});

test("the inline script leaves the defaults alone (no attribute for Default size or font)", () => {
  assert.deepEqual(runScript({ [TEXT_SIZE_KEY]: "m", [FONT_KEY]: "default" }), {});
  assert.deepEqual(runScript({}), {});
});

test("the inline script applies a saved logo style, and only a known one", () => {
  assert.deepEqual(runScript({ [LOGO_STYLE_KEY]: "syne" }), { "data-logo-style": "syne" });
  assert.deepEqual(runScript({ [LOGO_STYLE_KEY]: "match" }), {});
  assert.deepEqual(runScript({ [LOGO_STYLE_KEY]: "papyrus" }), {});
});

test("the logo style stays on the device: the account's settings don't take it", () => {
  assert.equal(parseSettings({ font: "inter", logoStyle: "syne" }).ok, false);
  assert.deepEqual(cleanAppearance({ font: "inter", logoStyle: "syne" }), { font: "inter" });
});

test("the inline script ignores unknown or broken values", () => {
  assert.deepEqual(runScript({ [TEXT_SIZE_KEY]: "huge", [FONT_KEY]: "comic-sans" }), {});
  assert.deepEqual(runScript({ [TEXT_SIZE_KEY]: '"><script>', [FONT_KEY]: "" }), {});
});

test("the inline script falls back to the defaults when storage is blocked (and doesn't throw)", () => {
  assert.deepEqual(runScript("blocked"), {});
});

test("the slider's keys: arrows step, Home and End jump, nothing goes past the ends", () => {
  assert.equal(textSizeStep(2, "ArrowRight"), 3);
  assert.equal(textSizeStep(2, "ArrowUp"), 3);
  assert.equal(textSizeStep(2, "ArrowLeft"), 1);
  assert.equal(textSizeStep(2, "ArrowDown"), 1);
  assert.equal(textSizeStep(2, "Home"), 0);
  assert.equal(textSizeStep(2, "End"), 4);
  assert.equal(textSizeStep(4, "ArrowRight"), 4);
  assert.equal(textSizeStep(0, "ArrowLeft"), 0);
  assert.equal(textSizeStep(1, "PageUp"), 2);
  assert.equal(textSizeStep(1, "Tab"), null);
  assert.equal(textSizeStep(1, "a"), null);
});

test("globals.css scales the root font size by exactly each stop's scale", () => {
  const css = readFileSync("app/globals.css", "utf8");
  for (const s of TEXT_SIZES) {
    const rule = css.match(new RegExp(`html\\[data-text-size="${s.id}"\\]:has\\(\\[data-app\\]\\)\\s*\\{\\s*font-size:\\s*([\\d.]+)%`));
    if (s.id === "m") assert.equal(rule, null, "Default needs no rule");
    else assert.equal(Number(rule?.[1]) / 100, s.scale, `${s.id}: ${rule?.[1]}%`);
  }
});

test("globals.css has a rule for every font but the default", () => {
  const css = readFileSync("app/globals.css", "utf8");
  for (const f of FONTS) {
    const has = css.includes(`html[data-font="${f.id}"] [data-app]`);
    assert.equal(has, f.id !== "default", f.id);
  }
});

test("the database allows exactly the text sizes and fonts the app offers", () => {
  const sql = readFileSync("supabase/migrations/add_settings_feedback.sql", "utf8");
  const list = (key: string) => [...(sql.match(new RegExp(`settings ->> '${key}' in \\(([^)]*)\\)`))?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(list("textSize"), TEXT_SIZES.map((s) => s.id));
  assert.deepEqual(list("font"), FONTS.map((f) => f.id));
  assert.deepEqual(list("theme"), ["light", "dark", "system"]);
});

test("the server accepts only theme, text size and font, with allowed values", () => {
  assert.equal(parseSettings({ theme: "dark", textSize: "xl", font: "mono" }).ok, true);
  assert.equal(parseSettings({}).ok, true);
  assert.equal(parseSettings({ theme: "dark", plan: "pro" }).ok, false, "unknown key");
  assert.equal(parseSettings({ textSize: "huge" }).ok, false, "unknown value");
  assert.equal(parseSettings({ textSize: 5 }).ok, false, "not text");
  assert.equal(parseSettings({ font: "noto-kr" }).ok, false, "a font that isn't offered");
  assert.equal(parseSettings(["dark"]).ok, false, "not an object");
  assert.equal(parseSettings(null).ok, false);
  assert.equal(parseSettings(undefined).ok, false, "no body (too long or not JSON)");
});

test("settings read back from the server are cleaned (unknown keys and values dropped)", () => {
  assert.deepEqual(cleanAppearance({ theme: "dark", textSize: "huge", font: "lora", extra: 1 }), { theme: "dark", font: "lora" });
  assert.deepEqual(cleanAppearance("dark"), {});
});

test("feedback: a category and 10 to 2,000 characters (counted after trimming, as the database does)", () => {
  assert.equal(checkFeedback({ category: "bug", message: "The quiz button does nothing." }).ok, true);
  assert.equal(checkFeedback({ category: "praise", message: "An unknown category here." }).ok, false);
  assert.equal(checkFeedback({ message: "No category was chosen." }).ok, false);
  assert.equal(checkFeedback({ category: "idea", message: `   ${"x".repeat(FEEDBACK_MIN - 1)}   ` }).ok, false);
  assert.equal(checkFeedback({ category: "idea", message: "x".repeat(FEEDBACK_MIN) }).ok, true);
  assert.equal(checkFeedback({ category: "idea", message: "x".repeat(FEEDBACK_MAX) }).ok, true);
  assert.equal(checkFeedback({ category: "idea", message: "x".repeat(FEEDBACK_MAX + 1) }).ok, false);
  assert.equal(checkFeedback(null).ok, false);
});

test("feedback: an emoji counts as one character, Korean too", () => {
  assert.equal(characterCount("😀😀"), 2);
  assert.equal(characterCount("한국어"), 3);
  const r = checkFeedback({ category: "other", message: "😀".repeat(FEEDBACK_MAX) });
  assert.equal(r.ok, true);
});

test("feedback: only an explicit true asks for a reply, and the message is stored trimmed", () => {
  const r = checkFeedback({ category: "bug", message: "  Something is broken here.  ", contactOk: "yes" });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.feedback.contactOk, false);
    assert.equal(r.feedback.message, "Something is broken here.");
  }
});

// What the page shows while the summary and the quiz are written (components/SummaryPanel.tsx,
// QuizPanel.tsx, GenerationStatus.tsx): the model's words only ever as text, half-written or odd
// output never breaking the page, no answers before the quiz is complete, a quiet status line, and
// screen updates batched per frame (lib/study-tools.ts perFrame).
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import GenerationStatus, { type GenerationState } from "@/components/GenerationStatus";
import { LiveQuiz } from "@/components/QuizPanel";
import { LiveSummary } from "@/components/SummaryPanel";
import { parsePartialJson } from "@/lib/ai/partial-json";
import type { StudySummary } from "@/lib/ai/schemas";
import { perFrame } from "@/lib/study-tools";
import type { QuizQuestion } from "@/lib/types";

const live = (raw: string, writing = true) =>
  renderToStaticMarkup(createElement(LiveSummary, { partial: parsePartialJson(raw) as Partial<StudySummary>, writing }));

test("half-written markdown and HTML in the summary stay plain text: nothing is read as HTML", () => {
  const html = live(
    '{"title":"<img src=x onerror=alert(1)> **Bold that never closes","overview":{"topic":"<script>alert(1)</script> _half","purpose":"# not a heading"},' +
      '"sections":[{"heading":"[link](javascript:alert(1)) `code","explanation":"- a list that stops <b>here',
  );
  assert.ok(!/<img|<script|<b>|<a /.test(html), "no tag from the model's text");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt; **Bold that never closes"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt; _half"));
  assert.ok(html.includes("# not a heading"));
  assert.ok(html.includes("[link](javascript:alert(1)) `code"));
  assert.ok(html.includes("- a list that stops &lt;b&gt;here"), "the half-written last string is shown as far as it got");
});

test("odd values where text belongs (objects, numbers, nulls) are skipped, never shown or crashing the page", () => {
  const html = live(
    '{"title":{"text":"x"},"overview":"flat","sections":[null,"a string",{"heading":["list"],"explanation":5,"keyPoints":[1,null,{"x":1},"kept point"]},{"heading":"Real heading","explanation":"Real text"}]}',
  );
  assert.ok(!html.includes("[object Object]"));
  assert.ok(html.includes("kept point") === false, "a section with no text heading or explanation isn't shown");
  assert.ok(html.includes("Real heading") && html.includes("Real text"));
});

test("while writing: busy, with a caret that only moves when motion is allowed; interrupted: not busy, no caret", () => {
  const writing = live('{"title":"Lab 3"', true);
  assert.match(writing, /aria-busy="true"/);
  assert.ok(writing.includes("motion-safe:animate-pulse"));
  assert.ok(!/(?<![:\w-])animate-(pulse|spin)/.test(writing), "every animation is motion-safe");
  const interrupted = live('{"title":"Lab 3"', false);
  assert.match(interrupted, /aria-busy="false"/);
  assert.ok(!interrupted.includes("Still writing"));
});

test("questions being written show their options, never their answers or explanations", () => {
  const question: QuizQuestion = {
    question: "Which sort is stable? <b>bold</b>",
    options: ["Merge sort", "Quick sort", "Heap sort", "Selection sort"],
    answerIndex: 0,
    explanation: "EXPLANATION-ONLY-AFTER-ANSWERING",
    difficulty: "easy",
    topic: "Stability",
  };
  const html = renderToStaticMarkup(createElement(LiveQuiz, { questions: [question], writing: true }));
  assert.ok(html.includes("Which sort is stable? &lt;b&gt;bold&lt;/b&gt;"));
  for (const option of question.options) assert.ok(html.includes(option));
  assert.ok(!html.includes("EXPLANATION-ONLY-AFTER-ANSWERING"));
  assert.ok(!/Correct|✓|success/.test(html), "nothing marks the right answer");
  assert.ok(!html.includes("<button"), "nothing can be answered yet");
  assert.match(html, /aria-busy="true"/);
});

test("the status line: each state, never a live region (the panels announce start and end once), motion only if allowed", () => {
  for (const state of ["starting", "writing", "done", "interrupted"] as GenerationState[]) {
    const html = renderToStaticMarkup(createElement(GenerationStatus, { state, detail: "3 so far" }));
    assert.ok(!/role="(status|alert)"|aria-live/.test(html), `${state}: not announced`);
    assert.ok(html.includes({ starting: "Starting…", writing: "Writing…", done: "Done", interrupted: "Interrupted" }[state]));
    assert.ok(!/(?<![:\w-])animate-(pulse|spin)/.test(html), `${state}: every animation is motion-safe`);
  }
});

test("updates are batched: many pieces in one frame render once; flush renders at once", () => {
  const frames: (() => void)[] = [];
  const g = globalThis as unknown as { requestAnimationFrame: (f: () => void) => number; cancelAnimationFrame: (id: number) => void };
  const saved = { raf: g.requestAnimationFrame, caf: g.cancelAnimationFrame };
  g.requestAnimationFrame = (f) => frames.push(f);
  g.cancelAnimationFrame = (id) => {
    frames[id - 1] = () => {};
  };
  try {
    let renders = 0;
    const show = perFrame(() => renders++);
    for (let i = 0; i < 50; i++) show();
    assert.equal(frames.length, 1, "one frame requested for 50 pieces");
    frames[0]();
    assert.equal(renders, 1);
    show();
    show.flush();
    assert.equal(renders, 2, "flush renders at once");
    frames[1]();
    assert.equal(renders, 2, "and the pending frame no longer renders");
  } finally {
    g.requestAnimationFrame = saved.raf;
    g.cancelAnimationFrame = saved.caf;
  }
});

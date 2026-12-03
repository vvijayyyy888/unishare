// The incremental scanner that finds each finished question in a quiz answer while it is still
// being written (lib/ai/json-items.ts).
import assert from "node:assert/strict";
import test from "node:test";
import { jsonArrayItems } from "@/lib/ai/json-items";

/** Questions full of things that could fool a scanner: quotes, escapes, braces in strings, emoji, Korean, nesting. */
const QUESTIONS = [
  {
    question: 'Which sort is "stable"? {not a brace} [nor a bracket] "questions": [ no',
    options: ["A \\ backslash", 'B "quoted" \\"', "C 😀 emoji, 🧪 test", "D 한국어 정렬 é"],
    answerIndex: 1,
    explanation: "Line\nbreak, tab\t, é and   escaped; a closing }] in text.",
    difficulty: "easy",
    topic: "Stability",
    extra: { nested: [[1, 2, [3]], { deep: ["x", { y: "}" }] }] },
  },
  { question: "Second", options: ["a", "b"], answerIndex: 0, explanation: "e", difficulty: "hard", topic: "t" },
  { question: "Third }]", options: ["x", "y", "z", "w"], answerIndex: 3, explanation: '\\"', difficulty: "medium", topic: "u" },
];

/** As a model writes it: in a code fence, pretty-printed, with estimatedTopics after the questions. */
const ANSWER = "```json\n" + JSON.stringify({ questions: QUESTIONS, estimatedTopics: 4 }, null, 1) + "\n```";

const scan = (pieces: string[], key = "questions") => {
  const scanner = jsonArrayItems(key);
  return pieces.flatMap((piece) => scanner.push(piece));
};

test("the whole answer at once: every question, once, in order", () => {
  assert.deepEqual(scan([ANSWER]), QUESTIONS);
});

test("one character at a time: a question comes out exactly at the brace that closes it, never before", () => {
  const scanner = jsonArrayItems("questions");
  const seen: unknown[] = [];
  for (let i = 0; i < ANSWER.length; i++) {
    for (const item of scanner.push(ANSWER[i])) {
      assert.equal(ANSWER[i], "}", "only a closing brace completes a question");
      seen.push(item);
      assert.deepEqual(item, QUESTIONS[seen.length - 1], "complete and in order");
    }
  }
  assert.equal(seen.length, QUESTIONS.length, "each exactly once");
});

test("cut anywhere (inside strings, escapes, between an emoji's two halves, in Korean): the same questions", () => {
  for (let cut = 1; cut < ANSWER.length; cut++) {
    assert.deepEqual(scan([ANSWER.slice(0, cut), ANSWER.slice(cut)]), QUESTIONS, `cut at ${cut} (${JSON.stringify(ANSWER.slice(cut - 2, cut + 2))})`);
  }
});

test("300 random chunkings: the same questions every time", () => {
  let seed = 7;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let run = 0; run < 300; run++) {
    const pieces: string[] = [];
    for (let i = 0; i < ANSWER.length; ) {
      const size = 1 + Math.floor(random() * 40);
      pieces.push(ANSWER.slice(i, i + size));
      i += size;
    }
    assert.deepEqual(scan(pieces), QUESTIONS, `run ${run}`);
  }
});

test("only the top-level object's questions count: not the same key nested deeper, in a string, or an escaped key", () => {
  const answer = JSON.stringify({
    meta: { questions: [{ nested: true }] },
    note: "questions",
    list: ["questions", { questions: [{ alsoNested: true }] }],
    questions: [{ a: 1 }],
    tail: [{ b: 2 }],
  });
  assert.deepEqual(scan([answer]), [{ a: 1 }]);
  assert.deepEqual(scan(['{"quest\\u0069ons": [{"escaped": "key"}]}']), [{ escaped: "key" }]);
});

test("items that aren't objects or aren't valid JSON are skipped; text after the answer is ignored", () => {
  const answer = 'Here you go: {"questions": [1, "two", {"ok": true}, {"bad": tru}, null, {"also": "ok"}], "estimatedTopics": 3} trailing {"questions": [{"x": 1}]}';
  assert.deepEqual(scan([answer]), [{ ok: true }, { also: "ok" }]);
});

test("an answer that stops part-way gives only the questions finished before it", () => {
  const cut = ANSWER.indexOf('"Third');
  assert.deepEqual(scan([ANSWER.slice(0, cut)]), QUESTIONS.slice(0, 2));
});

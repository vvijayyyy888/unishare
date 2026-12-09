// The Tutor in the browser: the saved chat, streaming, Stop, Regenerate, New chat and the messages shown for
// each kind of failure, with `fetch` replaced by a script of mocked answers: no server, no database, no AI.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { starterQuestions } from "@/lib/tutor-starters";
import { AiError } from "@/lib/ai";
import { clearChat, getSession, loadHistory, regenerate, sendMessage, stopAnswer } from "@/lib/tutor-session";

// ---- A mocked server ----

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

const realFetch = globalThis.fetch;
const calls: Call[] = [];
let route: (call: Call, signal: AbortSignal | undefined) => Response | Promise<Response>;
const errors: string[] = [];
const realConsoleError = console.error;

beforeEach(() => {
  calls.length = 0;
  errors.length = 0;
  console.error = (...args: unknown[]) => void errors.push(args.map(String).join(" "));
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const call: Call = { method: init?.method ?? "GET", path: url, body: typeof init?.body === "string" ? JSON.parse(init.body) : null };
    calls.push(call);
    if (url.startsWith("/api/ai/usage")) return json({ signedIn: true, limit: 20, used: 3, remaining: 17, resetsAt: "2099-01-01T00:00:00.000Z" });
    return route(call, init?.signal ?? undefined);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realConsoleError;
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const lines = (events: object[]) => events.map((e) => `${JSON.stringify(e)}\n`).join("");
const ndjson = (events: object[]) => new Response(lines(events), { status: 200, headers: { "Content-Type": "application/x-ndjson" } });

/** A streamed answer the test releases piece by piece; it errors with an abort when the request is aborted. */
function live(signal: AbortSignal | undefined) {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  signal?.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")), { once: true });
  return {
    response: new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson" } }),
    send: (event: object) => controller.enqueue(encoder.encode(lines([event]))),
    end: () => controller.close(),
  };
}

const tick = () => new Promise((r) => setTimeout(r, 5));
async function until(check: () => boolean) {
  for (let i = 0; i < 200 && !check(); i++) await tick();
  assert.ok(check(), "timed out waiting");
}

let materials = 0;
const newId = () => `material-${++materials}`;
const answerEvents = (text: string, extra: object = {}) => [
  { type: "start", v: 1 },
  { type: "token", text },
  { type: "done", suggestions: ["Why?"], saved: true, ...extra },
];

// ---- The saved chat ----

test("tutor chat: the saved chat is loaded once, oldest first, and shown as the conversation", async () => {
  const id = newId();
  route = () => json({ messages: [{ role: "user", content: "What is a tort?" }, { role: "assistant", content: "A civil wrong." }] });
  assert.equal(getSession(id).history, "idle");
  const loading = loadHistory(id);
  assert.equal(getSession(id).history, "loading");
  await loading;
  assert.deepEqual(getSession(id).messages.map((m) => m.content), ["What is a tort?", "A civil wrong."]);
  assert.equal(getSession(id).history, "ready");
  await loadHistory(id);
  assert.equal(calls.filter((c) => c.path.startsWith("/api/ai/tutor/history")).length, 1, "once per page visit");
  assert.equal(calls[0].path, `/api/ai/tutor/history?materialId=${id}`);
});

test("tutor chat: signed out, the saved chat is just empty; a failed load says so and Try again loads it", async () => {
  const out = newId();
  route = () => json({ error: "Log in to use the tutor.", code: "unauthenticated" }, 401);
  await loadHistory(out);
  assert.deepEqual([getSession(out).messages.length, getSession(out).history, getSession(out).historyError], [0, "ready", null]);

  const id = newId();
  route = () => json({ error: "We couldn't load your earlier chat. Please try again.", code: "failed" }, 500);
  await loadHistory(id);
  assert.equal(getSession(id).history, "error");
  assert.equal(getSession(id).historyError, "We couldn't load your earlier chat. Please try again.");
  const before = calls.length;
  await loadHistory(id);
  assert.equal(calls.length, before, "a failed load isn't retried by itself");
  route = () => json({ messages: [{ role: "user", content: "Hi" }] });
  await loadHistory(id, true);
  assert.deepEqual([getSession(id).history, getSession(id).messages.length], ["ready", 1]);
});

// ---- Asking ----

test("tutor chat: a question streams in, only the question is sent, and the follow-ups arrive with the finished answer", async () => {
  const id = newId();
  let stream!: ReturnType<typeof live>;
  route = (_call, signal) => (stream = live(signal)).response;
  const asking = sendMessage(id, "  What is quick sort?  ");
  await until(() => !!stream);
  assert.deepEqual(calls[0].body, { materialId: id, message: "What is quick sort?", regenerate: false }, "no history and no scope in the request");
  assert.deepEqual([getSession(id).busy, getSession(id).waiting], [true, true]);

  stream.send({ type: "start", v: 1 });
  stream.send({ type: "token", text: "It picks " });
  await until(() => getSession(id).messages.at(-1)?.role === "assistant");
  assert.deepEqual([getSession(id).waiting, getSession(id).busy, getSession(id).messages.at(-1)?.content], [false, true, "It picks "]);
  stream.send({ type: "token", text: "a pivot." });
  stream.send({ type: "done", suggestions: ["Why is it fast?"], saved: true });
  stream.end();
  await asking;

  const s = getSession(id);
  assert.deepEqual(s.messages.map((m) => [m.role, m.content]), [["user", "What is quick sort?"], ["assistant", "It picks a pivot."]]);
  assert.deepEqual([s.busy, s.waiting, s.messages[1].suggestions, s.messages[1].unsaved], [false, false, ["Why is it fast?"], undefined]);
  assert.ok(calls.some((c) => c.path === "/api/ai/usage"), "the uses left are read again");
});

test("tutor chat: a second question while one is being answered is ignored", async () => {
  const id = newId();
  let stream!: ReturnType<typeof live>;
  route = (_call, signal) => (stream = live(signal)).response;
  const first = sendMessage(id, "One");
  await until(() => !!stream);
  await sendMessage(id, "Two");
  assert.equal(calls.filter((c) => c.path === "/api/ai/tutor").length, 1);
  stream.send({ type: "done", suggestions: [], saved: true });
  stream.end();
  await first;
});

test("tutor chat: an answer that couldn't be saved is shown, marked as not saved", async () => {
  const id = newId();
  route = () => ndjson(answerEvents("Fine.", { saved: false }));
  await sendMessage(id, "Q");
  assert.equal(getSession(id).messages[1].unsaved, true);
  assert.equal(getSession(id).messages[1].content, "Fine.");
});

test("tutor chat: each failure has its own plain message, shown as the answer, never a raw error", async () => {
  const cases: [string, () => Response | Promise<Response>, RegExp][] = [
    ["limit reached", () => json({ error: "You've used all your AI uses for today. They reset at midnight UTC.", code: "daily_limit" }, 429), /used all your AI uses for today/],
    ["provider busy", () => json({ error: "The AI is busy, try again in a minute.", code: "busy" }, 503), /AI is busy, try again in a minute/],
    ["material too large", () => json({ error: "This material is too long for the AI to read in one go. Try a shorter file, or ask about one part of it.", code: "too_large" }, 413), /too long for the AI/],
    ["still answering", () => json({ error: "Your tutor is still answering. Wait for it to finish, then ask again.", code: "duplicate" }, 409), /still answering/],
    ["message too long", () => json({ error: "That message is too long. Please keep it under 2,000 characters.", code: "invalid" }, 400), /under 2,000 characters/],
    ["logged out", () => json({ error: "Log in to use the AI study tools.", code: "unauthenticated" }, 401), /Log in/],
    ["no network", () => Promise.reject(new TypeError("fetch failed: ECONNREFUSED 127.0.0.1:3000")), /couldn't reach the server\. Check your connection/],
    ["the server crashed (HTML)", () => new Response("<html>Internal Server Error at /var/app/route.js:12</html>", { status: 500 }), /Something went wrong with the AI/],
    ["the stream broke off", () => new Response(lines([{ type: "start", v: 1 }, { type: "token", text: "Half an ans" }]), { status: 200 }), /cut off/],
    ["the AI failed during the answer", () => ndjson([{ type: "start", v: 1 }, { type: "token", text: "Half" }, { type: "error", message: "The AI is busy, try again in a minute.", code: "busy" }]), /AI is busy/],
    ["garbage in the stream", () => new Response("{not json\n", { status: 200 }), /couldn't answer that just now/],
  ];
  for (const [name, answer, shown] of cases) {
    const id = newId();
    route = answer;
    await sendMessage(id, "A question");
    const s = getSession(id);
    const reply = s.messages.at(-1)!;
    assert.deepEqual([s.busy, s.waiting, reply.role, reply.failed], [false, false, "assistant", true], name);
    assert.match(reply.content, shown, name);
    assert.ok(!/ECONNREFUSED|route\.js|SyntaxError|<html>|\bat \//.test(reply.content), `${name}: no raw error text`);
  }
});

test("tutor chat: Stop keeps what was written, ends the answer and cancels the request", async () => {
  const id = newId();
  let stream!: ReturnType<typeof live>;
  let aborted = false;
  route = (_call, signal) => {
    signal?.addEventListener("abort", () => (aborted = true));
    return (stream = live(signal)).response;
  };
  const asking = sendMessage(id, "Explain heaps");
  await until(() => !!stream);
  stream.send({ type: "token", text: "A heap is " });
  await until(() => getSession(id).messages.at(-1)?.content === "A heap is ");
  stopAnswer(id);
  await asking;

  const s = getSession(id);
  assert.equal(aborted, true);
  assert.deepEqual([s.busy, s.waiting], [false, false]);
  assert.deepEqual([s.messages.at(-1)?.content, s.messages.at(-1)?.stopped, s.messages.at(-1)?.failed], ["A heap is", true, undefined]);

  // Stopping before the first word leaves a stopped answer with no text.
  const early = newId();
  route = (_call, signal) => (stream = live(signal)).response;
  const waiting = sendMessage(early, "Quick");
  await until(() => getSession(early).busy);
  await tick();
  stopAnswer(early);
  await waiting;
  assert.deepEqual([getSession(early).messages.at(-1)?.content, getSession(early).messages.at(-1)?.stopped, getSession(early).busy], ["", true, false]);
  stopAnswer(early); // nothing to stop: no effect
});

test("tutor chat: Regenerate asks the last question again, replaces the last answer, and 'Try again' after a failure does the same", async () => {
  const id = newId();
  route = () => json({ messages: [{ role: "user", content: "What is a tort?" }, { role: "assistant", content: "Old answer." }] });
  await loadHistory(id);
  route = () => ndjson(answerEvents("New answer."));
  await regenerate(id);
  const asked = calls.filter((c) => c.method === "POST" && c.path === "/api/ai/tutor");
  assert.deepEqual(asked.at(-1)?.body, { materialId: id, message: "What is a tort?", regenerate: true });
  assert.deepEqual(getSession(id).messages.map((m) => m.content), ["What is a tort?", "New answer."]);

  route = () => json({ error: "The AI is busy, try again in a minute.", code: "busy" }, 503);
  await regenerate(id);
  assert.equal(getSession(id).messages.at(-1)?.failed, true);
  assert.equal(getSession(id).messages.length, 2, "one question, one (failed) answer");
  route = () => ndjson(answerEvents("Third answer."));
  await regenerate(id);
  assert.deepEqual(getSession(id).messages.map((m) => m.content), ["What is a tort?", "Third answer."]);

  const empty = newId();
  const before = calls.length;
  await regenerate(empty);
  assert.equal(calls.length, before, "nothing to regenerate in an empty chat");
});

// ---- New chat ----

test("tutor chat: New chat deletes the saved chat on the server, then the conversation is empty; a failure keeps it and says why", async () => {
  const id = newId();
  route = () => ndjson(answerEvents("An answer."));
  await sendMessage(id, "A question");
  assert.equal(getSession(id).messages.length, 2);

  route = () => json({ error: "We couldn't clear your chat. Please try again.", code: "failed" }, 500);
  await assert.rejects(() => clearChat(id), (err: unknown) => err instanceof AiError && /couldn't clear your chat/.test(err.message));
  assert.equal(getSession(id).messages.length, 2, "nothing was removed from the screen");

  route = () => json({ cleared: true });
  await clearChat(id);
  assert.equal(calls.at(-1)?.method, "DELETE");
  assert.equal(calls.at(-1)?.path, `/api/ai/tutor/history?materialId=${id}`);
  assert.deepEqual([getSession(id).messages.length, getSession(id).history, getSession(id).busy], [0, "ready", false]);
});

test("tutor chat: New chat refuses while an answer is being written", async () => {
  const id = newId();
  let stream!: ReturnType<typeof live>;
  route = (_call, signal) => (stream = live(signal)).response;
  const asking = sendMessage(id, "Q");
  await until(() => !!stream);
  await assert.rejects(() => clearChat(id), (err: unknown) => err instanceof AiError && /Stop the answer first/.test(err.message));
  assert.ok(!calls.some((c) => c.method === "DELETE"));
  stopAnswer(id);
  await asking;
});

// ---- The starter questions ----

test("starter questions: three or four, from the kind of material and Core concepts when there are some", () => {
  const types = ["Lecture", "Questions", "Projects", "Code", "Book", "Other"] as const;
  for (const type of types) {
    for (const terms of [[], ["Merge sort"], ["Merge sort", "Quick sort"], ["Merge sort", "Quick sort", "Heap sort", "Stability"]]) {
      const starters = starterQuestions(type, terms);
      assert.ok(starters.length >= 3 && starters.length <= 4, `${type} / ${terms.length} concepts: ${starters.length}`);
      assert.equal(new Set(starters).size, starters.length, "no repeats");
      assert.ok(starters.every((s) => s.trim().length > 5 && s.length < 120));
    }
  }
  assert.deepEqual(starterQuestions("Lecture"), ["Explain the main idea simply", "Summarize this lecture in five key points", "What should I remember for an exam?", "Give me an example"]);
  const withConcepts = starterQuestions("Code", ["Recursion", "Base case", "Call stack"]);
  assert.deepEqual(withConcepts, [`Explain "Recursion" in simple words`, `How are "Base case" and "Call stack" related?`, "Explain what this code does, step by step", "What should I remember for an exam?"]);
  assert.ok(starterQuestions("Other", ["Only one concept"])[0].includes("Only one concept"));
  assert.ok(starterQuestions("Book", ["x".repeat(300)]).every((s) => s.length < 120), "a very long concept name is shortened");
  assert.deepEqual(starterQuestions("Lecture", ["", "  "]), starterQuestions("Lecture"), "empty names are ignored");
});

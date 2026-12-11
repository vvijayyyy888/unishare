// The summary and the quiz streamed to the reader, with a fake streaming provider in place of the real
// one (fake-provider.ts): the real routes' streaming code, the real provider code (fallback, timeouts)
// and the real summary and quiz generators run, but nothing leaves this machine. The cache and the daily
// use are fakes too: these tests never touch the database.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { AiFile } from "@/lib/ai/provider";
import { quizResponse, type QuizBody, type QuizDeps } from "@/lib/ai/quiz-stream";
import { quizSchema, studySummarySchema } from "@/lib/ai/schemas";
import type { AiRequestContext } from "@/lib/ai/server";
import { studySummary } from "@/lib/ai/study-summary";
import { startSummaryJob } from "@/lib/ai/summary-jobs";
import { streamSummary, summaryFor } from "@/lib/ai/summary-service";
import { StepTimer } from "@/lib/ai/timing";
import { quiz } from "@/lib/ai/tools";
import { DEFAULT_SUMMARY_STYLE } from "@/lib/study-options";
import { chunked, installFakeProvider, overloaded } from "./fake-provider";
import { DOCUMENT, question, quizAnswer, SUMMARY } from "./samples";

// Without these the server's admin client (cache writes, refunds) stays off: nothing can reach the database.
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

// Every log line, to check at the end that none carries the document's text or the AI's answers.
const logs: string[] = [];
for (const level of ["log", "info", "warn", "error"] as const) {
  console[level] = (...args: unknown[]) => {
    logs.push(args.map((a) => (typeof a === "string" ? a : a instanceof Error ? `${a.name}: ${a.message}` : JSON.stringify(a))).join(" "));
  };
}

type Event = { type: string; [key: string]: unknown };
type ShownQuestion = { question: string };

let fake: ReturnType<typeof installFakeProvider> | undefined;
afterEach(() => fake?.restore());

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

async function waitFor(check: () => boolean, ms = 2_000) {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** A streamed answer's events, one at a time, as the browser reads them. */
function reader(res: Response) {
  const lines = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  const next = async (): Promise<Event | null> => {
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim()) return JSON.parse(line) as Event;
        continue;
      }
      const { value, done } = await lines.read();
      if (done) return null;
      buffer += value;
    }
  };
  return {
    next,
    async rest() {
      const events: Event[] = [];
      for (let e = await next(); e; e = await next()) events.push(e);
      return events;
    },
    cancel: () => lines.cancel(),
  };
}

const questionsOf = (events: Event[]) => events.filter((e) => e.type === "question").map((e) => (e.question as ShownQuestion).question);

// ---- Quiz ----

let materials = 0;

function quizRequest(body: Partial<QuizBody> = {}, materialId = `material-${++materials}`) {
  const request = new Request("http://localhost/api/ai/quiz", { method: "POST" });
  const ctx = {
    supabase: {},
    userId: "user-1",
    material: { id: materialId },
    body: { materialId, action: "generate", count: 4, types: "mcq", excludeTopics: [], previousQuestions: [], ...body },
    tool: { provider: "gemini", materialTitle: "Lecture 4", materialText: DOCUMENT, signal: request.signal },
  } as unknown as AiRequestContext<QuizBody>;
  return { request, ctx };
}

/** The app around the quiz route: a cache (empty, or holding `saved`) and the daily use with its refund rule. */
function app(saved: unknown = null) {
  const record = { saves: [] as unknown[], reads: 0, claims: 0, refunds: 0, activity: [] as string[] };
  const deps: QuizDeps = {
    readCache: (async () => {
      record.reads++;
      return saved;
    }) as unknown as QuizDeps["readCache"],
    writeCache: async (_key, result) => {
      record.saves.push(result);
    },
    claimCounted: (async () => {
      record.claims++;
      // The rule of lib/ai/server.ts claimCounted: the use is given back only if cancelled before a result.
      return async <T,>(signal: AbortSignal | undefined, fn: () => Promise<T>) => {
        try {
          return await fn();
        } catch (err) {
          if (signal?.aborted) record.refunds++;
          throw err;
        }
      };
    }) as unknown as QuizDeps["claimCounted"],
    quiz,
    record: (userId, kind) => void record.activity.push(`${userId} ${kind}`),
  };
  return { record, deps };
}

test("quiz: the first question reaches the reader while the model is still writing; done is exactly what is saved", async () => {
  const last = deferred();
  fake = installFakeProvider("gemini", () => ({ chunks: chunked(JSON.stringify(quizAnswer(4)), 40), holdLast: last.promise }));
  const { request, ctx } = quizRequest();
  const { record, deps } = app();
  const res = await quizResponse(request, ctx, deps);
  assert.equal(res.headers.get("Content-Type"), "application/x-ndjson; charset=utf-8");
  assert.equal(res.headers.get("Cache-Control"), "no-cache, no-store, no-transform");
  assert.equal(res.headers.get("X-Accel-Buffering"), "no");

  const events = reader(res);
  assert.deepEqual(await events.next(), { type: "start", v: 1 });
  const first = await events.next();
  assert.equal(first?.type, "question");
  assert.equal((first?.question as ShownQuestion).question, question(0).question);
  assert.equal(fake.calls[0].lastAt, null, "the model hasn't written its last part yet");
  assert.deepEqual(record.activity, [], "nothing is counted before the quiz is finished");

  last.resolve();
  const rest = await events.rest();
  assert.deepEqual(record.activity, ["user-1 generate"]);
  assert.deepEqual(questionsOf(rest), [1, 2, 3].map((i) => question(i).question));
  const done = rest.at(-1)!;
  assert.equal(done.type, "done");
  assert.equal(done.cached, false);
  assert.deepEqual({ questions: done.questions, estimatedTopics: done.estimatedTopics }, quizSchema.parse(quizAnswer(4)));
  assert.deepEqual(record.saves, [{ questions: done.questions, estimatedTopics: done.estimatedTopics }], "what is shown in the end is what is saved");
  assert.equal(record.claims, 1);
  assert.equal(record.refunds, 0);
});

test("quiz: a question that fails the question schema is never shown; the checked quiz decides what is saved", async () => {
  const broken = quizAnswer(4);
  broken.questions[1] = { ...broken.questions[1], answerIndex: 3, options: ["only", "two"] };
  const retry = { estimatedTopics: 9, questions: [10, 11, 12, 13].map(question) };
  fake = installFakeProvider("gemini", (_model, n) => ({ chunks: chunked(JSON.stringify(n === 0 ? broken : retry), 50) }));
  const { request, ctx } = quizRequest();
  const { record, deps } = app();
  const events = await reader(await quizResponse(request, ctx, deps)).rest();

  assert.deepEqual(questionsOf(events), [0, 2, 3].map((i) => question(i).question));
  // The answer as a whole failed the quiz schema, so it was asked for once more, as before: that one is done and saved.
  const done = events.at(-1)!;
  assert.equal(done.type, "done");
  assert.deepEqual((done.questions as ShownQuestion[]).map((q) => q.question), retry.questions.map((q) => q.question));
  assert.deepEqual(record.saves, [{ questions: done.questions, estimatedTopics: 9 }]);
});

test("quiz: repeats of earlier questions aren't shown, their replacements are, and a follow-up is never read from or saved to the cache", async () => {
  const replacement = { estimatedTopics: 12, questions: [question(4)] };
  fake = installFakeProvider("gemini", (_model, n) => ({ chunks: chunked(JSON.stringify(n === 0 ? quizAnswer(4) : replacement), 50) }));
  const { request, ctx } = quizRequest({ previousQuestions: [question(1).question], excludeTopics: ["Quick sort"] });
  const { record, deps } = app();
  const events = await reader(await quizResponse(request, ctx, deps)).rest();

  const shown = [0, 2, 3, 4].map((i) => question(i).question);
  assert.deepEqual(questionsOf(events), shown);
  assert.deepEqual((events.at(-1)!.questions as ShownQuestion[]).map((q) => q.question), shown);
  assert.equal(record.reads, 0);
  assert.deepEqual(record.saves, []);
});

test("quiz: an overloaded model is replaced by the next one before anything is written", async () => {
  fake = installFakeProvider("gemini", (_model, n) => (n === 0 ? { chunks: [], failBefore: overloaded() } : { chunks: chunked(JSON.stringify(quizAnswer(4)), 50) }));
  const { request, ctx } = quizRequest();
  const events = await reader(await quizResponse(request, ctx, app().deps)).rest();
  assert.equal(events.at(-1)!.type, "done");
  assert.equal(questionsOf(events).length, 4);
  assert.equal(fake.calls.length, 2);
  assert.notEqual(fake.calls[0].model, fake.calls[1].model);
});

test("quiz: a failure after questions were shown sends an error and keeps them: no other model, nothing saved, the use counts", async () => {
  const chunks = chunked(JSON.stringify(quizAnswer(4)), 50);
  fake = installFakeProvider("gemini", () => ({ chunks, failAfterChunks: Math.floor(chunks.length * 0.6) }));
  const { request, ctx } = quizRequest();
  const { record, deps } = app();
  const events = await reader(await quizResponse(request, ctx, deps)).rest();

  assert.ok(questionsOf(events).length >= 1, "the questions written before the failure were sent");
  assert.deepEqual(events.at(-1), { type: "error", message: "Something went wrong with the AI. Please try again.", code: "failed" });
  assert.ok(!events.some((e) => e.type === "done"));
  assert.equal(fake.calls.length, 1, "no switch to another model after output was shown");
  assert.deepEqual(record.saves, []);
  assert.equal(record.refunds, 0, "not cancelled: it counts, as before");
  assert.deepEqual(record.activity, [], "a failed quiz isn't on the activity heatmap");
});

test("quiz: Cancel aborts the model's request, gives the use back, saves nothing, and frees the quiz to start again", async () => {
  const chunks = chunked(JSON.stringify(quizAnswer(4)), 40);
  fake = installFakeProvider("gemini", () => ({ chunks, gapMs: 5 }));
  const { request, ctx } = quizRequest({}, "material-cancel");
  const { record, deps } = app();
  const events = reader(await quizResponse(request, ctx, deps));
  await events.next();
  assert.equal((await events.next())?.type, "question");
  await events.cancel();

  await waitFor(() => record.refunds === 1);
  assert.equal(fake.calls[0].signal?.aborted, true, "the model's request was aborted");
  assert.ok(fake.calls[0].sent < chunks.length, "it stopped part-way");
  assert.deepEqual(record.saves, []);
  assert.deepEqual(record.activity, [], "a cancelled quiz isn't counted");
  const again = quizRequest({}, "material-cancel");
  const second = await quizResponse(again.request, again.ctx, deps);
  await second.body?.cancel();
});

test("quiz: a saved quiz comes back at once as plain JSON, with no stream, no AI and no use; lookup never calls the AI", async () => {
  fake = installFakeProvider("gemini", () => ({ chunks: ["{}"] }));
  const saved = quizSchema.parse(quizAnswer(4));
  const { request, ctx } = quizRequest();
  const { record, deps } = app(saved);
  const res = await quizResponse(request, ctx, deps);
  assert.match(res.headers.get("Content-Type") ?? "", /^application\/json/);
  assert.deepEqual(await res.json(), { questions: saved.questions, estimatedTopics: 12, cached: true });

  const lookup = quizRequest({ action: "lookup" });
  const empty = app();
  assert.deepEqual(await (await quizResponse(lookup.request, lookup.ctx, empty.deps)).json(), { questions: null, cached: false });
  assert.equal(record.claims + empty.record.claims, 0);
  assert.deepEqual(record.activity, ["user-1 generate"], "Generate that finds a saved quiz counts; a lookup doesn't");
  assert.deepEqual(empty.record.activity, []);
  assert.equal(fake.calls.length, 0);
});

// ---- Summary ----

const summaryRequest = () => new Request("http://localhost/api/ai/summary", { method: "POST" });
const timer = () => new StepTimer("summary", "test-run-0000");

function summaryJob(key: string, pdf: AiFile | null = null) {
  return startSummaryJob(key, (emit, signal) =>
    studySummary({ provider: "gemini", materialTitle: "Lecture 4", materialText: DOCUMENT, signal }, pdf, DOCUMENT, { onEvent: emit }),
  );
}

test("summary: the first words reach the reader while the model is still writing; done is the checked summary the job saves", async () => {
  const last = deferred();
  const answer = JSON.stringify(SUMMARY);
  fake = installFakeProvider("gemini", () => ({ chunks: chunked(answer, 60), holdLast: last.promise }));
  const job = summaryJob("summary-1|v1:format=study");
  let counted = 0;
  const res = streamSummary(summaryRequest(), { kind: "job", job, joined: false }, { fileName: "lecture.pdf", timer: timer(), onDone: () => counted++ });
  assert.equal(res.headers.get("Cache-Control"), "no-cache, no-store, no-transform");

  const events = reader(res);
  assert.deepEqual(await events.next(), { type: "start", v: 1 });
  let first = await events.next();
  while (first?.type === "progress") first = await events.next();
  assert.deepEqual(first, { type: "text", text: answer.slice(0, 60) });
  assert.equal(fake.calls[0].lastAt, null, "the model hasn't written its last part yet");

  last.resolve();
  const rest = await events.rest();
  const text = [first, ...rest].filter((e) => e?.type === "text").map((e) => e!.text).join("");
  assert.equal(text, answer, "every piece arrives, in order, unchanged");
  const done = rest.at(-1)!;
  assert.equal(done.type, "done");
  assert.deepEqual(done.summary, await job.done, "done carries the job's result: what summaryFor saves");
  assert.deepEqual(done.summary, studySummarySchema.parse(SUMMARY));
  assert.equal(counted, 1, "onDone runs once, for the activity heatmap");
});

test("summary: a viewer who joins part-way gets the text so far in one event, then the rest", async () => {
  const last = deferred();
  const answer = JSON.stringify(SUMMARY);
  fake = installFakeProvider("gemini", () => ({ chunks: chunked(answer, 60), holdLast: last.promise }));
  const job = summaryJob("summary-join|v1:format=study");
  const firstViewer = reader(streamSummary(summaryRequest(), { kind: "job", job, joined: false }, { fileName: "f", timer: timer() }));
  await waitFor(() => (fake?.calls[0]?.sent ?? 0) >= 3);
  const joined = reader(streamSummary(summaryRequest(), { kind: "job", job, joined: true }, { fileName: "f", timer: timer() }));
  last.resolve();
  const events = await joined.rest();
  const texts = events.filter((e) => e.type === "text").map((e) => e.text as string);
  assert.ok(texts[0].length >= 120, "what was written before joining comes first, in one piece");
  assert.equal(texts.join(""), answer);
  assert.equal(events.at(-1)!.type, "done");
  await firstViewer.rest();
});

test("summary: a failure after text was shown sends an error: no other model, no restart from the PDF's text, nothing to save", async () => {
  fake = installFakeProvider("gemini", () => ({ chunks: chunked(JSON.stringify(SUMMARY), 60), failAfterChunks: 5 }));
  const pdf: AiFile = { mimeType: "application/pdf", data: "JVBERi0xLjQK" };
  const job = summaryJob("summary-2|v1:format=study", pdf);
  let counted = 0;
  const events = await reader(streamSummary(summaryRequest(), { kind: "job", job, joined: false }, { fileName: "f", timer: timer(), onDone: () => counted++ })).rest();
  assert.equal(counted, 0, "a failed summary isn't counted");

  assert.equal(events.filter((e) => e.type === "text").length, 5, "the text written before the failure was sent");
  assert.deepEqual(events.at(-1), { type: "error", message: "Something went wrong with the AI. Please try again.", code: "failed" });
  assert.equal(fake.calls.length, 1, "no other model, and no second try from the extracted text");
  assert.equal(fake.calls[0].files, true);
  await assert.rejects(job.done, "the job fails, so summaryFor never writes it to the cache");
});

test("summary: a PDF the model can't open (before writing anything) still falls back to the document's text", async () => {
  fake = installFakeProvider("gemini", (_model, n) =>
    n === 0 ? { chunks: [], failBefore: new Error("The document could not be processed.") } : { chunks: chunked(JSON.stringify(SUMMARY), 60) },
  );
  const pdf: AiFile = { mimeType: "application/pdf", data: "JVBERi0xLjQK" };
  const job = summaryJob("summary-3|v1:format=study", pdf);
  const events = await reader(streamSummary(summaryRequest(), { kind: "job", job, joined: false }, { fileName: "f", timer: timer() })).rest();
  assert.equal(events.at(-1)!.type, "done");
  assert.deepEqual(fake.calls.map((c) => c.files), [true, false]);
});

test("summary: an overloaded model is replaced before anything is written", async () => {
  fake = installFakeProvider("gemini", (_model, n) => (n === 0 ? { chunks: [], failBefore: overloaded() } : { chunks: chunked(JSON.stringify(SUMMARY), 60) }));
  const job = summaryJob("summary-4|v1:format=study");
  const events = await reader(streamSummary(summaryRequest(), { kind: "job", job, joined: false }, { fileName: "f", timer: timer() })).rest();
  assert.equal(events.at(-1)!.type, "done");
  assert.equal(fake.calls.length, 2);
  assert.notEqual(fake.calls[0].model, fake.calls[1].model);
});

test("summary: Cancel stops following, and the model's request is aborted once nobody is watching", async () => {
  fake = installFakeProvider("gemini", () => ({ chunks: chunked(JSON.stringify(SUMMARY), 20), gapMs: 20 }));
  const job = summaryJob("summary-5|v1:format=study");
  let counted = 0;
  const events = reader(streamSummary(summaryRequest(), { kind: "job", job, joined: false }, { fileName: "f", timer: timer(), onDone: () => counted++ }));
  let event = await events.next();
  while (event && event.type !== "text") event = await events.next();
  await events.cancel();
  // A reload may rejoin within 3 s (summary-jobs.ts); after that the job and its AI request stop.
  await waitFor(() => fake?.calls[0].signal?.aborted === true, 5_000);
  await assert.rejects(job.done);
  assert.equal(counted, 0, "a cancelled summary isn't counted");
});

test("summary: a saved summary is returned without a job, a use or the AI", async () => {
  fake = installFakeProvider("gemini", () => ({ chunks: ["{}"] }));
  const saved = studySummarySchema.parse(SUMMARY);
  let claims = 0;
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: { result: saved }, error: null }) };
  const ctx = {
    supabase: {
      rpc: async () => {
        claims++;
        return { data: "claim-1", error: null };
      },
      from: () => query,
    },
    userId: "user-1",
    material: { id: "summary-6" },
    body: {},
    tool: { provider: "gemini", materialTitle: "Lecture 4", materialText: DOCUMENT },
  } as unknown as AiRequestContext<unknown>;
  const source = await summaryFor(ctx, { fresh: false, style: DEFAULT_SUMMARY_STYLE, timer: timer() });
  assert.equal(source.kind, "cached");
  assert.deepEqual(source.kind === "cached" ? source.summary : null, saved);
  assert.equal(claims, 0);
  assert.equal(fake.calls.length, 0);
});

test("no log line carries the document's text or the AI's answers", () => {
  const private_ = [
    ...DOCUMENT.split("\n").map((line) => line.slice(0, 40)),
    ...[0, 1, 4, 10].map((i) => question(i).question.slice(0, 40)),
    SUMMARY.overview.topic.slice(0, 40),
    SUMMARY.sections[0].explanation.slice(0, 40),
  ];
  assert.ok(logs.length > 0, "the logs were captured");
  for (const line of logs) for (const text of private_) assert.ok(!line.includes(text), `a log line contains "${text}": ${line.slice(0, 120)}`);
});

// The AI routes, with a temporary account and a private material. Without a flag,
// only what makes no AI call: sign-in and access checks, usage, lookups, and
// requests that must be refused.
//   E2E_TEST_AI=1  also generates (about five calls to the AI provider): one
//                  call per Generate, saved results reused, Cancel gives the use
//                  back and saves nothing, duplicates refused, the Tutor streams and saves its chat.
import { randomUUID } from "node:crypto";
import { BASE_URL as BASE, loadEnv, reporter } from "../support/env.mjs";
import { sessionCookie, testData } from "../support/fixtures.mjs";

loadEnv();
const { check, skip, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const SPEND = process.env.E2E_TEST_AI === "1";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const DOC =
  "TCP provides reliable, ordered delivery with sequence numbers, acknowledgements and retransmission. Congestion control uses slow start and congestion avoidance. UDP is connectionless and suits real-time media. DNS resolves names through root, TLD and authoritative servers with caching. ".repeat(12);

try {
  const user = await makeUser("AI test");
  const other = await makeUser("Other user");
  const path = `${user.id}/ai-${randomUUID().slice(0, 8)}/1-notes.txt`;
  await admin.storage.from("documents").upload(path, new Blob([DOC], { type: "text/plain" }), { contentType: "text/plain" });
  const m = await user.db
    .from("materials")
    .insert({
      title: "AI test", sector: "Computer Science", material_type: "Lecture", description: "x", visibility: "private", extracted_text: DOC,
      file_path: path, file_name: "notes.txt", file_size: DOC.length, uploader_id: user.id, consent_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (m.error) throw m.error;
  const materialId = m.data.id;

  const cookie = await sessionCookie(user);
  const post = (tool, body, { as = cookie, signal } = {}) =>
    fetch(`${BASE}/api/ai/${tool}`, { method: "POST", headers: { "content-type": "application/json", cookie: as }, body: JSON.stringify(body), signal });
  const calls = async () => (await admin.from("ai_calls").select("id", { count: "exact", head: true }).eq("user_id", user.id)).count ?? 0;

  // ---- Access ----
  let r = await post("concepts", { materialId, action: "lookup" }, { as: "" });
  check("logged out: 401", r.status === 401, r.status);
  r = await post("concepts", { materialId, action: "lookup" }, { as: await sessionCookie(other) });
  check("another user, on someone else's private material: 404", r.status === 404, r.status);
  const usage = await (await fetch(`${BASE}/api/ai/usage`, { headers: { cookie } })).json();
  check("usage: signed in, nothing used yet", usage.signedIn === true && usage.used === 0, JSON.stringify(usage));

  // ---- Lookups never call the AI ----
  for (const [tool, key] of [["mindmap", "mindmap"], ["concepts", "concepts"], ["quiz", "questions"], ["summary", "summary"]]) {
    r = await post(tool, { materialId, action: "lookup" });
    const d = await r.json();
    check(`${tool} lookup with nothing saved returns nothing`, r.ok && d[key] === null, r.status);
  }
  r = await post("concepts", { materialId });
  check("a request without an action is refused (400)", r.status === 400, r.status);
  check("no AI calls so far", (await calls()) === 0, `calls ${await calls()}`);

  if (!SPEND) {
    skip("generating, saved results, Cancel and the Tutor", "set E2E_TEST_AI=1 to test them (about five AI calls)");
  } else {
    // ---- Generate: one call, then the saved result ----
    r = await post("concepts", { materialId, action: "generate" });
    let d = await r.json();
    check("Generate concepts: a new result", r.ok && Array.isArray(d.concepts) && d.cached === false, `${r.status} ${d.error ?? ""}`);
    check("…exactly one AI call", (await calls()) === 1, `calls ${await calls()}`);
    r = await post("concepts", { materialId, action: "lookup" });
    d = await r.json();
    check("lookup now returns the saved result", r.ok && d.cached === true && d.concepts?.length > 0);
    r = await post("concepts", { materialId, action: "generate" });
    d = await r.json();
    check("Generate again returns the saved result, with no AI call", r.ok && d.cached === true && (await calls()) === 1, `calls ${await calls()}`);

    // ---- Cancel a one-shot tool (quiz), and a duplicate while it runs ----
    let before = await calls();
    const quiz = { materialId, action: "regenerate", count: 5, types: "mcq" };
    const ctl = new AbortController();
    const first = post("quiz", quiz, { signal: ctl.signal }).catch((e) => e);
    await sleep(700);
    const dup = await post("quiz", quiz);
    check("a duplicate quiz while one runs is refused (409)", dup.status === 409, dup.status);
    const during = await calls();
    ctl.abort();
    await first;
    await sleep(2500);
    check("the running quiz had claimed one use", during === before + 1, `during ${during - before}`);
    check("Cancel gave the use back", (await calls()) === before, `calls ${before} → ${await calls()}`);
    r = await post("quiz", quiz);
    // A new quiz is streamed: a "question" event for each question as it is written, then "done" with the quiz.
    const quizEvents = (await r.text()).split("\n").filter(Boolean).map((line) => JSON.parse(line));
    d = quizEvents.at(-1) ?? {};
    check(
      "a new quiz after Cancel works, streamed question by question",
      r.ok && d.type === "done" && d.questions?.length === 5 && quizEvents.some((e) => e.type === "question"),
      `${r.status} ${d.error ?? d.message ?? ""}`,
    );

    // ---- Cancel a streamed summary ----
    before = await calls();
    const sctl = new AbortController();
    const sres = await post("summary", { materialId, action: "generate", style: { format: "exam", length: "short", easy: false } }, { signal: sctl.signal });
    const reader = sres.body.getReader();
    await Promise.race([reader.read(), sleep(1500)]);
    sctl.abort();
    await reader.cancel().catch(() => {});
    await sleep(6000); // the server's grace period, then the provider stopping
    check("summary Cancel gave the use back", (await calls()) === before, `calls ${before} → ${await calls()}`);
    const saved = await admin.from("ai_outputs").select("material_id").eq("material_id", materialId).eq("tool", "summary");
    check("the cancelled summary was not saved", (saved.data ?? []).length === 0);

    // ---- The Tutor streams a reply ----
    const tres = await post("tutor", { materialId, message: "In one sentence, what does TCP slow start do?" });
    const events = (await tres.text()).split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const reply = events.filter((e) => e.type === "token").map((e) => e.text).join("");
    check("the Tutor streams a reply", tres.ok && reply.length > 20 && events.some((e) => e.type === "done"), reply.slice(0, 60));
    // The question and its answer are in the chat history (the rows go with the account and the material).
    const history = await admin.from("tutor_messages").select("role, content").eq("user_id", user.id).eq("material_id", materialId).order("id");
    check("the Tutor saved the question and the answer", history.data?.map((m) => m.role).join() === "user,assistant", JSON.stringify(history.data?.map((m) => m.role)));
  }
} catch (err) {
  error(err);
} finally {
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}

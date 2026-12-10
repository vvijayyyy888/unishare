// The whole retrieval path on the real database rules: processing a material (lib/ai/material-index.ts) into
// an in-memory Postgres with every migration (tests/db/harness.mjs), then searching it as one user and as
// another. The embedding model is a fake that counts words, so nothing here calls a real AI.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { citationsFor } from "@/lib/ai/excerpts";
import { AiError } from "@/lib/ai/errors";
import { indexMaterial, pagesMatchText, type IndexDeps, type IndexStore } from "@/lib/ai/material-index";
import { readPdfPages } from "@/lib/ai/pdf-pages";
import { retrieveExcerpts } from "@/lib/ai/retrieval";
import { createDatabase } from "../../db/harness.mjs";

delete process.env.SUPABASE_SERVICE_ROLE_KEY;
console.warn = () => {};
console.error = () => {};

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// Twenty pages, each about one thing, so a question has one right page.
const TOPICS = [
  "photosynthesis chlorophyll sunlight glucose", "mitosis chromosome spindle anaphase", "gravity orbit mass acceleration",
  "inflation prices currency purchasing", "treaty sovereignty westphalia diplomacy", "handshake packet latency socket",
  "enzyme substrate catalyst kinetics", "glacier erosion moraine sediment", "sonnet meter stanza rhyme",
  "tort negligence damages liability", "vaccine antibody immunity antigen", "derivative integral limit tangent",
  "volcano magma eruption basalt", "supply demand equilibrium surplus", "neuron synapse axon dendrite",
  "recursion stack heap pointer", "monsoon humidity rainfall pressure", "isotope neutron decay uranium",
  "cubism canvas perspective collage", "quorum parliament amendment veto",
].map((t) => t.split(" "));

const sentences = (page: number, [a, b, c, d]: string[]) => [
  `This part of the course is about ${a} and how it relates to ${b}.`,
  `The ${a} cannot be explained without first describing the ${c}.`,
  `A student should be able to connect ${b} with ${d} in an exam.`,
  `Lecturers often ask why ${c} changes when ${a} changes.`,
  `The textbook gives a worked example of ${d} next to ${b}.`,
  `Remember that ${a}, ${b} and ${c} are examined together.`,
  `A common mistake is to confuse ${d} with ${a}.`,
  `Summing up: ${b} and ${d} follow from ${a} (idea ${page}).`,
];

async function bookPdf(topics = TOPICS) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [i, words] of topics.entries()) {
    const page = doc.addPage([612, 792]);
    sentences(i + 1, words).forEach((line, n) => page.drawText(line, { x: 40, y: 740 - n * 16, size: 9, font }));
  }
  return doc.save();
}

/** Each word counted in one of 768 places: texts sharing words are close. */
function wordVector(text: string) {
  const v = new Array<number>(768).fill(0);
  for (const word of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) {
    let h = 0;
    for (const ch of word) h = (h * 31 + ch.charCodeAt(0)) % 768;
    v[h] += 1;
  }
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

let database: Awaited<ReturnType<typeof createDatabase>>;
const stored = new Map<string, Uint8Array>();
let book: Uint8Array;
let bookText: string;

before(async () => {
  database = await createDatabase();
  await database.migrate();
  for (const [id, email] of [[A, "a@example.com"], [B, "b@example.com"]]) {
    await database.db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, "{}"]);
  }
  book = await bookPdf();
  bookText = (await readPdfPages(book.slice())).join("\n\n"); // what the browser saves at upload
});

const run = <T>(query: string, params: unknown[] = []) =>
  database.as("service", async () => (await database.db.query<T>(query, params)).rows) as Promise<T[]>;

let uploads = 0;
/** A material of user A's with one file, as UploadManager saves it. */
async function upload(fileName: string, text: string, bytes = book, visibility = "private") {
  const path = `${A}/${++uploads}/${fileName}`;
  stored.set(path, bytes);
  const [{ id }] = (await database.db.query<{ id: string }>(
    `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at)
     values ('Course book', 'Law', 'Lecture', 'x', $1, $2, $3, $4, 1, $5, now()) returning id`,
    [visibility, text, path, fileName, A],
  )).rows;
  await database.db.query(
    "insert into public.material_files (material_id, file_name, file_type, file_path, size_bytes, extracted_text) values ($1, $2, $3, $4, 1, $5)",
    [id, fileName, fileName.split(".").pop(), path, text],
  );
  return id;
}

/** The store of lib/ai/material-index.ts over this database (the app's uses Supabase's API instead). */
const store: IndexStore = {
  async material(id) {
    const [m] = await run<{ title: string; extracted_text: string; file_name: string; file_path: string }>("select * from public.materials where id = $1", [id]);
    return m ? { title: m.title, text: m.extracted_text, fileName: m.file_name, filePath: m.file_path } : null;
  },
  async files(id) {
    const rows = await run<{ id: string; file_name: string; file_path: string; extracted_text: string }>(
      "select * from public.material_files where material_id = $1 order by sort_order",
      [id],
    );
    return rows.map((f) => ({ id: f.id, fileName: f.file_name, filePath: f.file_path, text: f.extracted_text }));
  },
  async status(id) {
    const [row] = await run<{ status: "pending" | "ready" | "failed"; source_hash: string | null }>("select * from public.material_index where material_id = $1", [id]);
    return row ? { status: row.status, sourceHash: row.source_hash } : null;
  },
  async claim(id, hash, retryFailed) {
    return (await run<{ ok: boolean }>("select public.claim_material_index($1, $2, $3) as ok", [id, hash, retryFailed]))[0].ok;
  },
  chunks: (id) => run("select file_id, chunk_index, page, page_end, content from public.material_chunks where material_id = $1 order by chunk_index", [id]),
  async deleteChunks(id, fromIndex = 0) {
    await run("delete from public.material_chunks where material_id = $1 and chunk_index >= $2", [id, fromIndex]);
  },
  async insertChunks(rows) {
    for (const r of rows) {
      await run(
        `insert into public.material_chunks (material_id, file_id, chunk_index, page, page_end, content, embedding) values ($1, $2, $3, $4, $5, $6, $7::extensions.vector)
         on conflict (material_id, chunk_index) do update set file_id = excluded.file_id, page = excluded.page, page_end = excluded.page_end, content = excluded.content, embedding = excluded.embedding`,
        [r.material_id, r.file_id, r.chunk_index, r.page, r.page_end, r.content, r.embedding],
      );
    }
  },
  async setStatus(id, hash, patch) {
    const rows = await run(
      "update public.material_index set status = $3, chunks = coalesce($4, chunks), error = $5, updated_at = now() where material_id = $1 and source_hash = $2 returning material_id",
      [id, hash, patch.status, patch.chunks ?? null, patch.error ?? null],
    );
    return rows.length > 0;
  },
  async claimEmbeddings(count) {
    return (await run<{ ok: boolean }>("select public.claim_embeddings($1) as ok", [count]))[0].ok;
  },
  download: async (path) => stored.get(path)!.slice(),
  async remove(id) {
    await run("delete from public.material_chunks where material_id = $1", [id]);
    await run("delete from public.material_index where material_id = $1", [id]);
  },
};

/** The processing's surroundings: `fail` errors are thrown by the model first, then it answers. */
function processing(fail: unknown[] = []) {
  const record = { embedded: [] as string[], slept: [] as number[] };
  const deps: IndexDeps = {
    store,
    embed: async (texts) => {
      if (fail.length) throw fail.shift();
      record.embedded.push(...texts);
      return texts.map(wordVector);
    },
    readPdf: readPdfPages,
    sleep: async (ms) => void record.slept.push(ms),
  };
  return { record, deps };
}

const indexRow = async (id: string) => (await run<{ status: string; error: string | null; chunks: number }>("select status, error, chunks from public.material_index where material_id = $1", [id]))[0];
const chunkRows = (id: string) => store.chunks(id);
/** As if the last run had been a while ago (a pending one is only taken over after 10 minutes). */
const later = (id: string) => run("update public.material_index set updated_at = now() - interval '11 minutes' where material_id = $1", [id]);

/** Search as the app does, with the student's rights. */
function searchAs(userId: string, materialId: string, question: string) {
  const asUser = async (query: string, params: unknown[]) => database.as(userId, () => database.q(query, params));
  const client = {
    rpc: async (_name: string, a: { p_material_id: string; p_query_embedding: string; p_query_text: string; p_match_count: number }) => {
      const { rows, error } = await asUser("select * from public.match_material_chunks($1, $2::extensions.vector, $3, $4)", [a.p_material_id, a.p_query_embedding, a.p_query_text, a.p_match_count]);
      return { data: rows, error };
    },
    from: () => ({ select: () => ({ eq: async () => ({ data: (await asUser("select id, file_name from public.material_files where material_id = $1", [materialId])).rows, error: null }) }) }),
  };
  return retrieveExcerpts(client as never, materialId, [{ role: "user", content: question }], undefined, {
    claim: () => store.claimEmbeddings(1),
    embed: async (texts) => texts.map(wordVector),
  });
}

test("a 20-page PDF: chunks keep real page numbers, and processing it again does nothing", async (t) => {
  const id = await upload("book.pdf", bookText);
  const first = processing();
  assert.equal(await indexMaterial(id, {}, first.deps), "ready");
  const chunks = await chunkRows(id);
  t.diagnostic(`20 pages, ${bookText.length} characters → ${chunks.length} chunks: ${chunks.map((c) => `p${c.page}–${c.page_end}`).join(", ")}`);
  assert.ok(chunks.length >= 4);
  assert.deepEqual([chunks[0].page, chunks.at(-1)!.page_end], [1, 20]);
  for (const c of chunks) {
    const ideas = [...c.content.matchAll(/\(idea (\d+)\)/g)].map((m) => Number(m[1]));
    for (const idea of ideas) assert.ok(idea >= c.page! && idea <= c.page_end!, `idea ${idea} is on pages ${c.page}–${c.page_end}`);
  }
  assert.deepEqual(await indexRow(id), { status: "ready", error: null, chunks: chunks.length });
  assert.equal(first.record.embedded.length, chunks.length);
  assert.match(first.record.embedded[0], /^title: Course book \| text: This part of the course/);

  const again = processing();
  assert.equal(await indexMaterial(id, {}, again.deps), "ready");
  assert.equal(again.record.embedded.length, 0);
});

test("searching finds the right part and its page; another user can't search a private material", async (t) => {
  const id = await upload("search.pdf", bookText);
  assert.equal(await indexMaterial(id, {}, processing().deps), "ready");
  for (const [question, page] of [["How does a glacier cause erosion and leave a moraine?", 8], ["Explain tort negligence and damages.", 10], ["What is a quorum in parliament?", 20]] as const) {
    const found = await searchAs(A, id, question);
    assert.ok(found[0].page! <= page && page <= found[0].pageEnd!, `${question} → pages ${found[0].page}–${found[0].pageEnd}`);
    assert.ok(found[0].content.includes(`(idea ${page})`) || found[0].content.includes(TOPICS[page - 1][0]));
    assert.deepEqual(citationsFor(`See p. ${page}.`, found).map((c) => c.page), [page]);
    t.diagnostic(`"${question}" → best excerpt: pages ${found[0].page}–${found[0].pageEnd}, ${found.length} excerpts`);
  }
  assert.deepEqual(await searchAs(B, id, "What is a quorum in parliament?"), [], "private to its owner");
});

test("a changed text deletes the old chunks; until it is processed again the search finds nothing", async () => {
  const id = await upload("changing.pdf", bookText, book, "public");
  await indexMaterial(id, {}, processing().deps);
  assert.ok((await searchAs(B, id, "volcano magma")).length > 0, "public: anyone can search it");
  const text = Array.from({ length: 80 }, (_, i) => `Entirely new sentence number ${i} about zoology and how animals are classified.`).join(" ");
  await database.db.query("update public.material_files set extracted_text = $2 where material_id = $1", [id, text]);
  await database.db.query("update public.materials set extracted_text = $2 where id = $1", [id, text]);
  assert.deepEqual([(await chunkRows(id)).length, (await indexRow(id)).status], [0, "pending"]);
  assert.deepEqual(await searchAs(B, id, "volcano magma"), []);
  assert.equal(await indexMaterial(id, {}, processing().deps), "ready");
  const chunks = await chunkRows(id);
  assert.ok(chunks.every((c) => c.content.includes("zoology") && c.page === null), "the saved text no longer matches the PDF: no page numbers");
});

test("page numbers: from text recognition's marks for a scan, none for a Word file", async () => {
  const blank = await PDFDocument.create();
  blank.addPage();
  const scannedText = TOPICS.slice(0, 12).map((words, i) => `## Page ${i + 1}\n\n${sentences(i + 1, words).join("\n")}`).join("\n\n");
  const scan = await upload("scan.pdf", scannedText, await blank.save());
  assert.equal(await indexMaterial(scan, {}, processing().deps), "ready");
  assert.deepEqual([(await chunkRows(scan))[0].page, (await chunkRows(scan)).at(-1)!.page_end], [1, 12]);

  const word = await upload("essay.docx", scannedText, new Uint8Array([1]));
  assert.equal(await indexMaterial(word, {}, processing().deps), "ready");
  assert.ok((await chunkRows(word)).every((c) => c.page === null && c.page_end === null));
  assert.equal(pagesMatchText(["something else entirely, written on another page"], bookText), false);
});

test("a short material is not processed", async () => {
  const id = await upload("short.docx", "Just a few lines.", new Uint8Array([1]));
  const { record, deps } = processing();
  assert.equal(await indexMaterial(id, {}, deps), "short");
  assert.deepEqual([record.embedded.length, await indexRow(id)], [0, undefined]);
});

test("the daily cap stops processing part way; later it carries on with only what is missing", async () => {
  const long = Array.from({ length: 900 }, (_, i) => `Sentence ${i} adds a different detail about the history of the subject.`).join(" ");
  const id = await upload("big.docx", long, new Uint8Array([1]));
  const used = (await run<{ texts: number }>("select texts from public.embedding_usage"))[0].texts;
  await run("update public.app_settings set value = $1 where key = 'embedding_daily_limit'", [used + 20]);
  const first = processing();
  assert.equal(await indexMaterial(id, {}, first.deps), "limit");
  assert.deepEqual([first.record.embedded.length, (await indexRow(id)).status, (await indexRow(id)).error], [20, "pending", "daily_limit"]);
  assert.deepEqual(await searchAs(A, id, "history"), [], "not searched until it is complete");

  await run("update public.app_settings set value = 10000 where key = 'embedding_daily_limit'");
  assert.equal(await indexMaterial(id, {}, processing().deps), "busy", "only taken up again after a while");
  await later(id);
  const second = processing();
  assert.equal(await indexMaterial(id, {}, second.deps), "ready");
  assert.equal(second.record.embedded.length, (await chunkRows(id)).length - 20);
});

test("failures are retried twice; a rate limit is left to resume, other failures are marked failed", async () => {
  const flaky = await upload("flaky.pdf", bookText);
  const twice = processing([new AiError("busy"), new AiError("failed")]);
  assert.equal(await indexMaterial(flaky, {}, twice.deps), "ready");
  assert.deepEqual(twice.record.slept, [2_000, 15_000]);

  const limited = await upload("limited.pdf", bookText);
  const busy = processing([new AiError("busy"), new AiError("busy"), new AiError("busy")]);
  assert.equal(await indexMaterial(limited, {}, busy.deps), "busy");
  assert.deepEqual([(await indexRow(limited)).status, (await indexRow(limited)).error], ["pending", "busy"]);

  const broken = await upload("broken.pdf", bookText);
  assert.equal(await indexMaterial(broken, {}, processing([new AiError("bad_output")]).deps), "failed");
  assert.deepEqual([(await indexRow(broken)).status, (await indexRow(broken)).error], ["failed", "bad_output"]);
  const untouched = processing();
  assert.equal(await indexMaterial(broken, {}, untouched.deps), "failed");
  assert.equal(untouched.record.embedded.length, 0);
  assert.equal(await indexMaterial(broken, { retryFailed: true }, processing().deps), "ready");
});

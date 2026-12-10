// add_tutor_retrieval.sql: the chunks the AI Tutor searches. A chunk is readable exactly when its material
// is; only the server writes; chunks go away with their material, file or old text; one processing run at a
// time; a daily cap on embeddings. The vectors here are hand-made: no embedding model is involved.
export const title = "Tutor retrieval: chunks, access and search (add_tutor_retrieval.sql)";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADMIN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

/** A 768-number vector pointing mostly along `axis`, with a little of `other`. */
const vec = (axis, other = null, mix = 0) => {
  const v = new Array(768).fill(0);
  v[axis] = 1;
  if (other !== null) v[other] = mix;
  return `[${v.join(",")}]`;
};

export async function run({ db, as, q, migrate, apply, check }) {
  await migrate();
  const rerun = async (file) => {
    try {
      await apply(file);
      return null;
    } catch (err) {
      return err.message;
    }
  };
  let problem = await rerun("migrations/add_tutor_retrieval.sql");
  check("the migration is safe to run a second time", problem === null, problem);

  for (const [id, email] of [[A, "a@example.com"], [B, "b@example.com"], [ADMIN, "admin@example.com"]]) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, JSON.stringify({ full_name: email })]);
  }
  await db.query("update public.profiles set is_admin = true where id = $1", [ADMIN]);

  const material = async (visibility, moderation = "active") => {
    const { rows } = await db.query(
      `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at)
       values ('M', 'Law', 'Lecture', 'x', $1, 'text', $2, 'f.pdf', 1, $3, now()) returning id`,
      [visibility, `${A}/m/${Math.random()}.pdf`, A],
    );
    if (moderation !== "active") await db.query("update public.materials set moderation_status = $2 where id = $1", [rows[0].id, moderation]);
    return rows[0].id;
  };
  const pub = await material("public");
  const priv = await material("private");
  const hidden = await material("public", "hidden");
  const removed = await material("public", "removed");

  const file = (await db.query("insert into public.material_files (material_id, file_name, file_type, file_path, size_bytes) values ($1, 'a.pdf', 'pdf', $2, 1) returning id", [pub, `${A}/m/a.pdf`])).rows[0].id;

  const TEXTS = ["Offer and acceptance form a contract.", "Consideration is something of value given in return.", "Promissory estoppel stops a party going back on a promise."];
  const fill = (materialId, fileId = null) =>
    as("service", async () => {
      for (let i = 0; i < TEXTS.length; i++) {
        const { error } = await q(
          "insert into public.material_chunks (material_id, file_id, chunk_index, page, page_end, content, embedding) values ($1, $2, $3, $4, $4, $5, $6::extensions.vector)",
          [materialId, fileId, i, i + 1, TEXTS[i], vec(i)],
        );
        if (error) throw new Error(error.message);
      }
      await q("insert into public.material_index (material_id, status, source_hash, chunks) values ($1, 'ready', 'h1', 3)", [materialId]);
    });
  await fill(pub, file);
  for (const id of [priv, hidden, removed]) await fill(id);

  const match = (who, materialId, vector = vec(0), text = "", count = 8) =>
    as(who, () => q("select * from public.match_material_chunks($1, $2::extensions.vector, $3, $4)", [materialId, vector, text, count]));
  const rows = async (...args) => (await match(...args)).rows.length;

  // ---- Who can read ----
  check("the owner searches their public material", (await rows(A, pub)) === 3);
  check("the owner searches their private material", (await rows(A, priv)) === 3);
  check("another user searches a public material", (await rows(B, pub)) === 3);
  check("another user gets nothing from a private material", (await rows(B, priv)) === 0);
  check("another user gets nothing from a hidden material", (await rows(B, hidden)) === 0);
  check("another user gets nothing from a removed material", (await rows(B, removed)) === 0);
  check("logged out: public only", (await rows("anon", pub)) === 3 && (await rows("anon", priv)) === 0 && (await rows("anon", hidden)) === 0);
  check("an admin can read what the materials rules let them read", (await rows(ADMIN, priv)) === 3);
  const direct = await as(B, () => q("select count(*)::int as n from public.material_chunks where material_id in ($1, $2, $3)", [priv, hidden, removed]));
  check("selecting the table directly shows another user none of them", direct.rows[0]?.n === 0, direct.error?.message ?? direct.rows[0]?.n);
  const status = await as(B, () => q("select status from public.material_index where material_id = $1", [priv]));
  check("…nor their processing status", status.rows.length === 0);
  const readable = await as(A, () => q("select status from public.material_index where material_id = $1", [priv]));
  check("the owner sees the status", readable.rows[0]?.status === "ready", readable.error?.message);

  // ---- Who can write ----
  const denied = async (name, sql, params, who = A) => {
    const r = await as(who, () => q(sql, params));
    check(name, r.error?.code === "42501", r.error?.code ?? "allowed");
  };
  await denied("a user can't add a chunk", "insert into public.material_chunks (material_id, chunk_index, content, embedding) values ($1, 9, 'x', $2::extensions.vector)", [pub, vec(0)]);
  await denied("…or change one", "update public.material_chunks set content = 'x' where material_id = $1", [pub]);
  await denied("…or delete one", "delete from public.material_chunks where material_id = $1", [pub]);
  await denied("a user can't set a status", "update public.material_index set status = 'pending' where material_id = $1", [pub]);
  await denied("a user can't claim a processing run", "select public.claim_material_index($1, 'z')", [pub]);
  await denied("a user can't use up the embedding cap", "select public.claim_embeddings(5)", []);
  await denied("logged out can't either", "select public.claim_embeddings(5)", [], "anon");
  await denied("a user can't read the day's embedding count", "select * from public.embedding_usage", []);

  // ---- Ranking ----
  let r = await match(B, pub, vec(1), "");
  check("closest in meaning comes first", r.rows[0]?.content === TEXTS[1], r.error?.message ?? r.rows[0]?.content);
  check("each chunk comes with its page and file", r.rows[0]?.page === 2 && r.rows[0]?.file_id === file);
  r = await match(B, pub, vec(1, 2, 0.5), "what does estoppel stop?");
  check("matching words lift a chunk above one that is only close in meaning", r.rows[0]?.content === TEXTS[2], r.rows.map((x) => x.chunk_index).join());
  r = await match(B, pub, vec(0), `'; drop table public.materials; -- & | ! :*`);
  check("punctuation in a question is only words", !r.error && r.rows.length === 3, r.error?.message);
  check("the number of chunks asked for is respected", (await rows(B, pub, vec(0), "", 2)) === 2);
  await db.query("update public.material_index set status = 'pending' where material_id = $1", [pub]);
  check("a material that isn't ready returns nothing", (await rows(A, pub)) === 0);
  await db.query("update public.material_index set status = 'ready' where material_id = $1", [pub]);

  // ---- Chunks go away with what they came from ----
  const count = async (materialId) => (await db.query("select count(*)::int as n from public.material_chunks where material_id = $1", [materialId])).rows[0].n;
  const indexRow = async (materialId) => (await db.query("select status, source_hash, chunks from public.material_index where material_id = $1", [materialId])).rows[0];

  const changed = await as(A, () => q("update public.materials set extracted_text = 'new text' where id = $1", [priv]));
  check("the owner changes the text", !changed.error, changed.error?.message);
  check("…and the old chunks are deleted", (await count(priv)) === 0);
  let row = await indexRow(priv);
  check("…and the status says it needs processing again", row.status === "pending" && row.source_hash === null && row.chunks === 0, JSON.stringify(row));
  await as(A, () => q("update public.materials set title = 'Renamed' where id = $1", [hidden]));
  check("renaming a material keeps its chunks", (await count(hidden)) === 3);

  await db.query("delete from public.material_files where id = $1", [file]);
  check("deleting a file deletes its chunks", (await count(pub)) === 0);

  await db.query("delete from public.materials where id = $1", [hidden]);
  check("deleting a material deletes its chunks and status", (await count(hidden)) === 0 && (await indexRow(hidden)) === undefined);

  // ---- One processing run at a time ----
  const fresh = await material("public");
  const claim = (hash, retry = false) =>
    as("service", async () => (await q("select public.claim_material_index($1, $2, $3) as ok", [fresh, hash, retry])).rows[0]?.ok);
  const set = (status, minutesAgo = 0) =>
    db.query("update public.material_index set status = $2, updated_at = now() - ($3 || ' minutes')::interval where material_id = $1", [fresh, status, String(minutesAgo)]);
  check("a new material is claimed", (await claim("h1")) === true);
  check("…and not claimed again while that run is working", (await claim("h1")) === false);
  await set("pending", 11);
  check("a run that stopped (10 minutes without news) is taken over", (await claim("h1")) === true);
  await set("ready");
  check("a ready material isn't processed again", (await claim("h1")) === false);
  check("…unless its text changed", (await claim("h2")) === true);
  await set("failed");
  check("a failed one is left alone", (await claim("h2")) === false);
  check("…until a retry is asked for", (await claim("h2", true)) === true);

  // ---- The daily cap ----
  await db.query("update public.app_settings set value = 5 where key = 'embedding_daily_limit'");
  const embed = (n) => as("service", async () => (await q("select public.claim_embeddings($1) as ok", [n])).rows[0]?.ok);
  check("embeddings within the cap are allowed", (await embed(3)) === true);
  check("a request that would pass the cap is refused whole", (await embed(3)) === false);
  check("what still fits is allowed", (await embed(2)) === true);
  check("then nothing more today", (await embed(1)) === false && (await embed(0)) === false);

  // ---- Citations in the saved chat ----
  const cite = (value) =>
    as(B, () => q("insert into public.tutor_messages (material_id, role, content, citations) values ($1, 'assistant', 'See p. 2', $2::jsonb)", [pub, value]));
  r = await cite(JSON.stringify([{ page: 2 }]));
  check("a user saves their answer with its cited pages", !r.error, r.error?.message);
  r = await cite(JSON.stringify({ page: 2 }));
  check("citations must be a list", r.error?.code === "23514", r.error?.code);

  // ---- Rollback ----
  problem = await rerun("maintenance/rollback_tutor_retrieval.sql");
  check("the rollback script runs", problem === null, problem);
  const left = await db.query("select to_regclass('public.material_chunks') as chunks, to_regclass('public.tutor_messages') as chat, count(*)::int as materials from public.materials group by 1, 2");
  check("…removing the chunks table and keeping materials and chats", left.rows[0]?.chunks === null && left.rows[0]?.chat !== null && left.rows[0]?.materials > 0);
  problem = await rerun("migrations/add_tutor_retrieval.sql");
  check("…and the migration can be applied again", problem === null, problem);
}

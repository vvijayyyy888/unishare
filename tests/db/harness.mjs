// An in-memory Postgres (PGlite, with pg_trgm and pgvector) set up like a Supabase project —
// roles, auth.users and auth.uid(), the storage schema — then UniShare's
// schema.sql and migrations, in the order they are run on a real project.
// No network and no secrets: this is what `npm test` and CI use.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { vector } from "@electric-sql/pglite/vector";
import { ROOT } from "../support/env.mjs";

/** schema.sql, then every migration, in order. A new migration must be added here (npm test checks). */
export const MIGRATIONS = [
  "schema.sql",
  "migrations/add_material_type.sql",
  "migrations/add_book_type.sql",
  "migrations/add_office_uploads.sql",
  "migrations/add_material_files.sql",
  "migrations/add_ai.sql",
  "migrations/fix_ai_limits.sql",
  "migrations/allow_ocr_calls.sql",
  "migrations/add_upload_limits.sql",
  "migrations/add_visibility.sql",
  "migrations/add_mind_maps.sql",
  "migrations/add_conversion_quota.sql",
  "migrations/add_file_previews.sql",
  "migrations/add_moderation.sql",
  "migrations/add_material_university.sql",
  "migrations/add_library.sql",
  "migrations/add_courses.sql",
  "migrations/add_browse_search.sql",
  "migrations/harden_mind_maps.sql",
  "migrations/fix_text_key_spaces.sql",
  "migrations/add_plan_interest.sql", // dormant since the Pro plan was removed (2026-12-01): the table stays, unused
  "migrations/add_settings_feedback.sql",
  "migrations/add_tutor_messages.sql",
  "migrations/add_tutor_retrieval.sql",
  "migrations/add_browse_semantic.sql",
  "migrations/add_activity_heatmap.sql",
];

// What Supabase provides before any of UniShare's SQL runs.
const SUPABASE = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb,
  created_at timestamptz not null default now()
);
-- Like Supabase: the signed-in user from the request's JWT claims.
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid,
  created_at timestamptz not null default now()
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;
`;

/** A fresh database with Supabase's basics; run migrations with migrate() or apply(). */
export async function createDatabase() {
  const db = new PGlite({ extensions: { pg_trgm, vector } });
  await db.exec(SUPABASE);

  async function apply(file) {
    const sql = readFileSync(join(ROOT, "supabase", file), "utf8");
    try {
      await db.exec(sql);
    } catch (err) {
      throw new Error(`${file}: ${err.message}${err.where ? ` (${err.where})` : ""}`);
    }
  }

  /** Every migration in order, up to and including `through` (all when omitted), leaving out `skip`. */
  async function migrate({ through, skip = [] } = {}) {
    for (const file of MIGRATIONS) {
      if (!skip.includes(file)) await apply(file);
      if (file === through) return;
    }
  }

  /** Run fn as a signed-in user (their id), "anon" (logged out), or "service" (the service role). */
  async function as(who, fn) {
    const reset = "reset role; select set_config('request.jwt.claim.sub', '', false);";
    await db.exec(reset);
    if (who === "service") await db.exec("set role service_role;");
    else if (who === "anon") await db.exec("set role anon;");
    else if (who) await db.exec(`select set_config('request.jwt.claim.sub', '${who}', false); set role authenticated;`);
    try {
      return await fn();
    } finally {
      await db.exec(reset);
    }
  }

  /** A query that returns { rows, error } instead of throwing. */
  async function q(sql, params) {
    try {
      return { rows: (await db.query(sql, params)).rows, error: null };
    } catch (err) {
      return { rows: [], error: { code: err.code, message: err.message } };
    }
  }

  return { db, apply, migrate, as, q };
}

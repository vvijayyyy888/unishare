-- =============================================================================
-- Migration: retrieval for the AI Tutor (searching long materials by meaning).
-- Run AFTER add_tutor_messages.sql (and everything before it).
-- Supabase → SQL Editor → New query. Safe to run more than once.
-- To undo: supabase/maintenance/rollback_tutor_retrieval.sql
--
-- A long material's text is split into pieces ("chunks"), each with an embedding.
-- The tutor looks up the pieces closest to the question and sends only those to
-- the model. A chunk can be read exactly by those who can read its material: the
-- rule is the materials table's own row level security, not a copy of it. Only
-- the server (service role) writes chunks.
-- =============================================================================

do $check$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'materials' and column_name = 'moderation_status') then
    raise exception 'Run supabase/migrations/add_moderation.sql first, then this file again.';
  end if;
  if to_regclass('public.material_files') is null or to_regclass('public.app_settings') is null then
    raise exception 'Run supabase/migrations/add_material_files.sql and fix_ai_limits.sql first, then this file again.';
  end if;
  if to_regclass('public.tutor_messages') is null then
    raise exception 'Run supabase/migrations/add_tutor_messages.sql first, then this file again.';
  end if;
end;
$check$;

create extension if not exists vector with schema extensions;

-- So `vector` resolves wherever the extension was installed.
set search_path = public, extensions;


-- -----------------------------------------------------------------------------
-- 1. The chunks.
-- -----------------------------------------------------------------------------
create table if not exists public.material_chunks (
  id          bigint generated always as identity primary key,
  material_id uuid not null references public.materials (id) on delete cascade,
  -- Which file of the material (null: a material saved before files had their own rows).
  file_id     uuid references public.material_files (id) on delete cascade,
  chunk_index int  not null check (chunk_index >= 0),
  -- The first and last page the chunk covers; null when the text has no page information.
  page        int  check (page > 0),
  page_end    int  check (page_end >= page),
  content     text not null check (char_length(content) between 1 and 12000),
  embedding   vector(768) not null,
  created_at  timestamptz not null default now(),
  search      tsvector generated always as (to_tsvector('english', content)) stored
);

create unique index if not exists material_chunks_material_idx on public.material_chunks (material_id, chunk_index);
create index if not exists material_chunks_embedding_idx on public.material_chunks using hnsw (embedding vector_cosine_ops);
create index if not exists material_chunks_file_idx on public.material_chunks (file_id);

alter table public.material_chunks enable row level security;

-- The EXISTS reads materials with the caller's own rights, so the materials
-- policy decides: public and active, your own, or an admin.
drop policy if exists "Chunks follow their material" on public.material_chunks;
create policy "Chunks follow their material"
  on public.material_chunks for select
  to anon, authenticated
  using (exists (select 1 from public.materials m where m.id = material_id));

revoke all on table public.material_chunks from public, anon, authenticated;
grant select on table public.material_chunks to anon, authenticated;
grant all on table public.material_chunks to service_role;


-- -----------------------------------------------------------------------------
-- 2. Where each material's processing stands.
-- -----------------------------------------------------------------------------
create table if not exists public.material_index (
  material_id uuid primary key references public.materials (id) on delete cascade,
  status      text not null check (status in ('pending', 'ready', 'failed')),
  -- Of the text, the model and the way of splitting that were indexed (null: out of date).
  source_hash text,
  chunks      int  not null default 0,
  -- A short code ("busy", "daily_limit", …), never an error message.
  error       text check (char_length(error) <= 40),
  updated_at  timestamptz not null default now()
);

alter table public.material_index enable row level security;

drop policy if exists "Index status follows its material" on public.material_index;
create policy "Index status follows its material"
  on public.material_index for select
  to anon, authenticated
  using (exists (select 1 from public.materials m where m.id = material_id));

revoke all on table public.material_index from public, anon, authenticated;
grant select on table public.material_index to anon, authenticated;
grant all on table public.material_index to service_role;


-- -----------------------------------------------------------------------------
-- 3. A text that changes makes its chunks out of date: delete them.
-- -----------------------------------------------------------------------------
create or replace function public.material_text_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_material uuid;
begin
  if tg_table_name = 'materials' then
    v_material := new.id;
  else
    v_material := new.material_id;
  end if;
  delete from public.material_chunks c where c.material_id = v_material;
  -- "pending" and long ago: the next run takes it up at once.
  update public.material_index i
     set status = 'pending', source_hash = null, chunks = 0, error = null, updated_at = to_timestamp(0)
   where i.material_id = v_material;
  return new;
end;
$$;

revoke execute on function public.material_text_changed() from public, anon, authenticated;

drop trigger if exists materials_text_changed on public.materials;
create trigger materials_text_changed
  after update of extracted_text on public.materials
  for each row when (old.extracted_text is distinct from new.extracted_text)
  execute function public.material_text_changed();

drop trigger if exists material_files_text_changed on public.material_files;
create trigger material_files_text_changed
  after update of extracted_text on public.material_files
  for each row when (old.extracted_text is distinct from new.extracted_text)
  execute function public.material_text_changed();


-- -----------------------------------------------------------------------------
-- 4. One processing run per material at a time (server only).
-- -----------------------------------------------------------------------------
create or replace function public.claim_material_index(p_material_id uuid, p_source_hash text, p_retry_failed boolean default false)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_claimed boolean;
begin
  insert into public.material_index as i (material_id, status, source_hash, updated_at)
  values (p_material_id, 'pending', p_source_hash, now())
  on conflict (material_id) do update
    set status = 'pending', source_hash = excluded.source_hash, error = null, updated_at = now()
    where i.source_hash is distinct from excluded.source_hash   -- new or changed text
       or (i.status = 'failed' and p_retry_failed)
       or (i.status = 'pending' and i.updated_at < now() - interval '10 minutes')   -- a run that stopped
  returning true into v_claimed;
  return coalesce(v_claimed, false);
end;
$$;

revoke execute on function public.claim_material_index(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.claim_material_index(uuid, text, boolean) to service_role;


-- -----------------------------------------------------------------------------
-- 5. A site-wide daily cap on embeddings, so their cost can't run away. One unit
--    is one text sent to the embedding model (a chunk, or a tutor question).
--    Change it with:  update public.app_settings set value = 20000 where key = 'embedding_daily_limit';
-- -----------------------------------------------------------------------------
create table if not exists public.embedding_usage (
  day   date primary key,
  texts int  not null default 0
);

alter table public.embedding_usage enable row level security;
revoke all on table public.embedding_usage from public, anon, authenticated;
grant all on table public.embedding_usage to service_role;

insert into public.app_settings (key, value)
values ('embedding_daily_limit', 10000)
on conflict (key) do nothing;

-- Reserve `p_count` embeddings for today (UTC). False when that would pass the cap.
create or replace function public.claim_embeddings(p_count int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit   int;
  v_day     date := (now() at time zone 'utc')::date;
  v_claimed boolean;
begin
  if p_count is null or p_count < 1 then
    return false;
  end if;
  select s.value into v_limit from public.app_settings s where s.key = 'embedding_daily_limit';
  v_limit := greatest(coalesce(v_limit, 10000), 0);

  insert into public.embedding_usage (day, texts) values (v_day, 0) on conflict (day) do nothing;
  -- The row lock of this update keeps parallel callers from passing the cap together.
  update public.embedding_usage u
     set texts = u.texts + p_count
   where u.day = v_day and u.texts + p_count <= v_limit
  returning true into v_claimed;
  return coalesce(v_claimed, false);
end;
$$;

revoke execute on function public.claim_embeddings(int) from public, anon, authenticated;
grant execute on function public.claim_embeddings(int) to service_role;


-- -----------------------------------------------------------------------------
-- 6. The best chunks of one material for a question: closest in meaning and
--    matching words, ranked together (reciprocal rank fusion). Runs with the
--    caller's rights, so row level security applies. Only fully indexed
--    materials return anything.
-- -----------------------------------------------------------------------------
create or replace function public.match_material_chunks(
  p_material_id     uuid,
  p_query_embedding vector(768),
  p_query_text      text,
  p_match_count     int default 8
)
returns table (id bigint, chunk_index int, file_id uuid, page int, page_end int, content text, score double precision)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with chunks as materialized (
    -- This material's chunks only, ranked exactly (no approximate index needed for one material).
    select c.id, c.chunk_index, c.file_id, c.page, c.page_end, c.content, c.embedding, c.search
    from public.material_chunks c
    join public.material_index i on i.material_id = c.material_id and i.status = 'ready'
    where c.material_id = p_material_id
  ),
  words as (
    -- Any of the question's words (a question rarely matches all of them).
    select to_tsquery('simple', string_agg(quote_literal(lexeme), ' | ')) as query
    from unnest(to_tsvector('english', left(coalesce(p_query_text, ''), 2000)))
  ),
  by_meaning as (
    select c.id, row_number() over (order by c.embedding <=> p_query_embedding, c.chunk_index) as rank
    from chunks c
  ),
  by_words as (
    select c.id, row_number() over (order by ts_rank_cd(c.search, w.query) desc, c.chunk_index) as rank
    from chunks c
    cross join words w
    where c.search @@ w.query
  )
  select c.id, c.chunk_index, c.file_id, c.page, c.page_end, c.content,
         (coalesce(1.0 / (60 + m.rank), 0) + coalesce(1.0 / (60 + k.rank), 0))::double precision as score
  from chunks c
  left join by_meaning m on m.id = c.id
  left join by_words k on k.id = c.id
  order by score desc, c.chunk_index
  limit least(greatest(coalesce(p_match_count, 8), 1), 20);
$$;

grant execute on function public.match_material_chunks(uuid, vector, text, int) to anon, authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 7. The pages an answer cites, kept with the saved chat.
-- -----------------------------------------------------------------------------
alter table public.tutor_messages add column if not exists citations jsonb
  constraint tutor_messages_citations_check
  check (citations is null or (jsonb_typeof(citations) = 'array' and pg_column_size(citations) <= 4000));

grant insert (citations) on table public.tutor_messages to authenticated;

reset search_path;

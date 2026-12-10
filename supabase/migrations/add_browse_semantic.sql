-- =============================================================================
-- Migration: meaning-based search for Browse.
-- Run AFTER add_tutor_retrieval.sql (it brings pgvector and the daily embedding
-- cap) and add_browse_search.sql.
-- Supabase → SQL Editor → New query. Safe to run more than once.
-- To undo: supabase/maintenance/rollback_browse_semantic.sql
--
-- A public material gets one embedding of a short description of it: title,
-- course, university, professor, type, language, description and the start of
-- its text. A submitted search is embedded too, and the closest materials are
-- merged with the keyword results. The materials table's own row level security
-- decides who can read an embedding, and the search also keeps to public, active
-- materials, as Browse does. Only the server (service role) writes embeddings.
-- =============================================================================

do $check$
begin
  if to_regprocedure('public.claim_embeddings(integer)') is null then
    raise exception 'Run supabase/migrations/add_tutor_retrieval.sql first, then this file again.';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'materials' and column_name = 'search_key') then
    raise exception 'Run supabase/migrations/add_browse_search.sql first, then this file again.';
  end if;
end;
$check$;

create extension if not exists vector with schema extensions;

-- So `vector` resolves wherever the extension was installed.
set search_path = public, extensions;


-- -----------------------------------------------------------------------------
-- 1. One embedding per material.
-- -----------------------------------------------------------------------------
create table if not exists public.material_embeddings (
  material_id uuid primary key references public.materials (id) on delete cascade,
  embedding   vector(768) not null,
  -- Of the text and model that were embedded: unchanged materials are skipped.
  source_hash text not null,
  updated_at  timestamptz not null default now()
);

create index if not exists material_embeddings_embedding_idx on public.material_embeddings using hnsw (embedding vector_cosine_ops);

alter table public.material_embeddings enable row level security;

-- The EXISTS reads materials with the caller's own rights, so the materials policy decides.
drop policy if exists "Embeddings follow their material" on public.material_embeddings;
create policy "Embeddings follow their material"
  on public.material_embeddings for select
  to anon, authenticated
  using (exists (select 1 from public.materials m where m.id = material_id));

revoke all on table public.material_embeddings from public, anon, authenticated;
grant select on table public.material_embeddings to anon, authenticated;
grant all on table public.material_embeddings to service_role;


-- -----------------------------------------------------------------------------
-- 2. How close a material has to be to a search to count as related, in percent
--    (cosine similarity). Without a floor, any words at all would find something.
--    Change it with:
--    update public.app_settings set value = 60 where key = 'semantic_min_similarity_percent';
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value)
values ('semantic_min_similarity_percent', 55)
on conflict (key) do nothing;

create or replace function public.semantic_min_similarity()
returns double precision
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.value from public.app_settings s where s.key = 'semantic_min_similarity_percent'), 55) / 100.0::double precision;
$$;

revoke all on function public.semantic_min_similarity() from public;
grant execute on function public.semantic_min_similarity() to anon, authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 3. The materials closest in meaning to a search, with Browse's filters. Only
--    public, active materials (optionally not your own), as Browse shows. Runs
--    with the caller's rights, so row level security applies too.
-- -----------------------------------------------------------------------------
create or replace function public.search_materials_semantic(
  p_query_embedding vector(768),
  p_match_count     int         default 20,
  p_university      uuid        default null,
  p_course          uuid        default null,
  p_professor       text        default null,
  p_year            int         default null,
  p_term            text        default null,
  p_type            text        default null,
  p_language        text        default null,
  p_sector          text        default null,
  p_role            text        default null,
  p_since           timestamptz default null,
  p_except_mine     boolean     default false
)
returns table (material_id uuid, similarity double precision)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  -- Every material that passes the filters is compared, so a match is never missed: an approximate
  -- index applies filters after picking its nearest rows, and can come back short or empty.
  with scored as materialized (
    select m.id, 1 - (e.embedding <=> p_query_embedding) as similarity
    from public.materials m
    join public.material_embeddings e on e.material_id = m.id
    where m.visibility = 'public' and m.moderation_status = 'active'
      and (not coalesce(p_except_mine, false) or m.uploader_id is distinct from (select auth.uid()))
      and (p_university is null or m.university_id = p_university)
      and (p_course is null or m.course_id = p_course)
      and (public.text_key(p_professor) is null or m.professor_key = public.text_key(p_professor))
      and (p_year is null or m.academic_year = p_year)
      and (p_term is null or m.term = p_term)
      and (p_type is null or m.material_type = p_type)
      and (p_language is null or m.language = p_language)
      and (p_sector is null or m.sector = p_sector)
      and (p_role is null or exists (select 1 from public.profiles p where p.id = m.uploader_id and p.role = p_role))
      and (p_since is null or m.created_at >= p_since)
  )
  select s.id, s.similarity
  from scored s
  where s.similarity >= public.semantic_min_similarity()
  order by s.similarity desc, s.id
  limit least(greatest(coalesce(p_match_count, 20), 1), 50);
$$;

revoke all on function public.search_materials_semantic(vector, int, uuid, uuid, text, int, text, text, text, text, text, timestamptz, boolean) from public;
grant execute on function public.search_materials_semantic(vector, int, uuid, uuid, text, int, text, text, text, text, text, timestamptz, boolean) to anon, authenticated, service_role;

reset search_path;

notify pgrst, 'reload schema';

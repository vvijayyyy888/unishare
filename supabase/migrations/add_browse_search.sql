-- =============================================================================
-- Migration: Browse search and filters.
-- Run AFTER add_courses.sql. Supabase → SQL Editor → New query → paste this
-- whole file → Run. Safe to run more than once.
--
-- • materials.search_key: a material's title, course, professor and description,
--   lower case without spaces or punctuation, so "자료구조", "data str", "CS 201"
--   and "cs201" all match. Browse requires every word of a search to be in it.
-- • browse_suggestions: what the search box suggests while typing, grouped as
--   universities, courses, professors and materials. Close spellings count
--   (pg_trgm), so it also gives "Did you mean…?" when a search finds nothing.
-- • browse_courses / browse_professors: the Course and Professor filters.
-- • related_courses: the same course at other universities, when a course
--   has no matches.
-- Everything runs with the caller's rights and counts only public, active
-- materials (optionally leaving out the caller's own, as Browse does).
-- =============================================================================

do $check$
begin
  if to_regprocedure('public.text_key(text)') is null
     or not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'materials' and column_name = 'course_id') then
    raise exception 'Run supabase/migrations/add_courses.sql first, then this file again.';
  end if;
end;
$check$;


-- -----------------------------------------------------------------------------
-- 0. Keys also ignore Unicode dashes, ellipses, bullets and the Korean middle
--    dot ("Week 4 — Sorting", "자료구조ㆍ알고리즘"), as add_courses.sql now does.
--    Keys already stored are brought up to date.
-- -----------------------------------------------------------------------------
create or replace function public.text_key(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(regexp_replace(lower(normalize(coalesce($1, ''), nfc)),
                '[\s!"$%&''()*,./:;<=>?@\[\]\\^_`{|}~·・‧’‘“”„‟‹›«»「」『』〈〉《》〔〕【】〖〗（）［］｛｝＜＞、。，．：；！？／＼～…‥•′″ㆍ‐‑‒–—―-]+', '', 'g'), '');
$$;

create or replace function public.text_words(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(lower(normalize(coalesce($1, ''), nfc)),
                '[\s!"$%&''()*,./:;<=>?@\[\]\\^_`{|}~·・‧’‘“”„‟‹›«»「」『』〈〉《》〔〕【】〖〗（）［］｛｝＜＞、。，．：；！？／＼～…‥•′″ㆍ‐‑‒–—―-]+', ' ', 'g')), '');
$$;

update public.universities set name = name
where name_key is distinct from public.text_key(name) or name_ko_key is distinct from public.text_key(name_ko)
   or search_keys is distinct from public.university_keys(name, name_ko, aliases);
update public.courses set code = code, name = name
where code_key is distinct from public.text_key(code) or name_key is distinct from public.text_key(name)
   or name_ko_key is distinct from public.text_key(name_ko);
update public.materials set professor_name = professor_name
where professor_key is distinct from public.text_key(professor_name);


-- -----------------------------------------------------------------------------
-- 1. One searchable string per material: '|title|course|professor|description|',
--    each as a key (lower case, no spaces or punctuation).
-- -----------------------------------------------------------------------------
create or replace function public.material_search_key(title text, course text, professor text, description text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select '|' || coalesce(public.text_key($1), '') || '|' || coalesce(public.text_key($2), '')
      || '|' || coalesce(public.text_key($3), '') || '|' || coalesce(public.text_key($4), '') || '|';
$$;

alter table public.materials add column if not exists search_key text
  generated always as (public.material_search_key(title, course, professor_name, description)) stored;

-- "Contains" searches (LIKE '%…%') and close spellings of titles use these.
create index if not exists materials_search_key_trgm on public.materials using gin (search_key extensions.gin_trgm_ops);
create index if not exists materials_title_trgm on public.materials using gin (title extensions.gin_trgm_ops);


-- -----------------------------------------------------------------------------
-- 2. Suggestions for the search box. Universities and courses come from the
--    lists (courses at the chosen university first); professors and materials
--    from the public materials the filters allow. Ranks: the query is a whole
--    name (50), starts one (40), is inside one (30), every word of it is (20),
--    or it's a close spelling (10).
-- -----------------------------------------------------------------------------
create or replace function public.browse_suggestions(
  p_query text,
  p_university uuid default null,
  p_type text default null,
  p_except_mine boolean default false,
  p_limit int default 5
)
returns table (kind text, id text, label text, detail text, university_id uuid, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select public.text_key(p_query) as k, public.text_words(p_query) as w, public.query_words(p_query) as words,
           least(greatest(coalesce(p_limit, 5), 1), 10) as n
  ),
  visible as (
    select m.id, m.title, m.course, m.course_id, m.university_id, m.professor_name, m.professor_key, m.search_key
    from public.materials m
    where m.visibility = 'public' and m.moderation_status = 'active'
      and (p_type is null or m.material_type = p_type)
      and (not coalesce(p_except_mine, false) or m.uploader_id is distinct from (select auth.uid()))
  ),
  university_hits as (
    select 'university'::text as kind, u.id::text as id,
           case when u.name_ko is not null and u.name_ko_key is distinct from u.name_key then u.name || ' (' || u.name_ko || ')' else u.name end as label,
           null::text as detail, u.id as university_id,
           (select count(*)::int from visible v where v.university_id = u.id) as materials,
           case
             when strpos(u.search_keys, '|' || i.k || '|') > 0 then 50
             when strpos(u.search_keys, '|' || i.k) > 0 then 40
             when strpos(u.search_keys, i.k) > 0 and char_length(i.k) >= 2 then 30
           end as rank
    from public.universities u cross join input i
    where i.k is not null
  ),
  course_hits as (
    select 'course'::text as kind, c.id::text as id, public.course_label(c.code, c.name, c.name_ko) as label,
           u.name as detail, c.university_id,
           (select count(*)::int from visible v where v.course_id = c.id) as materials,
           case
             when i.k in (c.code_key, c.name_key, c.name_ko_key) then 50
             when starts_with(c.code_key, i.k) then 45
             when starts_with(c.name_key, i.k) or starts_with(c.name_ko_key, i.k) then 40
             when strpos(c.code_key, i.k) > 0 or strpos(c.name_key, i.k) > 0 or strpos(c.name_ko_key, i.k) > 0 then 30
             when cardinality(i.words) > 1
                  and not exists (select 1 from unnest(i.words) as x
                                  where strpos(concat_ws('|', c.code_key, c.name_key, c.name_ko_key), x) = 0) then 20
             when char_length(i.k) >= 4
                  and greatest(extensions.word_similarity(i.w, public.text_words(c.name)),
                               extensions.word_similarity(i.w, coalesce(public.text_words(c.name_ko), ''))) >= 0.5 then 10
           end + case when c.university_id = p_university then 3 else 0 end as rank
    from public.courses c join public.universities u on u.id = c.university_id cross join input i
    where i.k is not null
  ),
  spellings as (
    select v.professor_key as key, v.professor_name as name, count(*)::int as uses
    from visible v
    where v.professor_key is not null and (p_university is null or v.university_id = p_university)
    group by v.professor_key, v.professor_name
  ),
  people as (
    select distinct on (s.key) s.key, s.name, (sum(s.uses) over (partition by s.key))::int as materials
    from spellings s
    order by s.key, s.uses desc, (s.name <> lower(s.name)) desc, s.name collate "C"
  ),
  professor_hits as (
    select 'professor'::text as kind, p.key as id, p.name as label,
           -- The course they're most often named on, to tell people apart.
           (select v.course from visible v
            where v.professor_key = p.key and v.course is not null and (p_university is null or v.university_id = p_university)
            group by v.course order by count(*) desc, v.course collate "C" limit 1) as detail,
           null::uuid as university_id, p.materials,
           case
             when p.key = i.k then 50
             when starts_with(p.key, i.k) then 40
             when strpos(p.key, i.k) > 0 then 30
             when cardinality(i.words) > 1 and not exists (select 1 from unnest(i.words) as x where strpos(p.key, x) = 0) then 20
             when char_length(i.k) >= 3 and extensions.word_similarity(i.w, public.text_words(p.name)) >= 0.5 then 10
           end as rank
    from people p cross join input i
    where i.k is not null
  ),
  material_hits as (
    select 'material'::text as kind, v.id::text as id, v.title as label, v.course as detail, v.university_id,
           null::int as materials,
           case
             when public.text_key(v.title) = i.k then 50
             when starts_with(public.text_key(v.title), i.k) then 40
             when strpos(v.search_key, i.k) > 0 then 30
             when cardinality(i.words) > 1 and not exists (select 1 from unnest(i.words) as x where strpos(v.search_key, x) = 0) then 20
             when char_length(i.k) >= 4 and extensions.word_similarity(i.w, public.text_words(v.title)) >= 0.5 then 10
           end as rank
    from visible v cross join input i
    where i.k is not null and (p_university is null or v.university_id = p_university)
  ),
  ranked as (
    (select h.*, 1 as grp from university_hits h where h.rank is not null
     order by h.rank desc, h.materials desc, char_length(h.label) limit 2)
    union all
    (select h.*, 2 from course_hits h where h.rank is not null
     order by h.rank desc, h.materials desc, h.label limit least(greatest(coalesce(p_limit, 5), 1), 10))
    union all
    (select h.*, 3 from professor_hits h where h.rank is not null
     order by h.rank desc, h.materials desc, h.label limit least(greatest(coalesce(p_limit, 5), 1), 10))
    union all
    (select h.*, 4 from material_hits h where h.rank is not null
     order by h.rank desc, h.label limit least(greatest(coalesce(p_limit, 5), 1), 10))
  )
  select r.kind, r.id, r.label, r.detail, r.university_id, r.materials
  from ranked r
  order by r.grp, r.rank desc, r.materials desc nulls last, r.label;
$$;


-- -----------------------------------------------------------------------------
-- 3. The Course filter: courses at a university (or any), by code or name.
--    Without a query, the courses that have materials, most first.
-- -----------------------------------------------------------------------------
create or replace function public.browse_courses(
  p_university uuid default null,
  p_query text default '',
  p_except_mine boolean default false,
  p_limit int default 10
)
returns table (id uuid, university_id uuid, university text, code text, name text, name_ko text, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select public.text_key(p_query) as k, public.text_words(p_query) as w, public.query_words(p_query) as words
  ),
  counted as (
    select c.id, c.university_id, u.name as university, c.code, c.name, c.name_ko, c.code_key, c.name_key, c.name_ko_key,
           (select count(*)::int from public.materials m
            where m.course_id = c.id and m.visibility = 'public' and m.moderation_status = 'active'
              and (not coalesce(p_except_mine, false) or m.uploader_id is distinct from (select auth.uid()))) as materials
    from public.courses c join public.universities u on u.id = c.university_id
    where p_university is null or c.university_id = p_university
  ),
  ranked as (
    select c.*,
           case
             when i.k is null then case when c.materials > 0 then 0 end
             when i.k in (c.code_key, c.name_key, c.name_ko_key) then 50
             when starts_with(c.code_key, i.k) then 45
             when starts_with(c.name_key, i.k) or starts_with(c.name_ko_key, i.k) then 40
             when strpos(c.code_key, i.k) > 0 or strpos(c.name_key, i.k) > 0 or strpos(c.name_ko_key, i.k) > 0 then 30
             when cardinality(i.words) > 1
                  and not exists (select 1 from unnest(i.words) as x
                                  where strpos(concat_ws('|', c.code_key, c.name_key, c.name_ko_key), x) = 0) then 20
             when char_length(i.k) >= 4
                  and greatest(extensions.word_similarity(i.w, public.text_words(c.name)),
                               extensions.word_similarity(i.w, coalesce(public.text_words(c.name_ko), ''))) >= 0.5 then 10
           end as rank
    from counted c cross join input i
  )
  select r.id, r.university_id, r.university, r.code, r.name, r.name_ko, r.materials
  from ranked r
  where r.rank is not null
  order by r.rank desc, r.materials desc, r.code nulls last, r.name
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;


-- -----------------------------------------------------------------------------
-- 4. The Professor filter: professors named on public materials (at a
--    university, or for a course), one spelling per person, most used first.
-- -----------------------------------------------------------------------------
create or replace function public.browse_professors(
  p_university uuid default null,
  p_course uuid default null,
  p_query text default '',
  p_except_mine boolean default false,
  p_limit int default 10
)
returns table (name text, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select public.text_key(p_query) as k, public.text_words(p_query) as w
  ),
  spellings as (
    select m.professor_key as key, m.professor_name as name, count(*)::int as uses
    from public.materials m
    where m.professor_key is not null and m.visibility = 'public' and m.moderation_status = 'active'
      and (p_university is null or m.university_id = p_university)
      and (p_course is null or m.course_id = p_course)
      and (not coalesce(p_except_mine, false) or m.uploader_id is distinct from (select auth.uid()))
    group by m.professor_key, m.professor_name
  ),
  people as (
    select distinct on (s.key) s.key, s.name, (sum(s.uses) over (partition by s.key))::int as materials
    from spellings s
    order by s.key, s.uses desc, (s.name <> lower(s.name)) desc, s.name collate "C"
  )
  select p.name, p.materials
  from people p cross join input i
  where i.k is null
     or strpos(p.key, i.k) > 0
     or (char_length(i.k) >= 3 and extensions.word_similarity(i.w, public.text_words(p.name)) >= 0.5)
  order by (i.k is not null and starts_with(p.key, i.k)) desc, p.materials desc, p.name
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;


-- -----------------------------------------------------------------------------
-- 5. The same course at other universities (same English or Korean name, or a
--    close one), with public materials: offered when a course has no matches.
-- -----------------------------------------------------------------------------
create or replace function public.related_courses(
  p_course uuid,
  p_except_mine boolean default false,
  p_limit int default 5
)
returns table (id uuid, university_id uuid, university text, label text, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with base as (select * from public.courses where id = p_course),
  candidates as (
    select c.id, c.university_id, u.name as university, public.course_label(c.code, c.name, c.name_ko) as label,
           (c.name_key = b.name_key or (c.name_ko_key is not null and c.name_ko_key = b.name_ko_key)) as same_name,
           (select count(*)::int from public.materials m
            where m.course_id = c.id and m.visibility = 'public' and m.moderation_status = 'active'
              and (not coalesce(p_except_mine, false) or m.uploader_id is distinct from (select auth.uid()))) as materials
    from public.courses c
    join public.universities u on u.id = c.university_id
    cross join base b
    where c.id <> b.id
      and (c.name_key = b.name_key
           or (c.name_ko_key is not null and c.name_ko_key = b.name_ko_key)
           or extensions.similarity(public.text_words(c.name), public.text_words(b.name)) >= 0.5)
  )
  select c.id, c.university_id, c.university, c.label, c.materials
  from candidates c
  where c.materials > 0
  order by c.same_name desc, c.materials desc, c.label
  limit least(greatest(coalesce(p_limit, 5), 1), 20);
$$;

revoke all on function public.browse_suggestions(text, uuid, text, boolean, int) from public;
revoke all on function public.browse_courses(uuid, text, boolean, int) from public;
revoke all on function public.browse_professors(uuid, uuid, text, boolean, int) from public;
revoke all on function public.related_courses(uuid, boolean, int) from public;
grant execute on function public.browse_suggestions(text, uuid, text, boolean, int) to anon, authenticated;
grant execute on function public.browse_courses(uuid, text, boolean, int) to anon, authenticated;
grant execute on function public.browse_professors(uuid, uuid, text, boolean, int) to anon, authenticated;
grant execute on function public.related_courses(uuid, boolean, int) to anon, authenticated;

notify pgrst, 'reload schema';

-- =============================================================================
-- Migration: universities, courses and "My courses"; course, professor,
-- academic year, term and language on materials.
-- Run AFTER add_library.sql (it needs add_moderation.sql and
-- add_material_university.sql). Supabase → SQL Editor → New query → paste this
-- whole file → Run. Safe to run more than once.
--
-- • universities: the official list of Korean four-year universities, with
--   Korean and English names (Korean Council for University Education,
--   "전국대학및전문대학정보표준데이터" on data.go.kr: 2025 data, published
--   2026-03-18; closed and merged universities removed; extra campuses merged
--   into their university; the five branch campuses (분교) listed separately).
--   Signed-in users can add a missing university: it can be found at once and
--   stays "unverified" until an admin checks it.
-- • courses: per university, with an optional code (e.g. CS201) and an
--   optional Korean name. Anyone can read them, signed-in users can add them,
--   only admins can change or delete them.
-- • materials: course, professor, academic year, term and language. Existing
--   materials stay valid without them; their university names are linked to
--   the list where they match.
-- • profile_courses: each user's saved "My courses" (private to them).
-- • Search helpers for universities, courses and professors: case, spaces and
--   punctuation are ignored, Korean and English names both match, and pg_trgm
--   catches typos.
-- =============================================================================

do $check$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'materials' and column_name = 'university') then
    raise exception 'Run supabase/migrations/add_material_university.sql first, then this file again.';
  end if;
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Run supabase/migrations/add_moderation.sql first, then this file again.';
  end if;
end;
$check$;


-- -----------------------------------------------------------------------------
-- 1. Fuzzy matching (pg_trgm) and text helpers.
-- -----------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

do $trgm$
begin
  -- An older project may have it in "public": move it, so the extensions.* names below work.
  if (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace
      where e.extname = 'pg_trgm') <> 'extensions' then
    alter extension pg_trgm set schema extensions;
  end if;
end;
$trgm$;

-- Spaces tidied: "  Data   Structures " → "Data Structures". Empty → null.
create or replace function public.tidy_text(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(normalize(coalesce($1, ''), nfc), '\s+', ' ', 'g')), '');
$$;

-- For comparing: lower case, without spaces or punctuation. "CS-201" and "cs 201"
-- → "cs201"; "경성 대학교" → "경성대학교". "+" and "#" stay ("C++" isn't "C").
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

-- For typo-tolerant (trigram) matching: lower case, punctuation as spaces.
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

-- A professor's name as shown: spaces tidied and titles dropped
-- ("Prof. Kim Minsu" → "Kim Minsu", "김민수 교수님" → "김민수").
create or replace function public.tidy_professor(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(
           regexp_replace(coalesce(public.tidy_text($1), ''), '^(prof(essor)?|dr)\.?\s+', '', 'i'),
           '\s*(교수님|교수|박사님|선생님)$', '')), '');
$$;

-- How a course reads on a material: "CS201 · Data Structures (자료구조)".
create or replace function public.course_label(code text, name text, name_ko text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case when $1 is null then $2 else $1 || ' · ' || $2 end
      || case when $3 is not null and public.text_key($3) is distinct from public.text_key($2)
              then ' (' || $3 || ')' else '' end;
$$;

-- The language of a text: 'ko', 'en', 'mixed', 'other', or null when there's too
-- little text to tell. A Hangul syllable counts as about three Latin letters.
create or replace function public.detect_language(content text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  sample text := left(coalesce(content, ''), 30000);
  hangul numeric := char_length(regexp_replace(sample, '[^가-힣ㄱ-ㆎ]', '', 'g')) * 3;
  latin numeric := char_length(regexp_replace(sample, '[^A-Za-z]', '', 'g'));
  -- Chinese, Japanese and other scripts (CJK characters weigh like Hangul syllables).
  other numeric := char_length(regexp_replace(sample, '[^぀-ヿ一-鿿]', '', 'g')) * 3
                 + char_length(regexp_replace(sample, '[^Ѐ-ӿ؀-ۿऀ-ॿ฀-๿]', '', 'g'));
  total numeric := hangul + latin + other;
begin
  if total < 60 then
    return null;
  end if;
  if other > total / 2 then
    return 'other';
  end if;
  if hangul >= (hangul + latin) * 0.7 then
    return 'ko';
  end if;
  if hangul <= (hangul + latin) * 0.1 then
    return 'en';
  end if;
  return 'mixed';
end;
$$;


-- -----------------------------------------------------------------------------
-- 2. Universities.
-- -----------------------------------------------------------------------------
-- Every spelling that finds a university, as one string: '|key|key|…|'.
create or replace function public.university_keys(name text, name_ko text, aliases text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select '|' || coalesce(string_agg(k, '|'), '') || '|'
  from (select public.text_key(v) as k from unnest(array[$1, $2] || coalesce($3, '{}'::text[])) as v) keys
  where k is not null;
$$;

create table if not exists public.universities (
  id           uuid primary key default gen_random_uuid(),
  -- English name (or the name as a user entered it).
  name         text not null check (char_length(name) between 2 and 160),
  name_ko      text check (char_length(name_ko) between 2 and 160),
  -- Short and former names, for search only (KAIST, 연대, 경상대학교, …).
  aliases      text[] not null default '{}',
  region       text check (char_length(region) <= 40),
  kind         text check (kind in ('national', 'public', 'private', 'special')),
  -- From the official list, or checked by an admin. False: added by a user.
  verified     boolean not null default false,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  name_key     text generated always as (public.text_key(name)) stored,
  name_ko_key  text generated always as (public.text_key(name_ko)) stored,
  search_keys  text generated always as (public.university_keys(name, name_ko, aliases)) stored
);

-- No two universities with the same English or Korean name (ignoring case, spaces, punctuation).
create unique index if not exists universities_name_key_unique on public.universities (name_key);
create unique index if not exists universities_name_ko_key_unique on public.universities (name_ko_key) where name_ko_key is not null;

-- Tidy names; a name typed in Korean is also the Korean name; at most 5 new ones a day per person.
create or replace function public.universities_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := public.tidy_text(new.name);
  new.name_ko := public.tidy_text(new.name_ko);
  if new.name is null then
    raise exception 'Enter the university''s name.' using errcode = '23514';
  end if;
  if new.name_ko is null and new.name ~ '[가-힣]' then
    new.name_ko := new.name;
  end if;
  if tg_op = 'INSERT' and new.created_by is not null and not public.is_admin()
     and (select count(*) from public.universities u
          where u.created_by = new.created_by and u.created_at > now() - interval '1 day') >= 5 then
    raise exception 'You can add at most 5 universities a day.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists universities_check on public.universities;
create trigger universities_check
  before insert or update on public.universities
  for each row execute function public.universities_check();

alter table public.universities enable row level security;

drop policy if exists "Universities: everyone reads" on public.universities;
create policy "Universities: everyone reads" on public.universities for select
  to anon, authenticated using (true);

drop policy if exists "Universities: signed-in users add" on public.universities;
create policy "Universities: signed-in users add" on public.universities for insert
  to authenticated with check (created_by = (select auth.uid()) and verified = false);

drop policy if exists "Universities: admins change" on public.universities;
create policy "Universities: admins change" on public.universities for update
  to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "Universities: admins delete" on public.universities;
create policy "Universities: admins delete" on public.universities for delete
  to authenticated using ((select public.is_admin()));

revoke all on table public.universities from anon, authenticated;
grant select on table public.universities to anon, authenticated;
grant insert (name, name_ko) on table public.universities to authenticated;
-- Row Level Security limits these to admins.
grant update (name, name_ko, aliases, region, kind, verified) on table public.universities to authenticated;
grant delete on table public.universities to authenticated;

-- The official list (updated in place when this file runs again).
insert into public.universities (name, name_ko, aliases, region, kind, verified, created_by)
values
-- 203 universities
  ('ACTS University', '아신대학교', array['아세아연합신학대학교', 'ACTS']::text[], '경기도', 'private', true, null),
  ('Ajou University', '아주대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Anyang University', '안양대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Baekseok University', '백석대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Busan National University of Education', '부산교육대학교', '{}'::text[], '부산광역시', 'national', true, null),
  ('Busan Presbyterian University', '부산장신대학교', '{}'::text[], '경상남도', 'private', true, null),
  ('Busan University of Foreign Studies', '부산외국어대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('Calvin University', '칼빈대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Catholic Kkottongnae University', '가톨릭꽃동네대학교', '{}'::text[], '충청북도', 'private', true, null),
  ('Catholic Kwandong University', '가톨릭관동대학교', array['관동대학교']::text[], '강원특별자치도', 'private', true, null),
  ('Catholic University of Pusan', '부산가톨릭대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('CHA University', '차의과학대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Changshin University', '창신대학교', '{}'::text[], '경상남도', 'private', true, null),
  ('Changwon National University', '국립창원대학교', '{}'::text[], '경상남도', 'national', true, null),
  ('Cheongju National University of Education', '청주교육대학교', '{}'::text[], '충청북도', 'national', true, null),
  ('Cheongju University', '청주대학교', '{}'::text[], '충청북도', 'private', true, null),
  ('Chinju National University of Education', '진주교육대학교', '{}'::text[], '경상남도', 'national', true, null),
  ('Chodang University', '초당대학교', '{}'::text[], '전라남도', 'private', true, null),
  ('Chongshin University', '총신대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Chonnam National University', '전남대학교', '{}'::text[], '광주광역시', 'national', true, null),
  ('Chosun University', '조선대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Chugye University for the Arts', '추계예술대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Chuncheon National University of Education', '춘천교육대학교', '{}'::text[], '강원특별자치도', 'national', true, null),
  ('Chung-Ang University', '중앙대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Chungbuk National University', '충북대학교', '{}'::text[], '충청북도', 'national', true, null),
  ('Chungnam National University', '충남대학교', '{}'::text[], '대전광역시', 'national', true, null),
  ('Chungwoon University', '청운대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Daegu Arts University', '대구예술대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Daegu Catholic University', '대구가톨릭대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Daegu Gyeongbuk Institute of Science and Technology', '대구경북과학기술원', array['DGIST', '디지스트']::text[], '대구광역시', 'special', true, null),
  ('Daegu Haany University', '대구한의대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Daegu National University of Education', '대구교육대학교', '{}'::text[], '대구광역시', 'national', true, null),
  ('Daegu University', '대구대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Daejeon Catholic University', '대전가톨릭대학교', '{}'::text[], '세종특별자치시', 'private', true, null),
  ('Daejeon Theological University', '대전신학대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Daejeon University', '대전대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Daejin University', '대진대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Daeshin University', '대신대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Dankook University', '단국대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Dong-A University', '동아대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('Dong-eui University', '동의대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('Dongduk Women''s University', '동덕여자대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Dongguk University', '동국대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Dongguk University WISE Campus', '동국대학교 WISE캠퍼스', array['동국대 경주', '경주캠퍼스']::text[], '경상북도', 'private', true, null),
  ('Dongseo University', '동서대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('Dongshin University', '동신대학교', '{}'::text[], '전라남도', 'private', true, null),
  ('Dongyang University', '동양대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Duksung Women''s University', '덕성여자대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Eulji University', '을지대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Ewha Womans University', '이화여자대학교', array['이대']::text[], '서울특별시', 'private', true, null),
  ('Far East University', '극동대학교', '{}'::text[], '충청북도', 'private', true, null),
  ('Gachon University', '가천대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Gangneung Wonju National University', '국립강릉원주대학교', '{}'::text[], '강원특별자치도', 'national', true, null),
  ('Gangseo University', '강서대학교', array['KC대학교']::text[], '서울특별시', 'private', true, null),
  ('Geumgang University', '금강대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Gimcheon University', '김천대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Gongju National University of Education', '공주교육대학교', '{}'::text[], '충청남도', 'national', true, null),
  ('Gwangju Catholic University', '광주가톨릭대학교', '{}'::text[], '전라남도', 'private', true, null),
  ('Gwangju Institute of Science and Technology', '광주과학기술원', array['GIST', '지스트']::text[], '광주광역시', 'special', true, null),
  ('Gwangju National University of Education', '광주교육대학교', '{}'::text[], '광주광역시', 'national', true, null),
  ('Gwangju University', '광주대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Gyeongguk National University', '국립경국대학교', array['안동대학교', 'Andong National University']::text[], '경상북도', 'national', true, null),
  ('Gyeongin National University of Education', '경인교육대학교', '{}'::text[], '인천광역시', 'national', true, null),
  ('Gyeongsang National University', '경상국립대학교', array['경상대학교', '경남과학기술대학교']::text[], '경상남도', 'national', true, null),
  ('Halla University', '한라대학교', '{}'::text[], '강원특별자치도', 'private', true, null),
  ('Hallym University', '한림대학교', '{}'::text[], '강원특별자치도', 'private', true, null),
  ('Hanbat National University', '국립한밭대학교', '{}'::text[], '대전광역시', 'national', true, null),
  ('Handong Global University', '한동대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Hanil University & Presbyterian Theological Seminary', '한일장신대학교', '{}'::text[], '전북특별자치도', 'private', true, null),
  ('Hankuk University of Foreign Studies', '한국외국어대학교', array['외대', 'HUFS']::text[], '서울특별시', 'private', true, null),
  ('Hankyong National University', '한경국립대학교', array['한경대학교']::text[], '경기도', 'national', true, null),
  ('Hannam University', '한남대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Hansei University', '한세대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Hanseo University', '한서대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Hanshin University', '한신대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Hansung University', '한성대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Hanyang University', '한양대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Hanyang University ERICA Campus', '한양대학교 ERICA캠퍼스', array['에리카', '안산캠퍼스']::text[], '경기도', 'private', true, null),
  ('Honam Theological University & Seminary', '호남신학대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Honam University', '호남대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Hongik University', '홍익대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Hoseo University', '호서대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Howon University', '호원대학교', '{}'::text[], '전북특별자치도', 'private', true, null),
  ('Hwasung Medi-Science University', '화성의과학대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Hyupsung University', '협성대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Incheon Catholic University', '인천가톨릭대학교', '{}'::text[], '인천광역시', 'private', true, null),
  ('Incheon National University', '인천대학교', '{}'::text[], '인천광역시', 'national', true, null),
  ('Inha University', '인하대학교', '{}'::text[], '인천광역시', 'private', true, null),
  ('Inje University', '인제대학교', '{}'::text[], '경상남도', 'private', true, null),
  ('Jeju International University', '제주국제대학교', '{}'::text[], '제주특별자치도', 'private', true, null),
  ('Jeju National University', '제주대학교', '{}'::text[], '제주특별자치도', 'national', true, null),
  ('Jeonbuk National University', '전북대학교', '{}'::text[], '전북특별자치도', 'national', true, null),
  ('Jeonju National University of Education', '전주교육대학교', '{}'::text[], '전북특별자치도', 'national', true, null),
  ('Jeonju University', '전주대학교', '{}'::text[], '전북특별자치도', 'private', true, null),
  ('Jesus University', '예수대학교', '{}'::text[], '전북특별자치도', 'private', true, null),
  ('Joong-Ang Sangha University', '중앙승가대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Joongbu University', '중부대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Jungwon University', '중원대학교', '{}'::text[], '충청북도', 'private', true, null),
  ('Kangnam University', '강남대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Kangwon National University', '강원대학교', '{}'::text[], '강원특별자치도', 'national', true, null),
  ('Kaya University', '가야대학교', '{}'::text[], '경상남도', 'private', true, null),
  ('Keimyung University', '계명대학교', '{}'::text[], '대구광역시', 'private', true, null),
  ('Kongju National University', '국립공주대학교', '{}'::text[], '충청남도', 'national', true, null),
  ('Konkuk University', '건국대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Konkuk University Glocal Campus', '건국대학교 글로컬캠퍼스', array['건국대 충주', '충주캠퍼스']::text[], '충청북도', 'private', true, null),
  ('Konyang University', '건양대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Kookmin University', '국민대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Korea Advanced Institute of Science and Technology (KAIST)', '한국과학기술원', array['KAIST', '카이스트']::text[], '대전광역시', 'special', true, null),
  ('Korea Aerospace University', '한국항공대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Korea Baptist Theological University/Seminary', '한국침례신학대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Korea Institute of Energy Technology', '한국에너지공과대학교', array['KENTECH', '켄텍', '한전공대']::text[], '전라남도', 'special', true, null),
  ('Korea Maritime & Ocean University', '국립한국해양대학교', '{}'::text[], '부산광역시', 'national', true, null),
  ('Korea National Open University', '한국방송통신대학교', array['방통대', 'KNOU']::text[], '서울특별시', 'national', true, null),
  ('Korea National Sport University', '한국체육대학교', '{}'::text[], '서울특별시', 'national', true, null),
  ('Korea National University of Arts', '한국예술종합학교', array['한예종', 'K-ARTS']::text[], '서울특별시', 'national', true, null),
  ('Korea National University of Education', '한국교원대학교', array['교원대', 'KNUE']::text[], '충청북도', 'national', true, null),
  ('Korea National University of Heritage', '한국전통문화대학교', '{}'::text[], '충청남도', 'national', true, null),
  ('Korea National University of Transportation', '국립한국교통대학교', array['충주대학교']::text[], '충청북도', 'national', true, null),
  ('Korea Nazarene University', '나사렛대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Korea University', '고려대학교', array['고대']::text[], '서울특별시', 'private', true, null),
  ('Korea University of Technology and Education', '한국기술교육대학교', array['코리아텍', 'KOREATECH', '한기대']::text[], '충청남도', 'private', true, null),
  ('Korea University Sejong Campus', '고려대학교 세종캠퍼스', array['고대 세종', '세종캠퍼스']::text[], '세종특별자치시', 'private', true, null),
  ('Korean Bible University', '한국성서대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Kosin University', '고신대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('Kumoh National Institute of Technology', '국립금오공과대학교', '{}'::text[], '경상북도', 'national', true, null),
  ('Kunsan National University', '국립군산대학교', '{}'::text[], '전북특별자치도', 'national', true, null),
  ('Kwangju Women''s University', '광주여자대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Kwangshin University', '광신대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Kwangwoon University', '광운대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Kyonggi University', '경기대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Kyung Hee University', '경희대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Kyungdong University', '경동대학교', '{}'::text[], '강원특별자치도', 'private', true, null),
  ('Kyungil University', '경일대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Kyungnam University', '경남대학교', '{}'::text[], '경상남도', 'private', true, null),
  ('Kyungpook National University', '경북대학교', '{}'::text[], '대구광역시', 'national', true, null),
  ('Kyungsung University', '경성대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('Kyungwoon University', '경운대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Luther University', '루터대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Methodist Theological University', '감리교신학대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Mokpo Catholic University', '목포가톨릭대학교', '{}'::text[], '전라남도', 'private', true, null),
  ('Mokpo National Maritime University', '국립목포해양대학교', '{}'::text[], '전라남도', 'national', true, null),
  ('Mokpo National University', '국립목포대학교', '{}'::text[], '전라남도', 'national', true, null),
  ('Mokwon University', '목원대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Myongji University', '명지대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Nambu University', '남부대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Namseoul University', '남서울대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Pai Chai University', '배재대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Pohang University of Science and Technology (POSTECH)', '포항공과대학교', array['POSTECH', '포스텍', '포항공대']::text[], '경상북도', 'private', true, null),
  ('Presbyterian University & Theological Seminary', '장로회신학대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Pukyong National University', '국립부경대학교', '{}'::text[], '부산광역시', 'national', true, null),
  ('Pusan National University', '부산대학교', '{}'::text[], '부산광역시', 'national', true, null),
  ('Pyeongtaek University', '평택대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Sahmyook University', '삼육대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Sangji University', '상지대학교', '{}'::text[], '강원특별자치도', 'private', true, null),
  ('Sangmyung University', '상명대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Sehan University', '세한대학교', array['대불대학교']::text[], '전라남도', 'private', true, null),
  ('Sejong University', '세종대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Semyung University', '세명대학교', '{}'::text[], '충청북도', 'private', true, null),
  ('Seokyeong University', '서경대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Seoul Christian University', '서울기독대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Seoul Hanyoung University', '서울한영대학교', array['한영신학대학교']::text[], '서울특별시', 'private', true, null),
  ('Seoul Jangsin University', '서울장신대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Seoul National University', '서울대학교', array['SNU']::text[], '서울특별시', 'national', true, null),
  ('Seoul National University of Education', '서울교육대학교', '{}'::text[], '서울특별시', 'national', true, null),
  ('Seoul National University of Science and Technology', '서울과학기술대학교', array['서울과기대', 'SeoulTech']::text[], '서울특별시', 'national', true, null),
  ('Seoul Theological University', '서울신학대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Seoul Women''s University', '서울여자대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Seowon University', '서원대학교', '{}'::text[], '충청북도', 'private', true, null),
  ('Shinhan University', '신한대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Silla University', '신라대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('Singyeongju University', '신경주대학교', array['경주대학교']::text[], '경상북도', 'private', true, null),
  ('Sogang University', '서강대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Songwon University', '송원대학교', '{}'::text[], '광주광역시', 'private', true, null),
  ('Sookmyung Women''s University', '숙명여자대학교', array['숙대']::text[], '서울특별시', 'private', true, null),
  ('Soonchunhyang University', '순천향대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Soongsil University', '숭실대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Sun Moon University', '선문대학교', '{}'::text[], '충청남도', 'private', true, null),
  ('Sunchon National University', '국립순천대학교', '{}'::text[], '전라남도', 'national', true, null),
  ('Sungkonghoe University', '성공회대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Sungkyul University', '성결대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Sungkyunkwan University', '성균관대학교', array['성대', 'SKKU']::text[], '서울특별시', 'private', true, null),
  ('Sungshin Women''s University', '성신여자대학교', '{}'::text[], '서울특별시', 'private', true, null),
  ('Suwon Catholic University', '수원가톨릭대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Tech University of Korea', '한국공학대학교', array['한국산업기술대학교', '산기대']::text[], '경기도', 'private', true, null),
  ('The Catholic University of Korea', '가톨릭대학교', '{}'::text[], '경기도', 'private', true, null),
  ('The University of Suwon', '수원대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Tongmyong University', '동명대학교', '{}'::text[], '부산광역시', 'private', true, null),
  ('U1 University', '유원대학교', array['영동대학교']::text[], '충청북도', 'private', true, null),
  ('Uiduk University', '위덕대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Ulsan National Institute of Science and Technology', '울산과학기술원', array['UNIST', '유니스트']::text[], '울산광역시', 'special', true, null),
  ('University of Seoul', '서울시립대학교', array['시립대', 'UOS']::text[], '서울특별시', 'public', true, null),
  ('University of Ulsan', '울산대학교', '{}'::text[], '울산광역시', 'private', true, null),
  ('Wonkwang University', '원광대학교', '{}'::text[], '전북특별자치도', 'private', true, null),
  ('Woosong University', '우송대학교', '{}'::text[], '대전광역시', 'private', true, null),
  ('Woosuk University', '우석대학교', '{}'::text[], '전북특별자치도', 'private', true, null),
  ('Yeungnam University', '영남대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Yewon Arts University', '예원예술대학교', '{}'::text[], '전북특별자치도', 'private', true, null),
  ('Yong In University', '용인대학교', '{}'::text[], '경기도', 'private', true, null),
  ('Yonsei University', '연세대학교', array['연대']::text[], '서울특별시', 'private', true, null),
  ('Yonsei University Mirae Campus', '연세대학교 미래캠퍼스', array['연세대 원주', '원주캠퍼스']::text[], '강원특별자치도', 'private', true, null),
  ('Youngnam Theological University & Seminary', '영남신학대학교', '{}'::text[], '경상북도', 'private', true, null),
  ('Youngsan University', '영산대학교', '{}'::text[], '경상남도', 'private', true, null),
  ('Youngsan University of Seon Studies', '영산선학대학교', '{}'::text[], '전라남도', 'private', true, null)
on conflict (name_key) do update
  set name_ko = excluded.name_ko,
      aliases = excluded.aliases,
      region = excluded.region,
      kind = excluded.kind,
      verified = true;

-- The university a name refers to: its English or Korean name, a short or former
-- name, ignoring case, spaces and punctuation ("경성대" also finds 경성대학교).
create or replace function public.find_university(value text)
returns uuid
language sql
stable
set search_path = ''
as $$
  with k as (select public.text_key($1) as key)
  select u.id
  from public.universities u, k
  where k.key is not null
    and (strpos(u.search_keys, '|' || k.key || '|') > 0
         or (k.key like '%대' and strpos(u.search_keys, '|' || k.key || '학교|') > 0))
  order by u.verified desc, u.created_at
  limit 1;
$$;


-- -----------------------------------------------------------------------------
-- 3. Courses.
-- -----------------------------------------------------------------------------
create table if not exists public.courses (
  id             uuid primary key default gen_random_uuid(),
  -- A university with courses can't be deleted by mistake: move its courses first.
  university_id  uuid not null references public.universities (id) on delete restrict,
  code           text check (char_length(code) between 1 and 30),
  name           text not null check (char_length(name) between 1 and 160),
  name_ko        text check (char_length(name_ko) between 1 and 160),
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  code_key       text generated always as (public.text_key(code)) stored,
  name_key       text generated always as (public.text_key(name)) stored,
  name_ko_key    text generated always as (public.text_key(name_ko)) stored
);

-- One course per code at a university; courses without a code are unique by name
-- (English or Korean), ignoring case, spaces and punctuation.
create unique index if not exists courses_unique_code on public.courses (university_id, code_key) where code_key is not null;
create unique index if not exists courses_unique_name on public.courses (university_id, name_key) where code_key is null;
create unique index if not exists courses_unique_name_ko on public.courses (university_id, name_ko_key)
  where code_key is null and name_ko_key is not null;
-- Fuzzy search on names and codes.
create index if not exists courses_name_trgm on public.courses using gin (name extensions.gin_trgm_ops);
create index if not exists courses_name_ko_trgm on public.courses using gin (name_ko extensions.gin_trgm_ops);
create index if not exists courses_code_trgm on public.courses using gin (code extensions.gin_trgm_ops);

-- Tidy the code and names; a name typed in Korean is also the Korean name; at most 30 new ones a day per person.
create or replace function public.courses_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.code := upper(public.tidy_text(new.code));
  new.name := coalesce(public.tidy_text(new.name), public.tidy_text(new.name_ko));
  new.name_ko := public.tidy_text(new.name_ko);
  if new.name is null then
    raise exception 'Enter the course''s name.' using errcode = '23514';
  end if;
  if new.name_ko is null and new.name ~ '[가-힣]' then
    new.name_ko := new.name;
  end if;
  if tg_op = 'INSERT' and new.created_by is not null and not public.is_admin()
     and (select count(*) from public.courses c
          where c.created_by = new.created_by and c.created_at > now() - interval '1 day') >= 30 then
    raise exception 'You can add at most 30 courses a day.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists courses_check on public.courses;
create trigger courses_check
  before insert or update on public.courses
  for each row execute function public.courses_check();

alter table public.courses enable row level security;

drop policy if exists "Courses: everyone reads" on public.courses;
create policy "Courses: everyone reads" on public.courses for select
  to anon, authenticated using (true);

drop policy if exists "Courses: signed-in users add" on public.courses;
create policy "Courses: signed-in users add" on public.courses for insert
  to authenticated with check (created_by = (select auth.uid()) and (select public.can_upload()));

drop policy if exists "Courses: admins change" on public.courses;
create policy "Courses: admins change" on public.courses for update
  to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "Courses: admins delete" on public.courses;
create policy "Courses: admins delete" on public.courses for delete
  to authenticated using ((select public.is_admin()));

revoke all on table public.courses from anon, authenticated;
grant select on table public.courses to anon, authenticated;
grant insert (university_id, code, name, name_ko) on table public.courses to authenticated;
-- Row Level Security limits these to admins.
grant update (university_id, code, name, name_ko) on table public.courses to authenticated;
grant delete on table public.courses to authenticated;


-- -----------------------------------------------------------------------------
-- 4. Materials: university and course links, professor, year, term, language.
-- -----------------------------------------------------------------------------
alter table public.materials add column if not exists university_id uuid references public.universities (id) on delete set null;
alter table public.materials add column if not exists course_id uuid references public.courses (id) on delete set null;
alter table public.materials add column if not exists professor_name text;
alter table public.materials add column if not exists academic_year int;
alter table public.materials add column if not exists term text;
alter table public.materials add column if not exists language text;
alter table public.materials add column if not exists professor_key text generated always as (public.text_key(professor_name)) stored;

do $constraints$
begin
  if not exists (select 1 from pg_constraint where conname = 'materials_professor_name_check') then
    alter table public.materials add constraint materials_professor_name_check
      check (professor_name is null or char_length(professor_name) between 1 and 80);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'materials_academic_year_check') then
    alter table public.materials add constraint materials_academic_year_check
      check (academic_year is null or academic_year between 1980 and 2100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'materials_term_check') then
    alter table public.materials add constraint materials_term_check
      check (term is null or term in ('spring', 'summer', 'fall', 'winter'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'materials_language_check') then
    alter table public.materials add constraint materials_language_check
      check (language is null or language in ('ko', 'en', 'mixed', 'other'));
  end if;
end;
$constraints$;

create index if not exists materials_course_id_idx on public.materials (course_id);
create index if not exists materials_university_id_idx on public.materials (university_id);
create index if not exists materials_year_term_idx on public.materials (academic_year, term);
create index if not exists materials_professor_idx on public.materials (professor_key);
create index if not exists materials_professor_trgm on public.materials using gin (professor_name extensions.gin_trgm_ops);

-- Uploaders set these when uploading and can change them later.
grant insert (university_id, course_id, professor_name, academic_year, term, language)
  on table public.materials to authenticated;
grant update (university_id, course_id, professor_name, academic_year, term, language)
  on table public.materials to authenticated;

-- Keep the readable columns in step with the links, on every insert and update:
--   • a course decides the university, and "course" shows the course ("CS201 · Data Structures");
--   • "university" shows the linked university's English name;
--   • a university typed as text (older app versions) is linked when it's in the list;
--   • no university at all: the uploader's;
--   • the language is detected from the text unless the uploader chose one.
create or replace function public.materials_fill_details()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.courses%rowtype;
begin
  new.professor_name := left(public.tidy_professor(new.professor_name), 80);

  if new.course_id is not null then
    select * into c from public.courses where id = new.course_id;
    if found then
      new.university_id := c.university_id;
      new.course := left(public.course_label(c.code, c.name, c.name_ko), 120);
    end if;
  elsif tg_op = 'UPDATE' and old.course_id is not null and new.course is not distinct from old.course then
    -- The course was removed ("Not for a specific course"): its label goes too.
    new.course := null;
  end if;

  if tg_op = 'UPDATE' and new.course_id is null
     and new.university is distinct from old.university
     and new.university_id is not distinct from old.university_id then
    -- Only the text changed (an older app version): look it up again.
    new.university_id := null;
  end if;

  if new.university_id is null then
    new.university := public.tidy_text(new.university);
    if new.university is not null then
      new.university_id := public.find_university(new.university);
    elsif tg_op = 'INSERT' then
      select p.university_id, p.university into new.university_id, new.university
      from public.profiles p where p.id = new.uploader_id;
    end if;
  end if;
  if new.university_id is not null then
    select u.name into new.university from public.universities u where u.id = new.university_id;
  end if;
  new.university := left(new.university, 160);

  if new.language is null then
    new.language := public.detect_language(
      coalesce(new.title, '') || ' ' || coalesce(new.description, '') || ' ' || left(coalesce(new.extracted_text, ''), 20000));
  end if;
  return new;
end;
$$;

-- Replaces materials_default_university (add_material_university.sql), which only did the last-but-one step.
drop trigger if exists materials_default_university on public.materials;
drop function if exists public.materials_default_university();
drop trigger if exists materials_fill_details on public.materials;
create trigger materials_fill_details
  before insert or update on public.materials
  for each row execute function public.materials_fill_details();

-- An admin renaming a university or course updates the materials that show it.
create or replace function public.universities_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    update public.materials set university_id = university_id where university_id = new.id;
    update public.profiles set university_id = university_id where university_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists universities_after_update on public.universities;
create trigger universities_after_update
  after update on public.universities
  for each row execute function public.universities_after_update();

create or replace function public.courses_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.code, new.name, new.name_ko, new.university_id) is distinct from (old.code, old.name, old.name_ko, old.university_id) then
    update public.materials set course_id = course_id where course_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists courses_after_update on public.courses;
create trigger courses_after_update
  after update on public.courses
  for each row execute function public.courses_after_update();


-- -----------------------------------------------------------------------------
-- 5. Profiles: the university as a link too.
-- -----------------------------------------------------------------------------
alter table public.profiles add column if not exists university_id uuid references public.universities (id) on delete set null;

grant select (university_id) on table public.profiles to anon, authenticated;
grant update (university_id) on table public.profiles to authenticated;

-- "university" shows the linked university's English name; a name typed as text
-- (older app versions) is linked when it's in the list.
create or replace function public.profiles_fill_university()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.university is distinct from old.university
     and new.university_id is not distinct from old.university_id then
    new.university_id := null;
  end if;
  if new.university_id is null then
    new.university := left(public.tidy_text(new.university), 160);
    if new.university is not null then
      new.university_id := public.find_university(new.university);
    end if;
  end if;
  if new.university_id is not null then
    select u.name into new.university from public.universities u where u.id = new.university_id;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_fill_university on public.profiles;
create trigger profiles_fill_university
  before insert or update on public.profiles
  for each row execute function public.profiles_fill_university();

-- Sign-up: the university picked from the list (university_id), or a name that
-- isn't listed yet (university), which is added as an unverified university.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uni_name text := left(public.tidy_text(meta ->> 'university'), 160);
  uni_id uuid;
begin
  if (meta ->> 'university_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select u.id into uni_id from public.universities u where u.id = (meta ->> 'university_id')::uuid;
  end if;
  if uni_id is null and char_length(uni_name) >= 2 then
    uni_id := public.find_university(uni_name);
    if uni_id is null then
      insert into public.universities (name, created_by) values (uni_name, new.id)
      on conflict do nothing
      returning id into uni_id;
      uni_id := coalesce(uni_id, public.find_university(uni_name));
    end if;
  end if;

  insert into public.profiles (id, full_name, role, university, university_id)
  values (
    new.id,
    left(coalesce(
      nullif(trim(meta ->> 'full_name'), ''),
      nullif(trim(meta ->> 'name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 120),
    case when meta ->> 'role' = 'professor' then 'professor' else 'student' end,
    uni_name,
    uni_id
  )
  on conflict (id) do nothing;
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- 6. "My courses": each user's saved courses, private to them.
-- -----------------------------------------------------------------------------
create table if not exists public.profile_courses (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id   uuid not null references public.courses (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, course_id)
);

create index if not exists profile_courses_course_idx on public.profile_courses (course_id);

create or replace function public.profile_courses_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.profile_courses p where p.user_id = new.user_id) >= 50 then
    raise exception 'You can save at most 50 courses.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists profile_courses_check on public.profile_courses;
create trigger profile_courses_check
  before insert on public.profile_courses
  for each row execute function public.profile_courses_check();

alter table public.profile_courses enable row level security;

drop policy if exists "Own courses: read" on public.profile_courses;
create policy "Own courses: read" on public.profile_courses for select
  to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Own courses: add" on public.profile_courses;
create policy "Own courses: add" on public.profile_courses for insert
  to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "Own courses: remove" on public.profile_courses;
create policy "Own courses: remove" on public.profile_courses for delete
  to authenticated using (user_id = (select auth.uid()));

revoke all on table public.profile_courses from anon, authenticated;
grant select, delete on table public.profile_courses to authenticated;
grant insert (course_id) on table public.profile_courses to authenticated;


-- -----------------------------------------------------------------------------
-- 7. Search: suggestions while typing. They run with the caller's rights, so
--    counts and professor names only come from materials the caller can see.
-- -----------------------------------------------------------------------------
-- The words of a query, each as a key: "고려대 세종" → {고려대, 세종}.
create or replace function public.query_words(value text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(k), '{}'::text[])
  from (select public.text_key(w) as k from unnest(string_to_array(public.text_words($1), ' ')) as w) words
  where k is not null;
$$;

-- Universities matching a query (Korean or English name, short or former name),
-- best first; an empty query lists those with the most materials. Ranks: the
-- whole query is a name (50), starts one (40), is inside one (30); every word of
-- it is (20, any order: "고려대 세종"); or it's close to the English name (10, typos).
create or replace function public.search_universities(p_query text default '', p_limit int default 8)
returns table (id uuid, name text, name_ko text, verified boolean, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select public.text_key(p_query) as k, public.text_words(p_query) as w, public.query_words(p_query) as words
  ),
  ranked as (
    select u.id, u.name, u.name_ko, u.verified,
           case
             when i.k is null then 0
             when strpos(u.search_keys, '|' || i.k || '|') > 0 then 50
             when strpos(u.search_keys, '|' || i.k) > 0 then 40
             when strpos(u.search_keys, i.k) > 0 then 30
             when cardinality(i.words) > 1
                  and not exists (select 1 from unnest(i.words) as x where strpos(u.search_keys, x) = 0) then 20
             when char_length(i.k) >= 4
                  and extensions.word_similarity(i.w, public.text_words(u.name)) >= 0.5 then 10
           end as rank
    from public.universities u cross join input i
  )
  select r.id, r.name, r.name_ko, r.verified,
         (select count(*)::int from public.materials m
          where m.university_id = r.id and m.visibility = 'public' and m.moderation_status = 'active') as materials
  from ranked r
  where r.rank is not null
  order by r.rank desc, materials desc, r.verified desc, char_length(r.name), r.name
  limit least(greatest(coalesce(p_limit, 8), 1), 50);
$$;

-- Courses at a university matching a query (code, English or Korean name), best
-- first; an empty query lists those with the most materials. Ranks as for
-- universities, with a code match first ("CS201 data" matches by its words).
create or replace function public.search_courses(p_university uuid, p_query text default '', p_limit int default 10)
returns table (id uuid, university_id uuid, code text, name text, name_ko text, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select public.text_key(p_query) as k, public.text_words(p_query) as w, public.query_words(p_query) as words
  ),
  ranked as (
    select c.id, c.university_id, c.code, c.name, c.name_ko,
           case
             when i.k is null then 0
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
    from public.courses c cross join input i
    where c.university_id = p_university
  )
  select r.id, r.university_id, r.code, r.name, r.name_ko,
         (select count(*)::int from public.materials m
          where m.course_id = r.id and m.visibility = 'public' and m.moderation_status = 'active') as materials
  from ranked r
  where r.rank is not null
  order by r.rank desc, materials desc, r.code nulls last, r.name
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

-- Professor names already used on a course's materials, most used first: one
-- spelling per person, the most used (on a tie, one with capitals: "Lee Test"
-- rather than "lee test", whatever the database's collation).
create or replace function public.course_professors(p_course uuid)
returns table (name text, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with spellings as (
    select m.professor_key as key, m.professor_name as name, count(*)::int as uses
    from public.materials m
    where m.course_id = p_course and m.professor_key is not null
    group by m.professor_key, m.professor_name
  ),
  people as (
    select distinct on (s.key) s.name, (sum(s.uses) over (partition by s.key))::int as materials
    from spellings s
    order by s.key, s.uses desc, (s.name <> lower(s.name)) desc, s.name collate "C"
  )
  select p.name, p.materials from people p order by p.materials desc, p.name limit 50;
$$;

revoke all on function public.search_universities(text, int) from public;
revoke all on function public.search_courses(uuid, text, int) from public;
revoke all on function public.course_professors(uuid) from public;
grant execute on function public.search_universities(text, int) to anon, authenticated;
grant execute on function public.search_courses(uuid, text, int) to anon, authenticated;
grant execute on function public.course_professors(uuid) to anon, authenticated;


-- -----------------------------------------------------------------------------
-- 8. Existing data: link university names to the list (a name that isn't in it
--    is added as an unverified university), and detect each material's language.
-- -----------------------------------------------------------------------------
insert into public.universities (name, created_by)
select distinct on (public.text_key(t.name)) t.name, null::uuid
from (
  select public.tidy_text(p.university) as name from public.profiles p where p.university_id is null
  union all
  select public.tidy_text(m.university) from public.materials m where m.university_id is null
) t
where char_length(t.name) between 2 and 160 and public.find_university(t.name) is null
on conflict do nothing;

update public.profiles p
set university_id = public.find_university(p.university)
where p.university_id is null and p.university is not null;

update public.materials m
set university_id = public.find_university(m.university)
where m.university_id is null and m.university is not null;

update public.materials m
set language = public.detect_language(
  coalesce(m.title, '') || ' ' || coalesce(m.description, '') || ' ' || left(coalesce(m.extracted_text, ''), 20000))
where m.language is null;

notify pgrst, 'reload schema';

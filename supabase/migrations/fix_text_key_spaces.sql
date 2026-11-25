-- =============================================================================
-- Migration: names and searches treat every kind of space alike.
-- Run AFTER add_browse_search.sql. Supabase → SQL Editor → New query → paste
-- this whole file → Run. Safe to run more than once.
--
-- Postgres's \s doesn't include the no-break space (U+00A0, common in text
-- pasted from web pages), U+2007, U+202F or U+FEFF, but the app's own matching
-- (lib/courses.ts) does. "Kim Minsu" typed with a no-break space therefore got
-- a different professor key, so the Professor filter missed it, and two course
-- names differing only by such a space weren't caught as duplicates. Every
-- Unicode space now counts as a space; keys already stored are brought up to date.
-- =============================================================================

do $check$
begin
  if to_regprocedure('public.material_search_key(text, text, text, text)') is null then
    raise exception 'Run supabase/migrations/add_browse_search.sql first, then this file again.';
  end if;
end;
$check$;

-- Spaces tidied: "  Data   Structures " → "Data Structures", any kind of space. Empty → null.
create or replace function public.tidy_text(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(normalize(coalesce($1, ''), nfc),
                '[\s   -     　﻿]+', ' ', 'g'),
                E' \t\n\r 　﻿'), '');
$$;

-- For comparing: lower case, without spaces (of any kind) or punctuation. Same
-- characters as textKey() in lib/courses.ts.
create or replace function public.text_key(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(regexp_replace(lower(normalize(coalesce($1, ''), nfc)),
                '[\s   -     　﻿!"$%&''()*,./:;<=>?@\[\]\\^_`{|}~·・‧’‘“”„‟‹›«»「」『』〈〉《》〔〕【】〖〗（）［］｛｝＜＞、。，．：；！？／＼～…‥•′″ㆍ‐‑‒–—―-]+', '', 'g'), '');
$$;

-- For typo-tolerant (trigram) matching: lower case, spaces and punctuation as single spaces.
create or replace function public.text_words(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(lower(normalize(coalesce($1, ''), nfc)),
                '[\s   -     　﻿!"$%&''()*,./:;<=>?@\[\]\\^_`{|}~·・‧’‘“”„‟‹›«»「」『』〈〉《》〔〕【】〖〗（）［］｛｝＜＞、。，．：；！？／＼～…‥•′″ㆍ‐‑‒–—―-]+', ' ', 'g')), '');
$$;

-- Bring stored keys up to date (only rows whose key changes).
update public.universities set name = name
where name_key is distinct from public.text_key(name) or name_ko_key is distinct from public.text_key(name_ko)
   or search_keys is distinct from public.university_keys(name, name_ko, aliases);
update public.courses set code = code, name = name
where code_key is distinct from public.text_key(code) or name_key is distinct from public.text_key(name)
   or name_ko_key is distinct from public.text_key(name_ko);
update public.materials set title = title
where professor_key is distinct from public.text_key(professor_name)
   or search_key is distinct from public.material_search_key(title, course, professor_name, description);

notify pgrst, 'reload schema';

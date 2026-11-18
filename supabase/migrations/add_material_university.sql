-- =============================================================================
-- Migration: each material has its own university (for the University filter).
-- Run AFTER add_moderation.sql. Supabase → SQL Editor → New query → paste this
-- whole file → Run. Safe to run more than once.
--
-- The university used to live only on the uploader's profile. Storing it on the
-- material keeps the filter right when people change university later, and lets
-- an uploader set another university for a single material.
-- =============================================================================

do $check$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'materials' and column_name = 'moderation_status') then
    raise exception 'Run supabase/migrations/add_moderation.sql first, then this file again.';
  end if;
end;
$check$;

-- 1. The column, filled in for existing materials from their uploader's profile.
alter table public.materials add column if not exists university text;

do $constraint$
begin
  if not exists (select 1 from pg_constraint where conname = 'materials_university_check') then
    alter table public.materials
      add constraint materials_university_check check (university is null or char_length(university) between 1 and 160);
  end if;
end;
$constraint$;

update public.materials m
set university = left(nullif(btrim(regexp_replace(p.university, '\s+', ' ', 'g')), ''), 160)
from public.profiles p
where p.id = m.uploader_id
  and m.university is null
  and nullif(btrim(p.university), '') is not null;

-- 2. Uploaders may set it when uploading and change it later (column rights from add_moderation.sql).
grant insert (university) on table public.materials to authenticated;
grant update (university) on table public.materials to authenticated;

-- A material saved without a university gets its uploader's (e.g. from an older app version).
create or replace function public.materials_default_university()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.university := nullif(btrim(regexp_replace(coalesce(new.university, ''), '\s+', ' ', 'g')), '');
  if new.university is null then
    select left(nullif(btrim(regexp_replace(p.university, '\s+', ' ', 'g')), ''), 160)
      into new.university
      from public.profiles p
     where p.id = new.uploader_id;
  end if;
  return new;
end;
$$;

drop trigger if exists materials_default_university on public.materials;
create trigger materials_default_university
  before insert on public.materials
  for each row execute function public.materials_default_university();

-- 3. Universities for the filter and for the suggestions while typing.
--    scope 'public': universities of public, active materials (Browse, Books);
--    scope 'mine':   universities of the caller's own materials (My uploads).
--    Names people entered on their profiles are included with 0 materials, as
--    suggestions. Runs with the caller's rights, so nothing private is counted
--    for anyone else. Variants that differ only in case are merged.
create or replace function public.known_universities(scope text default 'public')
returns table (name text, materials int)
language sql
stable
security invoker
set search_path = ''
as $$
  with names as (
    select m.university as name, 1 as n
    from public.materials m
    where m.university is not null
      and case
            when scope = 'mine' then m.uploader_id = (select auth.uid())
            else m.visibility = 'public' and m.moderation_status = 'active'
          end
    union all
    select btrim(p.university), 0
    from public.profiles p
    where nullif(btrim(p.university), '') is not null
  ),
  grouped as (
    select lower(name) as key, name, sum(n)::int as n, count(*) as uses
    from names
    group by lower(name), name
  )
  -- One row per name (ignoring case), spelled the way most people spell it.
  select distinct on (key) name, (sum(n) over (partition by key))::int as materials
  from grouped
  order by key, uses desc, name;
$$;

revoke all on function public.known_universities(text) from public;
grant execute on function public.known_universities(text) to anon, authenticated;

notify pgrst, 'reload schema';

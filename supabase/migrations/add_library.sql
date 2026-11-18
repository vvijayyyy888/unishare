-- =============================================================================
-- Migration: a personal Library. Each signed-in user can save materials (their
-- own uploads or anyone else's they can see) and organise them in folders, with
-- one level of subfolders. Saving stores a reference, never a copy.
-- Run AFTER add_moderation.sql. Supabase → SQL Editor → New query → paste this
-- whole file → Run. Safe to run more than once.
--
-- Everything is private to its owner (Row Level Security). A saved material
-- that later becomes private, hidden or removed is simply not readable any
-- more: the Library shows it as "no longer available", never its content.
-- =============================================================================

do $check$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'materials' and column_name = 'moderation_status') then
    raise exception 'Run supabase/migrations/add_moderation.sql first, then this file again.';
  end if;
end;
$check$;


-- -----------------------------------------------------------------------------
-- 1. Folders: top-level folders and one level of subfolders.
-- -----------------------------------------------------------------------------
create table if not exists public.library_folders (
  id          uuid primary key default gen_random_uuid(),
  -- Always the signed-in user (clients can't set it).
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Deleting a folder deletes its subfolders; the materials in them stay saved, outside any folder.
  parent_id   uuid references public.library_folders (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  created_at  timestamptz not null default now()
);

create index if not exists library_folders_owner_idx on public.library_folders (owner_id, parent_id);
-- No two folders with the same name (ignoring case) in the same place.
create unique index if not exists library_folders_unique_name
  on public.library_folders (owner_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

-- Tidy the name, keep folders one level deep, and cap the number of folders.
create or replace function public.library_folders_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g'));
  if new.name = '' then
    raise exception 'Give the folder a name.' using errcode = '23514';
  end if;
  if new.parent_id is not null then
    if new.parent_id = new.id then
      raise exception 'A folder can''t be inside itself.' using errcode = '23514';
    end if;
    if not exists (
      select 1 from public.library_folders p
      where p.id = new.parent_id and p.owner_id = new.owner_id and p.parent_id is null
    ) then
      raise exception 'Subfolders can only go one level deep.' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' and exists (select 1 from public.library_folders c where c.parent_id = new.id) then
      raise exception 'A folder that has subfolders can''t become a subfolder.' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.library_folders f where f.owner_id = new.owner_id) >= 200 then
    raise exception 'You can have at most 200 folders.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists library_folders_check on public.library_folders;
create trigger library_folders_check
  before insert or update on public.library_folders
  for each row execute function public.library_folders_check();

alter table public.library_folders enable row level security;

drop policy if exists "Own folders: read" on public.library_folders;
create policy "Own folders: read" on public.library_folders for select
  to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "Own folders: create" on public.library_folders;
create policy "Own folders: create" on public.library_folders for insert
  to authenticated with check (owner_id = (select auth.uid()));

drop policy if exists "Own folders: change" on public.library_folders;
create policy "Own folders: change" on public.library_folders for update
  to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

drop policy if exists "Own folders: delete" on public.library_folders;
create policy "Own folders: delete" on public.library_folders for delete
  to authenticated using (owner_id = (select auth.uid()));

revoke all on table public.library_folders from anon, authenticated;
grant select, delete on table public.library_folders to authenticated;
grant insert (name, parent_id) on table public.library_folders to authenticated;
grant update (name, parent_id) on table public.library_folders to authenticated;


-- -----------------------------------------------------------------------------
-- 2. Saved materials: one row per user and material, in a folder or in none.
-- -----------------------------------------------------------------------------
create table if not exists public.library_items (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  material_id  uuid not null references public.materials (id) on delete cascade,
  -- Null: saved, but not in a folder. A deleted folder leaves its materials saved here.
  folder_id    uuid references public.library_folders (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (owner_id, material_id)
);

create index if not exists library_items_owner_folder_idx on public.library_items (owner_id, folder_id);
create index if not exists library_items_material_idx on public.library_items (material_id);

-- Cap the number of saved materials per person.
create or replace function public.library_items_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.library_items i where i.owner_id = new.owner_id) >= 2000 then
    raise exception 'Your Library is full (2000 materials). Remove some first.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists library_items_check on public.library_items;
create trigger library_items_check
  before insert on public.library_items
  for each row execute function public.library_items_check();

alter table public.library_items enable row level security;

drop policy if exists "Own saved materials: read" on public.library_items;
create policy "Own saved materials: read" on public.library_items for select
  to authenticated using (owner_id = (select auth.uid()));

-- Saving: only materials the user can see (the materials policies apply inside
-- EXISTS), and only into their own folders.
drop policy if exists "Own saved materials: save" on public.library_items;
create policy "Own saved materials: save" on public.library_items for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.materials m where m.id = material_id)
    and (folder_id is null
         or exists (select 1 from public.library_folders f where f.id = folder_id and f.owner_id = (select auth.uid())))
  );

drop policy if exists "Own saved materials: move" on public.library_items;
create policy "Own saved materials: move" on public.library_items for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (folder_id is null
         or exists (select 1 from public.library_folders f where f.id = folder_id and f.owner_id = (select auth.uid())))
  );

drop policy if exists "Own saved materials: remove" on public.library_items;
create policy "Own saved materials: remove" on public.library_items for delete
  to authenticated using (owner_id = (select auth.uid()));

revoke all on table public.library_items from anon, authenticated;
grant select, delete on table public.library_items to authenticated;
grant insert (material_id, folder_id) on table public.library_items to authenticated;
grant update (folder_id) on table public.library_items to authenticated;

notify pgrst, 'reload schema';

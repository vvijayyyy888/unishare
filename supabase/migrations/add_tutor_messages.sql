-- =============================================================================
-- Migration: AI Tutor chat history.
-- Run AFTER add_settings_feedback.sql (it needs the materials table from
-- schema.sql). Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run more than once.
--
-- • tutor_messages: what a student and the AI Tutor said about one material,
--   one row per message, so the chat is still there when they come back.
--   Row level security is on and every rule is "your own rows":
--     - read:   only your own messages (not even admins read them)
--     - add:    only in your own name, for a material you can see, with
--               role 'user' or 'assistant' (a student's message is at most
--               2,000 characters, an answer at most 20,000)
--     - delete: only your own ("New chat" in the Tutor)
--     - change: nobody (messages are never edited)
--   The columns id and created_at are always filled in by the database.
-- • Deleting the account or the material deletes its messages too (cascade),
--   so delete_account_data() needs no change.
--
-- Undo: the commented block at the end of this file.
-- =============================================================================

do $check$
begin
  if to_regclass('public.materials') is null then
    raise exception 'Run schema.sql and the earlier migrations first, then this file again.';
  end if;
end;
$check$;


create table if not exists public.tutor_messages (
  -- An identity number: messages added in one statement keep their order, and the Tutor can name one to replace.
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  material_id  uuid not null references public.materials (id) on delete cascade,
  role         text not null check (role in ('user', 'assistant')),
  content      text not null,
  created_at   timestamptz not null default clock_timestamp(),
  constraint tutor_messages_content_length check (
    char_length(content) between 1 and 20000
    and (role <> 'user' or char_length(content) <= 2000)
  )
);

-- The Tutor opens with "the last messages of this user for this material".
create index if not exists tutor_messages_user_material_created_idx
  on public.tutor_messages (user_id, material_id, created_at);

alter table public.tutor_messages enable row level security;

drop policy if exists "Own tutor messages: read" on public.tutor_messages;
create policy "Own tutor messages: read"
  on public.tutor_messages for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Adding: in your own name, for a material you can see (the materials policies apply
-- inside EXISTS, so removed, hidden and other people's private materials don't count).
drop policy if exists "Own tutor messages: add" on public.tutor_messages;
create policy "Own tutor messages: add"
  on public.tutor_messages for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.materials m where m.id = material_id)
  );

drop policy if exists "Own tutor messages: delete" on public.tutor_messages;
create policy "Own tutor messages: delete"
  on public.tutor_messages for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Signed-in users: read and delete their own, and add rows with only these columns
-- (id and created_at are the database's). No update. Logged-out visitors: nothing.
revoke all on table public.tutor_messages from public, anon, authenticated;
grant select, delete on table public.tutor_messages to authenticated;
grant insert (user_id, material_id, role, content) on table public.tutor_messages to authenticated;
grant all on table public.tutor_messages to service_role;

notify pgrst, 'reload schema';


-- =============================================================================
-- Undo (deletes everyone's saved Tutor chats):
--
-- drop table if exists public.tutor_messages;
-- notify pgrst, 'reload schema';
-- =============================================================================

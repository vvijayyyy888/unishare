-- Undoes supabase/migrations/add_tutor_retrieval.sql. Supabase → SQL Editor.
-- This DELETES all chunks and embeddings (they can be rebuilt with the backfill)
-- and the page citations saved with earlier tutor answers. Materials, files and
-- chats are not touched. The tutor then sends the full text again, as before.

drop trigger if exists materials_text_changed on public.materials;
drop trigger if exists material_files_text_changed on public.material_files;
drop function if exists public.material_text_changed();
drop function if exists public.match_material_chunks;
drop function if exists public.claim_material_index;
drop function if exists public.claim_embeddings;
drop table if exists public.material_chunks;
drop table if exists public.material_index;
drop table if exists public.embedding_usage;
delete from public.app_settings where key = 'embedding_daily_limit';
alter table public.tutor_messages drop column if exists citations;

-- The vector extension stays (it does no harm and other features may use it).
-- To remove it as well, if nothing else uses it:  drop extension vector;

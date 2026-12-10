-- Undoes supabase/migrations/add_browse_semantic.sql: drops the material embeddings and the search function.
-- Browse goes back to keyword search only; materials, accounts and the tutor's search are not touched.
-- Supabase → SQL Editor → New query. If you also undo add_tutor_retrieval.sql, run this file first.

drop function if exists public.search_materials_semantic;
drop function if exists public.semantic_min_similarity;
drop table if exists public.material_embeddings;
delete from public.app_settings where key = 'semantic_min_similarity_percent';

notify pgrst, 'reload schema';

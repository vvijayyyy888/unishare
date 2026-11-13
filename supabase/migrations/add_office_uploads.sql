-- =============================================================================
-- Migration: allow Word (.docx) and PowerPoint (.pptx) uploads.
-- Run in Supabase → SQL Editor → New query. Safe to run more than once.
-- =============================================================================

update storage.buckets
set allowed_mime_types = array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/markdown'
]
where id = 'documents';

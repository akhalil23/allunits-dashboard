-- Rollback for healthcare/candidate/database/02_hc_official_publications.sql.
-- CANDIDATE, NOT APPLIED.
-- Removes the official publications receiver tables, policies and function cleanly.

DROP FUNCTION IF EXISTS public.hc_receive_official_publication(text, text, integer, text, text, timestamptz, text, text, jsonb, text);
DROP TABLE IF EXISTS public.hc_publication_receipts CASCADE;
DROP TABLE IF EXISTS public.hc_official_publications CASCADE;
DROP TABLE IF EXISTS public.hc_integration_settings CASCADE;
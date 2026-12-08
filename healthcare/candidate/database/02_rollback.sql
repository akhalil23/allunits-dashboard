-- Pre-use rollback only (tables applied 8 Dec 2026; also remove the healthcare-receiver function first). After acceptance, retain history and disable the reader or correct forward.
BEGIN;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.hc_official_publications) THEN RAISE EXCEPTION 'Publications exist; correct forward, never delete history'; END IF; END $$;
DROP FUNCTION public.hc_receive_official_publication(jsonb,text);
DROP FUNCTION public.hc_set_official_mode(boolean,text,text,text);
DROP TABLE public.hc_publication_receipts;
DROP TABLE public.hc_official_publications;
DROP TABLE public.hc_integration_settings;
DROP FUNCTION public.hc_publication_immutable();
COMMIT;

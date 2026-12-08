-- APPLIED 8 Dec 2026 as migration 0006 (owner authorization). Mirror of the applied file; do not re-run.
-- Platform default privileges left TRUNCATE/REFERENCES/TRIGGER (and anon SELECT) on the three integration tables.
-- Row triggers do not fire on TRUNCATE, so history is immutable only once that privilege is gone.
REVOKE ALL ON public.hc_official_publications, public.hc_publication_receipts, public.hc_integration_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.hc_official_publications, public.hc_publication_receipts, public.hc_integration_settings TO authenticated, service_role;
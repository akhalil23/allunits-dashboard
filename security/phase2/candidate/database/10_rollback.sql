-- Removes the Phase 2 access foundation. Valid only while enforcement is 'legacy' (grants decide nothing).
-- After several grants per account are active in production this script must NOT be used; correct forward.
DO $$ BEGIN
  IF coalesce((SELECT value #>> '{}' FROM public.access_settings WHERE key = 'enforcement'), 'legacy') <> 'legacy' THEN
    RAISE EXCEPTION 'rollback refused: grants are enforcing access'; END IF; END $$;
DROP TABLE IF EXISTS public.access_review_items, public.access_reviews, public.access_pending_grants, public.access_audit,
  public.access_account_state, public.access_grants, public.access_settings, public.access_scope_types,
  public.access_role_capabilities, public.access_roles, public.access_capabilities CASCADE;
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'access\_%' LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', f.sig); END LOOP; END $$;

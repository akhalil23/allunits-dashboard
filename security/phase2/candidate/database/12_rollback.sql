-- Returns to the single-role model: restores, exactly, the rules saved by script 12 and removes its bridge.
-- Grants, audit and the catalogue stay in place (enforcement goes back to 'legacy'; 10_rollback.sql removes them).
-- Before using it after several grants per account were given, read the migration strategy: access given only
-- through grants is lost, and user_roles has not followed changes made in the Access Management Center.
DO $$ DECLARE p record; BEGIN
  IF coalesce((SELECT value #>> '{}' FROM public.access_settings WHERE key = 'enforcement'), '') <> 'entitlements' THEN
    RAISE EXCEPTION 'rollback refused: enforcement is not "entitlements"'; END IF;
  FOR p IN SELECT pp.schemaname, pp.tablename, pp.policyname FROM pg_policies pp
            WHERE ((pp.schemaname = 'public' AND pp.tablename NOT LIKE 'access\_%') OR (pp.schemaname = 'storage' AND pp.tablename = 'objects'))
              AND (pp.qual LIKE '%access_self_%' OR pp.with_check LIKE '%access_self_%') AND pp.policyname <> ALL (ARRAY(SELECT policy_name FROM public.access_cutover_saved_policies)) LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
  FOR p IN SELECT * FROM public.access_cutover_saved_policies LOOP
    EXECUTE format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s', p.policy_name, p.schema_name, p.table_name, p.permissive, p.cmd,
      (SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ') FROM unnest(p.roles) r),
      CASE WHEN p.qual IS NOT NULL THEN ' USING (' || p.qual || ')' ELSE '' END,
      CASE WHEN p.with_check IS NOT NULL THEN ' WITH CHECK (' || p.with_check || ')' ELSE '' END);
  END LOOP;
END $$;
DROP TRIGGER access_bridge_legacy_role ON public.user_roles;
DROP TRIGGER access_close_deleted_account ON public.profiles;
DROP FUNCTION public.access_bridge_legacy_role(), public.access_close_deleted_account(), public.access_internal_sync_legacy(uuid);
DROP TABLE public.access_cutover_saved_policies;
UPDATE public.access_settings SET value = '"legacy"', updated_at = now() WHERE key = 'enforcement';
INSERT INTO public.access_audit (action, workspace, detail) VALUES ('enforcement_changed', 'platform', jsonb_build_object('to', 'legacy'));

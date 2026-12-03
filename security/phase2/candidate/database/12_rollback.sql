-- Returns to the single-role model: restores, exactly, the rules saved by script 12 and removes its bridge.
-- Grants, audit and the catalogue stay in place (enforcement goes back to 'legacy'; 10_rollback.sql removes them).
--
-- This script is the rollback for the period BEFORE several grants per account are switched on. It refuses to run
-- when the single-role model could not express what the grants say today, because running it would then silently
-- take access away from legitimate holders of several grants, or give access back to accounts it was removed from:
--   * the switch "several grants per account" is on, or
--   * any account's open grants do not equal its one legacy role (several grants, a grant without a legacy role,
--     another role or unit, a grant with an end date), or
--   * any account that the single-role model would let in holds no open grant or is suspended.
-- After that point the way back is forward: capabilities keep deciding, the previous function versions are
-- redeployed and wrong grants are revoked in the Access Management Center (see the migration and rollback runbook).
DO $$ DECLARE multi integer; other integer; regain integer; BEGIN
  IF coalesce((SELECT value #>> '{}' FROM public.access_settings WHERE key = 'enforcement'), '') <> 'entitlements' THEN
    RAISE EXCEPTION 'rollback refused: enforcement is not "entitlements"'; END IF;
  IF public.access_internal_setting('multi_grant_enabled') THEN
    RAISE EXCEPTION 'rollback refused: several grants per account are switched on; the single-role model cannot hold them (roll forward instead)'; END IF;
  WITH open AS (SELECT g.user_id, g.role_code, g.scope_type, g.scope_id, g.valid_until FROM public.access_grants g
                 WHERE g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())),
  held AS (SELECT o.user_id, count(*) AS n, bool_or(o.valid_until IS NOT NULL) AS timed, min(o.scope_id) FILTER (WHERE o.scope_type = 'unit') AS unit_id,
                  public.access_legacy_role(o.user_id) AS as_role FROM open o GROUP BY o.user_id),
  legacy AS (SELECT ur.user_id, count(*) AS n, min(ur.role::text) AS role, min(ur.unit_id) AS unit_id, bool_and(ur.is_active) AS active FROM public.user_roles ur GROUP BY ur.user_id),
  cmp AS (SELECT coalesce(h.user_id, l.user_id) AS user_id, h.n AS grants, h.timed, h.as_role, h.unit_id AS grant_unit, l.n AS roles, l.role, l.unit_id, l.active,
                 coalesce((SELECT s.suspended FROM public.access_account_state s WHERE s.user_id = coalesce(h.user_id, l.user_id)), false) AS suspended
            FROM held h FULL JOIN legacy l ON l.user_id = h.user_id)
  SELECT count(*) FILTER (WHERE grants > 0 AND as_role IS NULL),
         count(*) FILTER (WHERE grants > 0 AND as_role IS NOT NULL AND (timed OR roles IS DISTINCT FROM 1 OR role IS DISTINCT FROM as_role
                                 OR (as_role = 'unit_user' AND grant_unit IS DISTINCT FROM unit_id) OR suspended IS DISTINCT FROM NOT active)),
         count(*) FILTER (WHERE coalesce(grants, 0) = 0 AND roles = 1 AND active
                                 AND NOT (role = 'unit_user' AND NOT EXISTS (SELECT 1 FROM public.snapshot_unit_registry r WHERE r.unit_id = cmp.unit_id AND r.is_active)))
    INTO multi, other, regain FROM cmp;
  IF multi + other + regain > 0 THEN
    RAISE EXCEPTION 'rollback refused: % account(s) hold grants no single role expresses, % differ from their legacy role, % would regain access that was removed. Reconcile them first or roll forward.', multi, other, regain;
  END IF;
END $$;
DO $$ DECLARE p record; BEGIN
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

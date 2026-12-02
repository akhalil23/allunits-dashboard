-- SP Hub 2.0 Phase 2, script 12: cut-over — capabilities decide access (NOT applied to production; needs separate approval).
-- After scripts 04, 10 and 11 and a clean shadow report. Every database rule that asked "which role?" now asks
-- "which capability?". The rules it replaces are saved first, so 12_rollback.sql restores them exactly.
-- Permissions are unchanged for every regular account; the only accounts that lose access are the two irregular
-- kinds that receive no grant at migration (two roles, or a unit account without a registered unit).

DO $$ BEGIN
  IF coalesce((SELECT value #>> '{}' FROM public.access_settings WHERE key = 'enforcement'), '') <> 'legacy' THEN
    RAISE EXCEPTION 'cut-over refused: enforcement is not "legacy"'; END IF;
  IF EXISTS (SELECT 1 FROM public.access_shadow_report() r JOIN public.access_grants g ON g.user_id = r.user_id AND g.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'cut-over refused: the shadow report shows a difference for an account that holds grants'; END IF;
END $$;

-- 1. Save the rules being replaced, with fully qualified expressions ------------------------------------
CREATE TABLE public.access_cutover_saved_policies (
  schema_name text NOT NULL, table_name text NOT NULL, policy_name text NOT NULL, permissive text NOT NULL, cmd text NOT NULL,
  roles text[] NOT NULL, qual text, with_check text, saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (schema_name, table_name, policy_name)
);
REVOKE ALL ON public.access_cutover_saved_policies FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.access_cutover_saved_policies ENABLE ROW LEVEL SECURITY;

CREATE TEMP TABLE zz_replaced (schema_name text, table_name text, policy_name text) ON COMMIT DROP;
INSERT INTO zz_replaced VALUES
 ('public','contact_requests','Admins can delete contact requests'), ('public','contact_requests','Admins can read contact requests'), ('public','contact_requests','Admins can update contact requests'),
 ('public','monthly_budget_snapshots','Admins can read budget snapshots'), ('public','monthly_refresh_attempts','Admins can read refresh attempts'),
 ('public','monthly_refresh_state','Admins can read refresh state'), ('public','monthly_snapshot_publications','Admins can read publications'),
 ('public','monthly_unit_snapshots','Admins can read unit snapshots'), ('public','snapshot_unit_registry','Admins can read unit registry'),
 ('public','profiles','Admins can manage profiles'), ('public','profiles','Admins can read all profiles'),
 ('public','reports','Admins can manage reports'), ('public','reports','Board members can read reports'), ('public','reports','Pillar champions can read reports'),
 ('public','reports','Unit users can read reports'), ('public','reports','University viewers can read all reports'),
 ('public','strategic_snapshots','Authenticated users can insert snapshots'), ('public','strategic_snapshots','Authorized roles can read strategic snapshots'),
 ('public','user_roles','Admins can manage roles'), ('public','user_roles','Admins can read all roles'),
 ('public','user_session_snapshots','Admins can view all session snapshots'),
 ('public','account_credentials','Admins can read credential states'), ('public','credential_events','Admins can read credential events'),
 ('storage','objects','Admins can delete report files'), ('storage','objects','Admins can update report files'),
 ('storage','objects','Admins can upload report files'), ('storage','objects','Authorized users can read report files');
INSERT INTO zz_replaced SELECT 'public', t, 'Healthcare admins can manage ' || t FROM unnest(ARRAY['hc_action_steps','hc_actions','hc_budget_years','hc_config','hc_goals','hc_import_batches','hc_kpis','hc_periods','hc_quarterly_updates','hc_validation_issues']) t;
INSERT INTO zz_replaced SELECT 'public', t, 'Healthcare users can read ' || t FROM unnest(ARRAY['hc_action_steps','hc_actions','hc_budget_years','hc_config','hc_goals','hc_import_batches','hc_kpis','hc_periods','hc_quarterly_updates','hc_validation_issues']) t;

DO $$ DECLARE unknown text; missing text; p record; sp text := current_setting('search_path'); BEGIN
  -- Rules this script keeps untouched: they are about the caller's own rows or the public contact form.
  CREATE TEMP TABLE zz_kept (table_name text, policy_name text) ON COMMIT DROP;
  INSERT INTO zz_kept VALUES ('contact_requests','Anyone can submit contact request'), ('profiles','Users can read own profile'), ('user_roles','Users can read own role'),
    ('user_session_snapshots','Credential gate for session snapshots'), ('user_session_snapshots','Users can create their own session snapshots'),
    ('user_session_snapshots','Users can delete their own session snapshots'), ('user_session_snapshots','Users can update their own session snapshots'),
    ('user_session_snapshots','Users can view their own session snapshots'), ('account_credentials','Users can read own credential state');
  -- A rule nobody listed is a rule nobody reviewed: stop rather than drop or keep it silently.
  SELECT string_agg(pp.tablename || ': ' || pp.policyname, '; ') INTO unknown FROM pg_policies pp
   WHERE ((pp.schemaname = 'public' AND pp.tablename NOT LIKE 'access\_%') OR (pp.schemaname = 'storage' AND pp.tablename = 'objects'))
     AND NOT EXISTS (SELECT 1 FROM zz_replaced r WHERE r.schema_name = pp.schemaname AND r.table_name = pp.tablename AND r.policy_name = pp.policyname)
     AND NOT EXISTS (SELECT 1 FROM zz_kept k WHERE pp.schemaname = 'public' AND k.table_name = pp.tablename AND k.policy_name = pp.policyname);
  IF unknown IS NOT NULL THEN RAISE EXCEPTION 'cut-over refused: rules not known to this script: %', unknown; END IF;
  SELECT string_agg(r.table_name || ': ' || r.policy_name, '; ') INTO missing FROM zz_replaced r
   WHERE NOT EXISTS (SELECT 1 FROM pg_policies pp WHERE r.schema_name = pp.schemaname AND r.table_name = pp.tablename AND r.policy_name = pp.policyname);
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'cut-over refused: expected rules are missing: %', missing; END IF;
  PERFORM set_config('search_path', '', true);   -- expressions are read back fully qualified
  INSERT INTO public.access_cutover_saved_policies (schema_name, table_name, policy_name, permissive, cmd, roles, qual, with_check)
  SELECT pp.schemaname, pp.tablename, pp.policyname, pp.permissive, pp.cmd, pp.roles::text[], pp.qual, pp.with_check
    FROM pg_policies pp JOIN zz_replaced r ON r.schema_name = pp.schemaname AND r.table_name = pp.tablename AND r.policy_name = pp.policyname;
  PERFORM set_config('search_path', sp, true);
  FOR p IN SELECT * FROM zz_replaced LOOP EXECUTE format('DROP POLICY %I ON %I.%I', p.policy_name, p.schema_name, p.table_name); END LOOP;
END $$;

-- 2. The rules, by capability ---------------------------------------------------------------------------
CREATE POLICY "Request managers read contact requests" ON public.contact_requests FOR SELECT TO authenticated USING ((SELECT public.access_self_can('platform.requests.manage')));
CREATE POLICY "Request managers update contact requests" ON public.contact_requests FOR UPDATE TO authenticated
  USING ((SELECT public.access_self_can('platform.requests.manage'))) WITH CHECK ((SELECT public.access_self_can('platform.requests.manage')));
CREATE POLICY "Request managers delete contact requests" ON public.contact_requests FOR DELETE TO authenticated USING ((SELECT public.access_self_can('platform.requests.manage')));

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['hc_action_steps','hc_actions','hc_budget_years','hc_config','hc_goals','hc_import_batches','hc_kpis','hc_periods','hc_quarterly_updates','hc_validation_issues'] LOOP
    EXECUTE format('CREATE POLICY "Healthcare data managers manage" ON public.%I FOR ALL TO authenticated USING ((SELECT public.access_self_can(''healthcare.data.manage''))) WITH CHECK ((SELECT public.access_self_can(''healthcare.data.manage'')))', t);
    EXECUTE format('CREATE POLICY "Healthcare data readers read" ON public.%I FOR SELECT TO authenticated USING ((SELECT public.access_self_can(''healthcare.data.read'')))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['monthly_budget_snapshots','monthly_refresh_attempts','monthly_refresh_state','monthly_snapshot_publications','monthly_unit_snapshots','snapshot_unit_registry'] LOOP
    EXECUTE format('CREATE POLICY "Synchronization monitors read" ON public.%I FOR SELECT TO authenticated USING ((SELECT public.access_self_can(''platform.sync.monitor'')))', t);
  END LOOP;
END $$;

CREATE POLICY "Account managers manage profiles" ON public.profiles FOR ALL TO authenticated
  USING ((SELECT public.access_self_can('platform.accounts.manage'))) WITH CHECK ((SELECT public.access_self_can('platform.accounts.manage')));
CREATE POLICY "Account managers manage legacy roles" ON public.user_roles FOR ALL TO authenticated
  USING ((SELECT public.access_self_can('platform.accounts.manage'))) WITH CHECK ((SELECT public.access_self_can('platform.accounts.manage')));
CREATE POLICY "Credential issuers read credential states" ON public.account_credentials FOR SELECT TO authenticated USING ((SELECT public.access_self_can('platform.credentials.issue')));
CREATE POLICY "Credential issuers read credential events" ON public.credential_events FOR SELECT TO authenticated USING ((SELECT public.access_self_can('platform.credentials.issue')));

-- Reports: University-wide and per-pillar reports for every reader; a per-unit report for a reader of that unit.
CREATE POLICY "Report managers manage reports" ON public.reports FOR ALL TO authenticated
  USING ((SELECT public.access_self_can('university.reports.manage'))) WITH CHECK ((SELECT public.access_self_can('university.reports.manage')));
CREATE POLICY "Report readers read reports" ON public.reports FOR SELECT TO authenticated USING (
  (scope IN ('university'::public.report_scope, 'per_pillar'::public.report_scope) AND (SELECT public.access_self_holds('university.reports.read')))
  OR (scope = 'per_unit'::public.report_scope AND public.access_self_can_scope('university.unit_reports.read', 'unit', unit_id)));

CREATE POLICY "Tracker capture" ON public.strategic_snapshots FOR INSERT TO authenticated
  WITH CHECK (captured_by = (SELECT auth.uid()) AND (SELECT public.access_self_can('university.tracker.capture')));
CREATE POLICY "Tracker readers read" ON public.strategic_snapshots FOR SELECT TO authenticated USING ((SELECT public.access_self_can('university.tracker.read')));
CREATE POLICY "Session reviewers read every saved session" ON public.user_session_snapshots FOR SELECT TO authenticated USING ((SELECT public.access_self_can('university.sessions.read_all')));

-- Report files follow the report they belong to.
CREATE POLICY "Report managers upload report files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'reports' AND (SELECT public.access_self_can('university.reports.manage')));
CREATE POLICY "Report managers update report files" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'reports' AND (SELECT public.access_self_can('university.reports.manage')));
CREATE POLICY "Report managers delete report files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'reports' AND (SELECT public.access_self_can('university.reports.manage')));
CREATE POLICY "Report readers read report files" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'reports' AND EXISTS (SELECT 1 FROM public.reports r WHERE r.file_path = objects.name AND (
    (SELECT public.access_self_can('university.reports.manage'))
    OR (r.scope IN ('university'::public.report_scope, 'per_pillar'::public.report_scope) AND (SELECT public.access_self_holds('university.reports.read')))
    OR (r.scope = 'per_unit'::public.report_scope AND public.access_self_can_scope('university.unit_reports.read', 'unit', r.unit_id)))));

-- 3. Bridge: the existing account administration screen keeps working --------------------------------------
-- It still writes the single role of an account. Each such change is carried into the grants (one way only;
-- grants are never written back). Grants given in the Access Management Center are left alone.
ALTER TABLE public.access_grants DROP CONSTRAINT access_grants_source_check;
ALTER TABLE public.access_grants ADD CONSTRAINT access_grants_source_check CHECK (source IN ('administrator', 'migration', 'legacy_panel'));

CREATE OR REPLACE FUNCTION public.access_audit_grant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE who uuid := nullif(current_setting('access.actor', true), '')::uuid;
BEGIN
  INSERT INTO public.access_audit (actor, action, workspace, target_user, grant_id, detail)
  SELECT who, CASE WHEN TG_OP = 'INSERT' THEN 'grant' ELSE 'revoke' END
              || CASE WHEN who IS NULL AND NEW.source = 'administrator' AND current_setting('access.bridge', true) IS DISTINCT FROM 'on' THEN '_outside_functions' ELSE '' END,
         r.workspace, NEW.user_id, NEW.id,
         jsonb_build_object('role', NEW.role_code, 'scope_type', NEW.scope_type, 'scope_id', NEW.scope_id, 'valid_until', NEW.valid_until,
                            'source', NEW.source, 'reason', coalesce(NEW.revoke_reason, NEW.reason))
    FROM public.access_roles r WHERE r.code = NEW.role_code;
  RETURN NULL;
END $f$;

CREATE FUNCTION public.access_internal_sync_legacy(_user uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE u record; want text[] := '{}'; st text := 'all'; sid text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('access_grants'));
  PERFORM set_config('access.bridge', 'on', true);
  SELECT min(ur.role::text) AS role, min(ur.unit_id) AS unit_id, bool_and(ur.is_active) AS active, count(*) AS n INTO u FROM public.user_roles ur WHERE ur.user_id = _user;
  IF u.n = 1 AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _user)
     AND NOT (u.role = 'unit_user' AND NOT EXISTS (SELECT 1 FROM public.snapshot_unit_registry r WHERE r.unit_id = u.unit_id AND r.is_active)) THEN
    want := CASE WHEN u.role = 'admin' THEN ARRAY['platform_admin','university_admin','healthcare_admin']
                 ELSE ARRAY(SELECT code FROM public.access_roles WHERE legacy_role::text = u.role) END;
    IF u.role = 'unit_user' THEN st := 'unit'; sid := u.unit_id; END IF;
  END IF;
  UPDATE public.access_grants g SET revoked_at = now(), revoke_reason = 'Changed in the account administration screen'
   WHERE g.user_id = _user AND g.revoked_at IS NULL AND g.source IN ('migration', 'legacy_panel')
     AND NOT (g.role_code = ANY (want) AND g.scope_type = st AND g.scope_id IS NOT DISTINCT FROM sid);
  INSERT INTO public.access_grants (user_id, role_code, scope_type, scope_id, reason, source)
  SELECT _user, r, st, sid, 'Set in the account administration screen: ' || u.role, 'legacy_panel' FROM unnest(want) r
   WHERE NOT EXISTS (SELECT 1 FROM public.access_grants g WHERE g.user_id = _user AND g.role_code = r AND g.revoked_at IS NULL
                      AND (g.scope_type = 'all' OR (g.scope_type = st AND g.scope_id IS NOT DISTINCT FROM sid)));
  IF u.n >= 1 AND coalesce((SELECT s.suspended FROM public.access_account_state s WHERE s.user_id = _user), false) IS DISTINCT FROM NOT u.active THEN
    INSERT INTO public.access_account_state (user_id, suspended, reason) VALUES (_user, NOT u.active, 'Set in the account administration screen')
    ON CONFLICT (user_id) DO UPDATE SET suspended = excluded.suspended, changed_by = NULL, changed_at = now(), reason = excluded.reason;
  END IF;
  PERFORM set_config('access.bridge', '', true);
END $f$;
CREATE FUNCTION public.access_bridge_legacy_role() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM public.access_internal_sync_legacy(OLD.user_id); END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN PERFORM public.access_internal_sync_legacy(NEW.user_id); END IF;
  RETURN NULL;
END $f$;
CREATE TRIGGER access_bridge_legacy_role AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.access_bridge_legacy_role();
-- A deleted account keeps no open grant.
CREATE FUNCTION public.access_close_deleted_account() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM set_config('access.bridge', 'on', true);
  UPDATE public.access_grants SET revoked_at = now(), revoke_reason = 'Account deleted' WHERE user_id = OLD.user_id AND revoked_at IS NULL;
  PERFORM set_config('access.bridge', '', true);
  RETURN NULL;
END $f$;
CREATE TRIGGER access_close_deleted_account AFTER DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.access_close_deleted_account();
REVOKE ALL ON FUNCTION public.access_internal_sync_legacy(uuid), public.access_bridge_legacy_role(), public.access_close_deleted_account() FROM PUBLIC, anon, authenticated, service_role;

-- 4. From here on the grants decide ----------------------------------------------------------------------
UPDATE public.access_settings SET value = '"entitlements"', updated_at = now() WHERE key = 'enforcement';
INSERT INTO public.access_audit (action, workspace, detail) VALUES ('enforcement_changed', 'platform', jsonb_build_object('to', 'entitlements'));

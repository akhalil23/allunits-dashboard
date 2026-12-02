-- SP Hub 2.0 Phase 2, script 10: modular access foundation (NOT applied to production; needs separate approval).
-- Purely additive. No existing table, rule, function, schedule or record is changed. The current
-- single-role model (user_roles + has_role) keeps deciding every request until a later, separately
-- approved cut-over. Requires Phase 1 Step A and the credential safeguards (script 04) to be in place.

-- 1. Catalogues ------------------------------------------------------------------------------------
CREATE TABLE public.access_capabilities (
  code text PRIMARY KEY,
  workspace text NOT NULL CHECK (workspace IN ('platform','university','healthcare')),
  description text NOT NULL,
  all_only boolean NOT NULL DEFAULT false          -- true: never available to a scoped grant
);
CREATE TABLE public.access_roles (
  code text PRIMARY KEY,
  workspace text NOT NULL CHECK (workspace IN ('platform','university','healthcare')),
  name text NOT NULL,
  legacy_role public.app_role,                     -- the single role it replaces, if any
  scope_types text[] NOT NULL,
  is_administrator boolean NOT NULL DEFAULT false
);
CREATE TABLE public.access_role_capabilities (
  role_code text NOT NULL REFERENCES public.access_roles(code),
  capability_code text NOT NULL REFERENCES public.access_capabilities(code),
  PRIMARY KEY (role_code, capability_code)
);
CREATE TABLE public.access_scope_types (
  scope_type text PRIMARY KEY,
  grantable boolean NOT NULL DEFAULT false,        -- false until every resource enforces it on the server
  note text
);
CREATE TABLE public.access_settings (
  key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Grants, account state, audit, reviews ---------------------------------------------------------
CREATE TABLE public.access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role_code text NOT NULL REFERENCES public.access_roles(code),
  scope_type text NOT NULL REFERENCES public.access_scope_types(scope_type),
  scope_id text,
  valid_until timestamptz,
  granted_by uuid,
  granted_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL,
  source text NOT NULL DEFAULT 'administrator' CHECK (source IN ('administrator','migration')),
  revoked_at timestamptz, revoked_by uuid, revoke_reason text,
  CHECK ((scope_type = 'all') = (scope_id IS NULL)),
  CHECK ((revoked_at IS NULL) = (revoke_reason IS NULL))
);
CREATE UNIQUE INDEX access_grants_one_open ON public.access_grants (user_id, role_code, scope_type, coalesce(scope_id, ''))
  WHERE revoked_at IS NULL;
CREATE INDEX access_grants_user_open ON public.access_grants (user_id) WHERE revoked_at IS NULL;

CREATE TABLE public.access_account_state (
  user_id uuid PRIMARY KEY,
  suspended boolean NOT NULL DEFAULT false,
  changed_by uuid, changed_at timestamptz NOT NULL DEFAULT now(), reason text
);
CREATE TABLE public.access_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor uuid,                                      -- null: migration or a change made outside the access functions
  action text NOT NULL,
  workspace text,
  target_user uuid,
  grant_id uuid,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX access_audit_target_at ON public.access_audit (target_user, at DESC);
CREATE TABLE public.access_pending_grants (          -- two-person rule for Platform administrator
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL, role_code text NOT NULL REFERENCES public.access_roles(code),
  reason text NOT NULL, requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid, decided_at timestamptz, decision text CHECK (decision IN ('approved','rejected'))
);
CREATE TABLE public.access_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace text NOT NULL CHECK (workspace IN ('platform','university','healthcare')),
  title text NOT NULL, opened_by uuid NOT NULL, opened_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz, closed_at timestamptz, closed_by uuid
);
CREATE TABLE public.access_review_items (
  review_id uuid NOT NULL REFERENCES public.access_reviews(id),
  grant_id uuid NOT NULL REFERENCES public.access_grants(id),
  decision text CHECK (decision IN ('keep','revoke')),
  decided_by uuid, decided_at timestamptz, note text,
  PRIMARY KEY (review_id, grant_id)
);

-- 3. Privileges: people read through rules; nobody, including the backend service key, writes directly.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['access_capabilities','access_roles','access_role_capabilities','access_scope_types','access_settings',
    'access_grants','access_account_state','access_audit','access_pending_grants','access_reviews','access_review_items'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated, service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP; END $$;

-- 4. Decision functions ----------------------------------------------------------------------------
-- Internal: no caller check. Never executable through the API.
CREATE FUNCTION public.access_internal_account_ok(_user uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT _user IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.access_account_state s WHERE s.user_id = _user AND s.suspended)
     AND public.credential_ok(_user)
$f$;
CREATE FUNCTION public.access_internal_can(_user uuid, _capability text, _scope_type text, _scope_id text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.access_internal_account_ok(_user) AND EXISTS (
    SELECT 1 FROM public.access_grants g
      JOIN public.access_role_capabilities rc ON rc.role_code = g.role_code AND rc.capability_code = _capability
     WHERE g.user_id = _user AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())
       AND (g.scope_type = 'all' OR (_scope_type <> 'all' AND g.scope_type = _scope_type AND g.scope_id = _scope_id)))
$f$;
-- Who may ask about an account: the account itself, a backend service, a direct database session,
-- or someone who manages accounts or grants.
CREATE FUNCTION public.access_may_inspect(_user uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT _user IS NOT NULL AND (
    _user = auth.uid()
    OR coalesce(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NULL AND coalesce(auth.role(), '') NOT IN ('anon', 'authenticated'))
    OR public.access_internal_can(auth.uid(), 'platform.accounts.manage', 'all', NULL)
    OR public.access_internal_can(auth.uid(), 'university.grants.manage', 'all', NULL)
    OR public.access_internal_can(auth.uid(), 'healthcare.grants.manage', 'all', NULL))
$f$;
-- THE decision. ('all', NULL) asks for unrestricted reach; ('unit','GSR') asks for that one unit and
-- is satisfied by a matching grant or an unrestricted one. Anything unknown is refused.
CREATE FUNCTION public.access_can(_user uuid, _capability text, _scope_type text DEFAULT 'all', _scope_id text DEFAULT NULL) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(public.access_may_inspect(_user) AND public.access_internal_can(_user, _capability, coalesce(_scope_type, 'all'), _scope_id), false)
$f$;
-- The scopes held for a capability (one row 'all' when unrestricted).
CREATE FUNCTION public.access_scopes(_user uuid, _capability text) RETURNS TABLE (scope_type text, scope_id text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT DISTINCT g.scope_type, g.scope_id FROM public.access_grants g
    JOIN public.access_role_capabilities rc ON rc.role_code = g.role_code AND rc.capability_code = _capability
    JOIN public.access_capabilities c ON c.code = rc.capability_code
   WHERE g.user_id = _user AND public.access_may_inspect(_user) AND public.access_internal_account_ok(_user)
     AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())
     AND (g.scope_type = 'all' OR NOT c.all_only)
$f$;
-- What the signed-in person holds; shapes menus only, never trusted by the server.
CREATE FUNCTION public.access_my_entitlements() RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object(
    'account_ok', public.access_internal_account_ok(auth.uid()),
    'grants', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'role', g.role_code, 'role_name', r.name, 'workspace', r.workspace,
                 'scope_type', g.scope_type, 'scope_id', g.scope_id, 'valid_until', g.valid_until) ORDER BY r.workspace, g.role_code, g.scope_id)
          FROM public.access_grants g JOIN public.access_roles r ON r.code = g.role_code
         WHERE g.user_id = auth.uid() AND public.access_internal_account_ok(auth.uid())
           AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())), '[]'::jsonb),
    'capabilities', coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('capability', rc.capability_code, 'scope_type', g.scope_type, 'scope_id', g.scope_id))
          FROM public.access_grants g JOIN public.access_role_capabilities rc ON rc.role_code = g.role_code
          JOIN public.access_capabilities c ON c.code = rc.capability_code
         WHERE g.user_id = auth.uid() AND public.access_internal_account_ok(auth.uid())
           AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())
           AND (g.scope_type = 'all' OR NOT c.all_only)), '[]'::jsonb))
$f$;
-- The single legacy role a set of grants corresponds to, or NULL when it corresponds to none.
CREATE FUNCTION public.access_legacy_role(_user uuid) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH open AS (SELECT g.role_code, g.scope_type, r.legacy_role FROM public.access_grants g JOIN public.access_roles r ON r.code = g.role_code
                 WHERE g.user_id = _user AND public.access_may_inspect(_user) AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now()))
  SELECT CASE
    WHEN (SELECT count(*) FROM open) = 3 AND (SELECT count(*) FROM open WHERE role_code IN ('platform_admin','university_admin','healthcare_admin') AND scope_type = 'all') = 3 THEN 'admin'
    WHEN (SELECT count(*) FROM open) = 1 THEN (SELECT legacy_role::text FROM open)
  END
$f$;

-- 5. Integrity triggers ----------------------------------------------------------------------------
CREATE FUNCTION public.access_guard_grant() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
DECLARE r public.access_roles;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'access_grants: a grant is never deleted, it is revoked' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'access_grants: a revoked grant cannot change' USING ERRCODE = 'P0001'; END IF;
    IF (NEW.id, NEW.user_id, NEW.role_code, NEW.scope_type, NEW.scope_id, NEW.valid_until, NEW.granted_by, NEW.granted_at, NEW.reason, NEW.source)
       IS DISTINCT FROM (OLD.id, OLD.user_id, OLD.role_code, OLD.scope_type, OLD.scope_id, OLD.valid_until, OLD.granted_by, OLD.granted_at, OLD.reason, OLD.source)
       OR NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'access_grants: only revocation may change a grant' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO r FROM public.access_roles WHERE code = NEW.role_code;
  IF NOT (NEW.scope_type = ANY (r.scope_types)) THEN
    RAISE EXCEPTION 'scope_type_not_allowed_for_role' USING ERRCODE = 'P0001'; END IF;
  IF NEW.scope_type = 'unit' AND NOT EXISTS (SELECT 1 FROM public.snapshot_unit_registry u WHERE u.unit_id = NEW.scope_id AND u.is_active) THEN
    RAISE EXCEPTION 'unknown_unit' USING ERRCODE = 'P0001'; END IF;
  IF NEW.scope_type = 'pillar' AND NEW.scope_id NOT IN ('PI','PII','PIII','PIV','PV') THEN
    RAISE EXCEPTION 'unknown_pillar' USING ERRCODE = 'P0001'; END IF;
  IF NEW.scope_type = 'hc_goal' AND NOT EXISTS (SELECT 1 FROM public.hc_goals g WHERE g.code::text = NEW.scope_id) THEN
    RAISE EXCEPTION 'unknown_healthcare_goal' USING ERRCODE = 'P0001'; END IF;
  IF NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'access_grants: a grant starts open' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER access_guard_grant BEFORE INSERT OR UPDATE OR DELETE ON public.access_grants
  FOR EACH ROW EXECUTE FUNCTION public.access_guard_grant();

-- Audit is written by the database in the same transaction as the change, whoever made it.
CREATE FUNCTION public.access_audit_grant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE who uuid := nullif(current_setting('access.actor', true), '')::uuid;
BEGIN
  INSERT INTO public.access_audit (actor, action, workspace, target_user, grant_id, detail)
  SELECT who, CASE WHEN TG_OP = 'INSERT' THEN 'grant' ELSE 'revoke' END || CASE WHEN who IS NULL AND NEW.source <> 'migration' THEN '_outside_functions' ELSE '' END,
         r.workspace, NEW.user_id, NEW.id,
         jsonb_build_object('role', NEW.role_code, 'scope_type', NEW.scope_type, 'scope_id', NEW.scope_id, 'valid_until', NEW.valid_until,
                            'source', NEW.source, 'reason', coalesce(NEW.revoke_reason, NEW.reason))
    FROM public.access_roles r WHERE r.code = NEW.role_code;
  RETURN NULL;
END $f$;
CREATE TRIGGER access_audit_grant AFTER INSERT OR UPDATE ON public.access_grants
  FOR EACH ROW EXECUTE FUNCTION public.access_audit_grant();
CREATE FUNCTION public.access_audit_account_state() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'access_account_state: rows are never deleted' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'INSERT' OR NEW.suspended IS DISTINCT FROM OLD.suspended THEN
    INSERT INTO public.access_audit (actor, action, workspace, target_user, detail)
    VALUES (nullif(current_setting('access.actor', true), '')::uuid, CASE WHEN NEW.suspended THEN 'suspend' ELSE 'reactivate' END, 'platform', NEW.user_id,
            jsonb_build_object('reason', NEW.reason));
  END IF;
  RETURN NULL;
END $f$;
CREATE TRIGGER access_audit_account_state AFTER INSERT OR UPDATE OR DELETE ON public.access_account_state
  FOR EACH ROW EXECUTE FUNCTION public.access_audit_account_state();
CREATE FUNCTION public.access_audit_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN RAISE EXCEPTION 'access_audit accepts inserts only' USING ERRCODE = 'P0001'; END $f$;
CREATE TRIGGER access_audit_append_only BEFORE UPDATE OR DELETE ON public.access_audit
  FOR EACH ROW EXECUTE FUNCTION public.access_audit_append_only();
CREATE TRIGGER access_audit_no_truncate BEFORE TRUNCATE ON public.access_audit
  FOR EACH STATEMENT EXECUTE FUNCTION public.access_audit_append_only();

-- 6. Administration functions (backend services only; each re-checks the verified caller it is given)
CREATE FUNCTION public.access_internal_setting(_key text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT value = 'true'::jsonb FROM public.access_settings WHERE key = _key), false) $f$;
CREATE FUNCTION public.access_internal_other_admins(_role text, _except_user uuid) RETURNS integer
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT count(DISTINCT g.user_id)::int FROM public.access_grants g
   WHERE g.role_code = _role AND g.scope_type = 'all' AND g.revoked_at IS NULL AND g.valid_until IS NULL
     AND g.user_id <> _except_user
     AND NOT EXISTS (SELECT 1 FROM public.access_account_state s WHERE s.user_id = g.user_id AND s.suspended) $f$;

CREATE FUNCTION public.access_internal_insert_grant(_actor uuid, _target uuid, _role text, _scope_type text, _scope_id text, _valid_until timestamptz, _reason text) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE new_id uuid;
BEGIN
  PERFORM set_config('access.actor', _actor::text, true);
  -- A lapsed grant of the same shape is closed first so the history stays one row per period.
  UPDATE public.access_grants SET revoked_at = now(), revoked_by = _actor, revoke_reason = 'expired; replaced'
   WHERE user_id = _target AND role_code = _role AND scope_type = _scope_type AND scope_id IS NOT DISTINCT FROM _scope_id
     AND revoked_at IS NULL AND valid_until IS NOT NULL AND valid_until <= now();
  INSERT INTO public.access_grants (user_id, role_code, scope_type, scope_id, valid_until, granted_by, reason)
  VALUES (_target, _role, _scope_type, _scope_id, _valid_until, _actor, _reason) RETURNING id INTO new_id;
  RETURN new_id;
END $f$;

CREATE FUNCTION public.access_grant(_actor uuid, _target uuid, _role text, _scope_type text, _scope_id text, _valid_until timestamptz, _reason text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r public.access_roles; pending uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('access_grants'));
  SELECT * INTO r FROM public.access_roles WHERE code = _role;
  IF r.code IS NULL THEN RAISE EXCEPTION 'unknown_role' USING ERRCODE = 'P0001'; END IF;
  IF _actor IS NULL OR _target IS NULL OR _actor = _target THEN RAISE EXCEPTION 'self_grant_refused' USING ERRCODE = 'P0001'; END IF;
  IF NOT public.access_internal_can(_actor, r.workspace || '.grants.manage', 'all', NULL) THEN
    RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _target) THEN RAISE EXCEPTION 'unknown_account' USING ERRCODE = 'P0001'; END IF;
  IF NOT coalesce((SELECT grantable FROM public.access_scope_types WHERE scope_type = _scope_type), false) THEN
    RAISE EXCEPTION 'scope_not_enforced_yet' USING ERRCODE = 'P0001'; END IF;
  IF _valid_until IS NOT NULL AND _valid_until <= now() THEN RAISE EXCEPTION 'end_date_in_the_past' USING ERRCODE = 'P0001'; END IF;
  IF r.is_administrator AND _valid_until IS NOT NULL AND public.access_internal_other_admins(_role, _target) = 0 THEN
    RAISE EXCEPTION 'last_administrator_cannot_expire' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.access_grants g WHERE g.user_id = _target AND g.role_code = _role AND g.revoked_at IS NULL
              AND (g.valid_until IS NULL OR g.valid_until > now())
              AND (g.scope_type = 'all' OR (g.scope_type = _scope_type AND g.scope_id IS NOT DISTINCT FROM _scope_id))) THEN
    RAISE EXCEPTION 'already_covered' USING ERRCODE = 'P0001'; END IF;
  IF NOT public.access_internal_setting('multi_grant_enabled') AND EXISTS (
       SELECT 1 FROM public.access_grants g WHERE g.user_id = _target AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())) THEN
    RAISE EXCEPTION 'multi_grant_disabled' USING ERRCODE = 'P0001'; END IF;
  IF _role = 'platform_admin' AND public.access_internal_setting('two_person_platform_admin') THEN
    PERFORM set_config('access.actor', _actor::text, true);
    INSERT INTO public.access_pending_grants (user_id, role_code, reason, requested_by) VALUES (_target, _role, _reason, _actor) RETURNING id INTO pending;
    INSERT INTO public.access_audit (actor, action, workspace, target_user, detail) VALUES (_actor, 'grant_requested', 'platform', _target, jsonb_build_object('pending_id', pending, 'reason', _reason));
    RETURN jsonb_build_object('status', 'pending_second_approval', 'pending_id', pending);
  END IF;
  RETURN jsonb_build_object('status', 'granted', 'grant_id', public.access_internal_insert_grant(_actor, _target, _role, _scope_type, _scope_id, _valid_until, _reason));
END $f$;

CREATE FUNCTION public.access_decide_pending(_actor uuid, _pending uuid, _approve boolean) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE p public.access_pending_grants; gid uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('access_grants'));
  SELECT * INTO p FROM public.access_pending_grants WHERE id = _pending FOR UPDATE;
  IF p.id IS NULL OR p.decision IS NOT NULL THEN RAISE EXCEPTION 'not_pending' USING ERRCODE = 'P0001'; END IF;
  IF _actor IS NULL OR _actor = p.requested_by OR _actor = p.user_id THEN RAISE EXCEPTION 'second_person_required' USING ERRCODE = 'P0001'; END IF;
  IF NOT public.access_internal_can(_actor, 'platform.grants.manage', 'all', NULL) THEN RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.access_pending_grants SET decided_by = _actor, decided_at = now(), decision = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END WHERE id = _pending;
  IF _approve THEN gid := public.access_internal_insert_grant(_actor, p.user_id, p.role_code, 'all', NULL, NULL, p.reason);
  ELSE INSERT INTO public.access_audit (actor, action, workspace, target_user, detail) VALUES (_actor, 'grant_request_rejected', 'platform', p.user_id, jsonb_build_object('pending_id', _pending)); END IF;
  RETURN jsonb_build_object('status', CASE WHEN _approve THEN 'granted' ELSE 'rejected' END, 'grant_id', gid);
END $f$;

CREATE FUNCTION public.access_revoke(_actor uuid, _grant uuid, _reason text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE g public.access_grants; r public.access_roles;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('access_grants'));
  SELECT * INTO g FROM public.access_grants WHERE id = _grant FOR UPDATE;
  IF g.id IS NULL OR g.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'not_an_open_grant' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO r FROM public.access_roles WHERE code = g.role_code;
  IF _actor IS NULL OR NOT public.access_internal_can(_actor, r.workspace || '.grants.manage', 'all', NULL) THEN
    RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = 'P0001'; END IF;
  IF r.is_administrator AND g.scope_type = 'all' AND g.valid_until IS NULL AND public.access_internal_other_admins(g.role_code, g.user_id) = 0 THEN
    RAISE EXCEPTION 'last_administrator' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('access.actor', _actor::text, true);
  UPDATE public.access_grants SET revoked_at = now(), revoked_by = _actor, revoke_reason = _reason WHERE id = _grant;
  RETURN jsonb_build_object('status', 'revoked', 'grant_id', _grant);
END $f$;

CREATE FUNCTION public.access_set_suspended(_actor uuid, _target uuid, _suspended boolean, _reason text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE role_left text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('access_grants'));
  IF _actor IS NULL OR _target IS NULL OR _actor = _target THEN RAISE EXCEPTION 'own_account_refused' USING ERRCODE = 'P0001'; END IF;
  IF NOT public.access_internal_can(_actor, 'platform.accounts.manage', 'all', NULL) THEN RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = 'P0001'; END IF;
  IF _suspended THEN
    SELECT g.role_code INTO role_left FROM public.access_grants g JOIN public.access_roles r ON r.code = g.role_code
     WHERE g.user_id = _target AND r.is_administrator AND g.scope_type = 'all' AND g.revoked_at IS NULL AND g.valid_until IS NULL
       AND public.access_internal_other_admins(g.role_code, _target) = 0 LIMIT 1;
    IF role_left IS NOT NULL THEN RAISE EXCEPTION 'last_administrator' USING ERRCODE = 'P0001'; END IF;
  END IF;
  PERFORM set_config('access.actor', _actor::text, true);
  INSERT INTO public.access_account_state (user_id, suspended, changed_by, reason) VALUES (_target, _suspended, _actor, _reason)
    ON CONFLICT (user_id) DO UPDATE SET suspended = excluded.suspended, changed_by = excluded.changed_by, changed_at = now(), reason = excluded.reason;
  RETURN jsonb_build_object('status', CASE WHEN _suspended THEN 'suspended' ELSE 'active' END);
END $f$;

-- Access reviews: a dated list of the open grants of one workspace, each kept or revoked by an administrator.
CREATE FUNCTION public.access_review_open(_actor uuid, _workspace text, _title text, _due_at timestamptz) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE rid uuid;
BEGIN
  IF _actor IS NULL OR NOT public.access_internal_can(_actor, _workspace || '.grants.manage', 'all', NULL) THEN RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.access_reviews (workspace, title, opened_by, due_at) VALUES (_workspace, coalesce(nullif(btrim(_title), ''), 'Access review'), _actor, _due_at) RETURNING id INTO rid;
  INSERT INTO public.access_review_items (review_id, grant_id)
  SELECT rid, g.id FROM public.access_grants g JOIN public.access_roles r ON r.code = g.role_code
   WHERE r.workspace = _workspace AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now());
  INSERT INTO public.access_audit (actor, action, workspace, detail) VALUES (_actor, 'review_opened', _workspace, jsonb_build_object('review_id', rid));
  RETURN rid;
END $f$;
CREATE FUNCTION public.access_review_decide(_actor uuid, _review uuid, _grant uuid, _decision text, _note text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE rv public.access_reviews; g public.access_grants;
BEGIN
  SELECT * INTO rv FROM public.access_reviews WHERE id = _review;
  IF rv.id IS NULL OR rv.closed_at IS NOT NULL THEN RAISE EXCEPTION 'review_not_open' USING ERRCODE = 'P0001'; END IF;
  IF _actor IS NULL OR NOT public.access_internal_can(_actor, rv.workspace || '.grants.manage', 'all', NULL) THEN RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  SELECT g2.* INTO g FROM public.access_review_items i JOIN public.access_grants g2 ON g2.id = i.grant_id WHERE i.review_id = _review AND i.grant_id = _grant;
  IF g.id IS NULL THEN RAISE EXCEPTION 'not_in_review' USING ERRCODE = 'P0001'; END IF;
  IF g.user_id = _actor THEN RAISE EXCEPTION 'own_grant_needs_another_reviewer' USING ERRCODE = 'P0001'; END IF;
  IF _decision NOT IN ('keep', 'revoke') THEN RAISE EXCEPTION 'unknown_decision' USING ERRCODE = 'P0001'; END IF;
  IF _decision = 'revoke' AND g.revoked_at IS NULL THEN PERFORM public.access_revoke(_actor, _grant, 'access review: ' || coalesce(nullif(btrim(_note), ''), rv.title)); END IF;
  UPDATE public.access_review_items SET decision = _decision, decided_by = _actor, decided_at = now(), note = _note WHERE review_id = _review AND grant_id = _grant;
  INSERT INTO public.access_audit (actor, action, workspace, target_user, grant_id, detail) VALUES (_actor, 'review_' || _decision, rv.workspace, g.user_id, _grant, jsonb_build_object('review_id', _review, 'note', _note));
  RETURN jsonb_build_object('status', _decision);
END $f$;
CREATE FUNCTION public.access_review_close(_actor uuid, _review uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE rv public.access_reviews; undecided int;
BEGIN
  SELECT * INTO rv FROM public.access_reviews WHERE id = _review FOR UPDATE;
  IF rv.id IS NULL OR rv.closed_at IS NOT NULL THEN RAISE EXCEPTION 'review_not_open' USING ERRCODE = 'P0001'; END IF;
  IF _actor IS NULL OR NOT public.access_internal_can(_actor, rv.workspace || '.grants.manage', 'all', NULL) THEN RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  SELECT count(*) INTO undecided FROM public.access_review_items WHERE review_id = _review AND decision IS NULL;
  IF undecided > 0 THEN RAISE EXCEPTION 'undecided_items_remain' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.access_reviews SET closed_at = now(), closed_by = _actor WHERE id = _review;
  INSERT INTO public.access_audit (actor, action, workspace, detail) VALUES (_actor, 'review_closed', rv.workspace, jsonb_build_object('review_id', _review));
  RETURN jsonb_build_object('status', 'closed');
END $f$;

-- Switches an administrator may change. 'enforcement' is never changed here; only a cut-over script sets it.
CREATE FUNCTION public.access_set_setting(_actor uuid, _key text, _on boolean) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('access_grants'));
  IF _key IS NULL OR _key NOT IN ('multi_grant_enabled', 'two_person_platform_admin') OR _on IS NULL THEN RAISE EXCEPTION 'unknown_setting' USING ERRCODE = 'P0001'; END IF;
  IF _actor IS NULL OR NOT public.access_internal_can(_actor, 'platform.grants.manage', 'all', NULL) THEN RAISE EXCEPTION 'not_authorized_for_workspace' USING ERRCODE = 'P0001'; END IF;
  IF _key = 'two_person_platform_admin' AND _on AND public.access_internal_other_admins('platform_admin', _actor) = 0 THEN
    RAISE EXCEPTION 'second_administrator_needed' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.access_settings SET value = to_jsonb(_on), updated_at = now() WHERE key = _key;
  INSERT INTO public.access_audit (actor, action, workspace, detail) VALUES (_actor, 'setting_changed', 'platform', jsonb_build_object('key', _key, 'on', _on));
  RETURN jsonb_build_object('status', 'saved', 'key', _key, 'on', _on);
END $f$;

-- The people an administrator can name when granting: identifier, username and display name only
-- (never the sign-in address). Answers nothing to a caller who manages neither grants nor accounts.
CREATE FUNCTION public.access_directory() RETURNS TABLE (user_id uuid, username text, display_name text, suspended boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT p.user_id, p.username, p.display_name, coalesce(s.suspended, false)
    FROM public.profiles p LEFT JOIN public.access_account_state s ON s.user_id = p.user_id
   WHERE public.access_internal_can(auth.uid(), 'platform.accounts.manage', 'all', NULL)
      OR public.access_internal_can(auth.uid(), 'platform.grants.manage', 'all', NULL)
      OR public.access_internal_can(auth.uid(), 'university.grants.manage', 'all', NULL)
      OR public.access_internal_can(auth.uid(), 'healthcare.grants.manage', 'all', NULL)
   ORDER BY p.username
$f$;

-- 7. Rules: who may read the access tables -----------------------------------------------------------
CREATE FUNCTION public.access_can_read_workspace(_workspace text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.access_internal_can(auth.uid(), _workspace || '.grants.manage', 'all', NULL)
      OR public.access_internal_can(auth.uid(), _workspace || '.audit.read', 'all', NULL) $f$;
-- Rule-facing helpers: they only ever answer about the caller's own account.
CREATE FUNCTION public.access_self_ok() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT public.access_internal_account_ok(auth.uid()) $f$;
CREATE FUNCTION public.access_self_can(_capability text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT public.access_internal_can(auth.uid(), _capability, 'all', NULL) $f$;
-- More rule-facing helpers; like the two above they only ever answer about the caller's own account.
CREATE FUNCTION public.access_self_holds(_capability text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.access_internal_account_ok(auth.uid()) AND EXISTS (
    SELECT 1 FROM public.access_grants g JOIN public.access_role_capabilities rc ON rc.role_code = g.role_code AND rc.capability_code = _capability
      JOIN public.access_capabilities c ON c.code = rc.capability_code
     WHERE g.user_id = auth.uid() AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())
       AND (g.scope_type = 'all' OR NOT c.all_only)) $f$;
CREATE FUNCTION public.access_self_can_scope(_capability text, _scope_type text, _scope_id text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.access_internal_can(auth.uid(), _capability, _scope_type, _scope_id) $f$;
-- For the backend only: the account exists, is not suspended and holds at least one current grant.
-- Deliberately ignores the password state, so a person who must set a new password can still do so.
CREATE FUNCTION public.access_account_usable(_user uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT _user IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _user)
     AND NOT EXISTS (SELECT 1 FROM public.access_account_state s WHERE s.user_id = _user AND s.suspended)
     AND EXISTS (SELECT 1 FROM public.access_grants g WHERE g.user_id = _user AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > now())) $f$;
CREATE POLICY "Administrators read the catalogue" ON public.access_capabilities FOR SELECT TO authenticated
  USING ((SELECT public.access_can_read_workspace('platform') OR public.access_can_read_workspace('university') OR public.access_can_read_workspace('healthcare')));
CREATE POLICY "Administrators read the catalogue" ON public.access_roles FOR SELECT TO authenticated
  USING ((SELECT public.access_can_read_workspace('platform') OR public.access_can_read_workspace('university') OR public.access_can_read_workspace('healthcare')));
CREATE POLICY "Administrators read the catalogue" ON public.access_role_capabilities FOR SELECT TO authenticated
  USING ((SELECT public.access_can_read_workspace('platform') OR public.access_can_read_workspace('university') OR public.access_can_read_workspace('healthcare')));
CREATE POLICY "Administrators read the catalogue" ON public.access_scope_types FOR SELECT TO authenticated
  USING ((SELECT public.access_can_read_workspace('platform') OR public.access_can_read_workspace('university') OR public.access_can_read_workspace('healthcare')));
CREATE POLICY "Administrators read settings" ON public.access_settings FOR SELECT TO authenticated
  USING ((SELECT public.access_can_read_workspace('platform') OR public.access_can_read_workspace('university') OR public.access_can_read_workspace('healthcare')));
CREATE POLICY "Own grants and own workspace" ON public.access_grants FOR SELECT TO authenticated
  USING ((user_id = (SELECT auth.uid()) AND (SELECT public.access_self_ok()))
      OR (SELECT public.access_can_read_workspace(r.workspace) FROM public.access_roles r WHERE r.code = role_code));
CREATE POLICY "Own state and account managers" ON public.access_account_state FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.access_self_can('platform.accounts.manage')));
CREATE POLICY "Audit of the own workspace" ON public.access_audit FOR SELECT TO authenticated
  USING (workspace IS NOT NULL AND public.access_self_can(workspace || '.audit.read'));
CREATE POLICY "Platform administrators read pending grants" ON public.access_pending_grants FOR SELECT TO authenticated
  USING ((SELECT public.access_can_read_workspace('platform')));
CREATE POLICY "Reviews of the own workspace" ON public.access_reviews FOR SELECT TO authenticated
  USING (public.access_self_can(workspace || '.grants.manage'));
CREATE POLICY "Review items of the own workspace" ON public.access_review_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.access_reviews v WHERE v.id = review_id));

-- 8. Who may call what -------------------------------------------------------------------------------
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'access\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.sig);
    IF f.proname IN ('access_can', 'access_scopes', 'access_my_entitlements', 'access_legacy_role', 'access_self_ok', 'access_self_can', 'access_can_read_workspace', 'access_directory', 'access_self_holds', 'access_self_can_scope') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f.sig);
    ELSIF f.proname IN ('access_grant', 'access_decide_pending', 'access_revoke', 'access_set_suspended', 'access_review_open', 'access_review_decide', 'access_review_close', 'access_set_setting', 'access_account_usable') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
    END IF;
  END LOOP; END $$;

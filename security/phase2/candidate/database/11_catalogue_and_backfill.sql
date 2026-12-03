-- SP Hub 2.0 Phase 2, script 11: catalogue, migration backfill and shadow comparison (NOT applied to production).
-- The catalogue reproduces today's permissions exactly; nothing here widens what any existing account can do.

INSERT INTO public.access_scope_types (scope_type, grantable, note) VALUES
 ('all', true, 'Unrestricted within the role'),
 ('unit', true, 'One University unit; enforced today and carried over'),
 ('pillar', false, 'Defined, not grantable until every resource enforces it on the server'),
 ('hc_goal', false, 'Defined, not grantable until every Healthcare resource enforces it on the server');
INSERT INTO public.access_settings (key, value) VALUES
 ('multi_grant_enabled', 'false'),            -- several grants per account stay off until every consumer has migrated
 ('two_person_platform_admin', 'false'),      -- needs a second Platform administrator (blocker B2) before it can be switched on
 ('enforcement', '"legacy"');                 -- legacy: user_roles decides, grants are compared in the shadow report only

INSERT INTO public.access_capabilities (code, workspace, description, all_only) VALUES
 ('platform.accounts.manage','platform','Create, suspend and reactivate accounts',true),
 ('platform.credentials.issue','platform','Issue temporary passwords and end sessions',true),
 ('platform.grants.manage','platform','Grant and revoke Platform administrator',true),
 ('platform.sync.monitor','platform','See the monthly synchronization status',true),
 ('platform.sync.start','platform','Start the monthly synchronization',true),
 ('platform.requests.manage','platform','Handle contact requests',true),
 ('platform.audit.read','platform','Read the Platform access audit',true),
 ('university.grants.manage','university','Grant and revoke University roles',true),
 ('university.audit.read','university','Read the University access audit',true),
 ('university.period.read','university','See the active reporting period',false),
 ('university.unit_data.read','university','Read unit strategic plan data',false),
 ('university.unit_view.read','university','Open the dashboard of one unit',false),
 ('university.executive_view.read','university','Open the Executive Dashboard',true),
 ('university.pillar_view.read','university','Open the Pillar Command View',true),
 ('university.unit_reports.read','university','Read per-unit reports',false),
 ('university.budget.read','university','Read budget data',false),
 ('university.summaries.read','university','Read executive summaries',false),
 ('university.reports.read','university','Read published reports',false),
 ('university.reports.manage','university','Upload, edit and delete reports',true),
 ('university.tracker.read','university','Read strategic tracker captures',true),
 ('university.tracker.capture','university','Capture a strategic tracker snapshot',true),
 ('university.sessions.own','university','Keep own saved sessions',false),
 ('university.sessions.read_all','university','Read every saved session',true),
 ('university.advisor.use','university','Use the executive advisor and AI insights',true),
 ('healthcare.grants.manage','healthcare','Grant and revoke Healthcare roles',true),
 ('healthcare.audit.read','healthcare','Read the Healthcare access audit',true),
 ('healthcare.data.read','healthcare','Read Healthcare plan data',false),
 ('healthcare.data.manage','healthcare','Import and edit Healthcare plan data',true),
 ('healthcare.advisor.use','healthcare','Use the Healthcare advisor',true);

INSERT INTO public.access_roles (code, workspace, name, legacy_role, scope_types, is_administrator) VALUES
 ('platform_admin','platform','Platform administrator',NULL,'{all}',true),
 ('university_admin','university','University administrator',NULL,'{all}',true),
 ('university_executive_viewer','university','University executive viewer','university_viewer','{all}',false),
 ('university_board_viewer','university','University Board viewer','board_member','{all}',false),
 ('university_pillar_viewer','university','University pillar viewer','pillar_champion','{all,pillar}',false),
 ('university_unit_viewer','university','University unit viewer','unit_user','{unit}',false),
 ('healthcare_admin','healthcare','Healthcare administrator','healthcare_admin','{all}',true),
 ('healthcare_executive_viewer','healthcare','Healthcare executive viewer','healthcare_executive','{all,hc_goal}',false),
 ('healthcare_viewer','healthcare','Healthcare viewer','healthcare_viewer','{all,hc_goal}',false);

INSERT INTO public.access_role_capabilities (role_code, capability_code)
SELECT r, c FROM (VALUES
 ('platform_admin', ARRAY['platform.accounts.manage','platform.credentials.issue','platform.grants.manage','platform.sync.monitor','platform.sync.start','platform.requests.manage','platform.audit.read']),
 ('university_admin', ARRAY['university.grants.manage','university.audit.read','university.period.read','university.unit_data.read','university.budget.read','university.summaries.read','university.reports.read','university.reports.manage','university.tracker.read','university.tracker.capture','university.sessions.own','university.sessions.read_all','university.advisor.use','university.unit_view.read','university.unit_reports.read','university.executive_view.read','university.pillar_view.read']),
 ('university_executive_viewer', ARRAY['university.period.read','university.unit_data.read','university.budget.read','university.summaries.read','university.reports.read','university.tracker.read','university.tracker.capture','university.sessions.own','university.advisor.use','university.unit_reports.read','university.executive_view.read']),
 ('university_board_viewer', ARRAY['university.period.read','university.unit_data.read','university.budget.read','university.summaries.read','university.reports.read','university.tracker.read','university.tracker.capture','university.sessions.own','university.advisor.use','university.executive_view.read']),
 ('university_pillar_viewer', ARRAY['university.period.read','university.unit_data.read','university.budget.read','university.summaries.read','university.reports.read','university.sessions.own','university.unit_reports.read','university.pillar_view.read']),
 ('university_unit_viewer', ARRAY['university.period.read','university.unit_data.read','university.reports.read','university.sessions.own','university.unit_view.read','university.unit_reports.read']),
 ('healthcare_admin', ARRAY['healthcare.grants.manage','healthcare.audit.read','healthcare.data.read','healthcare.data.manage','healthcare.advisor.use']),
 ('healthcare_executive_viewer', ARRAY['healthcare.data.read','healthcare.advisor.use']),
 ('healthcare_viewer', ARRAY['healthcare.data.read','healthcare.advisor.use'])
) AS m(r, caps), unnest(m.caps) AS c;

-- Backfill: one set of grants per existing account, equal to today's access. Safe to run again.
CREATE FUNCTION public.access_backfill_from_legacy() RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE u record; made int := 0; skipped int := 0; why text; roles text[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('access_grants'));
  FOR u IN SELECT ur.user_id, min(ur.role::text) AS role, min(ur.unit_id) AS unit_id, bool_and(ur.is_active) AS active, count(*) AS n
             FROM public.user_roles ur GROUP BY ur.user_id LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.access_grants g WHERE g.user_id = u.user_id AND g.source = 'migration');
    why := CASE
      WHEN u.n > 1 THEN 'more than one legacy role'
      WHEN u.role = 'unit_user' AND NOT EXISTS (SELECT 1 FROM public.snapshot_unit_registry r WHERE r.unit_id = u.unit_id AND r.is_active) THEN 'unit account without a registered unit'
    END;
    IF why IS NOT NULL THEN
      skipped := skipped + 1;
      INSERT INTO public.access_audit (action, target_user, workspace, detail) VALUES ('backfill_skipped', u.user_id, 'platform', jsonb_build_object('reason', why));
      CONTINUE;
    END IF;
    roles := CASE WHEN u.role = 'admin' THEN ARRAY['platform_admin','university_admin','healthcare_admin']
                  ELSE ARRAY(SELECT code FROM public.access_roles WHERE legacy_role::text = u.role) END;
    INSERT INTO public.access_grants (user_id, role_code, scope_type, scope_id, reason, source)
    SELECT u.user_id, r, CASE WHEN u.role = 'unit_user' THEN 'unit' ELSE 'all' END, CASE WHEN u.role = 'unit_user' THEN u.unit_id END,
           'Migration from the single-role model: ' || u.role, 'migration' FROM unnest(roles) r;
    made := made + coalesce(array_length(roles, 1), 0);
    IF NOT u.active THEN
      INSERT INTO public.access_account_state (user_id, suspended, reason) VALUES (u.user_id, true, 'Inactive in the single-role model at migration')
      ON CONFLICT (user_id) DO NOTHING;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('grants_created', made, 'accounts_skipped', skipped);
END $f$;

-- Shadow comparison: for every account and every decision the product takes today, the answer of the
-- current model next to the answer of the grants. An empty result means the two models agree.
CREATE FUNCTION public.access_shadow_report() RETURNS TABLE (user_id uuid, decision text, legacy boolean, entitlement boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH accounts AS (SELECT p.user_id FROM public.profiles p),
  legacy AS (  -- same meaning as has_role: an active row with that role
    SELECT a.user_id,
           coalesce(array_agg(ur.role::text) FILTER (WHERE ur.is_active), '{}') AS roles,
           coalesce(array_agg(ur.unit_id) FILTER (WHERE ur.is_active AND ur.role = 'unit_user' AND ur.unit_id IS NOT NULL), '{}') AS units
      FROM accounts a LEFT JOIN public.user_roles ur ON ur.user_id = a.user_id GROUP BY a.user_id),
  checks AS (
    SELECT l.user_id, d.decision, d.legacy, d.entitlement FROM legacy l, LATERAL (VALUES
      ('accounts.manage',        l.roles && '{admin}', public.access_internal_can(l.user_id, 'platform.accounts.manage', 'all', NULL)),
      ('credentials.issue',      l.roles && '{admin}', public.access_internal_can(l.user_id, 'platform.credentials.issue', 'all', NULL)),
      ('sync.monitor',           l.roles && '{admin}', public.access_internal_can(l.user_id, 'platform.sync.monitor', 'all', NULL)),
      ('sync.start',             l.roles && '{admin}', public.access_internal_can(l.user_id, 'platform.sync.start', 'all', NULL)),
      ('requests.manage',        l.roles && '{admin}', public.access_internal_can(l.user_id, 'platform.requests.manage', 'all', NULL)),
      ('university.all_units',   l.roles && '{admin,university_viewer,board_member,pillar_champion}', public.access_internal_can(l.user_id, 'university.unit_data.read', 'all', NULL)),
      ('university.budget',      l.roles && '{admin,university_viewer,board_member,pillar_champion}', public.access_internal_can(l.user_id, 'university.budget.read', 'all', NULL)),
      ('university.summaries',   l.roles && '{admin,university_viewer,board_member,pillar_champion}', public.access_internal_can(l.user_id, 'university.summaries.read', 'all', NULL)),
      ('university.tracker',     l.roles && '{admin,university_viewer,board_member}', public.access_internal_can(l.user_id, 'university.tracker.read', 'all', NULL)),
      ('university.advisor',     l.roles && '{admin,university_viewer,board_member}', public.access_internal_can(l.user_id, 'university.advisor.use', 'all', NULL)),
      ('university.unit_reports',  l.roles && '{admin,university_viewer,pillar_champion}', public.access_internal_can(l.user_id, 'university.unit_reports.read', 'all', NULL)),
      ('university.every_unit_view', l.roles && '{admin}', public.access_internal_can(l.user_id, 'university.unit_view.read', 'all', NULL)),
      ('university.reports.manage', l.roles && '{admin}', public.access_internal_can(l.user_id, 'university.reports.manage', 'all', NULL)),
      ('university.sessions.read_all', l.roles && '{admin}', public.access_internal_can(l.user_id, 'university.sessions.read_all', 'all', NULL)),
      ('healthcare.read',        l.roles && '{admin,healthcare_admin,healthcare_executive,healthcare_viewer}', public.access_internal_can(l.user_id, 'healthcare.data.read', 'all', NULL)),
      ('healthcare.manage',      l.roles && '{admin,healthcare_admin}', public.access_internal_can(l.user_id, 'healthcare.data.manage', 'all', NULL))
    ) AS d(decision, legacy, entitlement)
    UNION ALL
    SELECT l.user_id, 'university.unit:' || r.unit_id,
           l.roles && '{admin,university_viewer,board_member,pillar_champion}' OR r.unit_id = ANY (l.units),
           public.access_internal_can(l.user_id, 'university.unit_data.read', 'unit', r.unit_id)
      FROM legacy l CROSS JOIN public.snapshot_unit_registry r WHERE r.is_active
    UNION ALL  -- opening one unit's dashboard: administrators, and a unit account for its own unit
    SELECT l.user_id, 'university.unit_view:' || r.unit_id, l.roles && '{admin}' OR r.unit_id = ANY (l.units),
           public.access_internal_can(l.user_id, 'university.unit_view.read', 'unit', r.unit_id)
      FROM legacy l CROSS JOIN public.snapshot_unit_registry r WHERE r.is_active
    UNION ALL  -- per-unit reports: every reader except the Board; a unit account for its own unit
    SELECT l.user_id, 'university.unit_reports:' || r.unit_id, l.roles && '{admin,university_viewer,pillar_champion}' OR r.unit_id = ANY (l.units),
           public.access_internal_can(l.user_id, 'university.unit_reports.read', 'unit', r.unit_id)
      FROM legacy l CROSS JOIN public.snapshot_unit_registry r WHERE r.is_active)
  SELECT c.user_id, c.decision, c.legacy, c.entitlement FROM checks c WHERE c.legacy IS DISTINCT FROM c.entitlement
$f$;
REVOKE ALL ON FUNCTION public.access_backfill_from_legacy(), public.access_shadow_report() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.access_shadow_report() TO service_role;

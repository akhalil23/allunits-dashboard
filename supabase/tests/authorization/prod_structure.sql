-- Structure of the production public schema (no data), exported read-only from the catalogs on 2026-12-02.
SET check_function_bodies = off;
CREATE TYPE public.app_role AS ENUM ('admin','unit_user','university_viewer','pillar_champion','board_member','healthcare_admin','healthcare_executive','healthcare_viewer');
CREATE TYPE public.report_scope AS ENUM ('university','per_pillar','per_unit');
CREATE TYPE public.report_type AS ENUM ('executive','full');
CREATE TYPE public.reporting_period AS ENUM ('mid_year','end_of_year');
CREATE TABLE public.contact_requests (id uuid DEFAULT gen_random_uuid() NOT NULL, name text NOT NULL, email text NOT NULL, message text NOT NULL, status text DEFAULT 'pending'::text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_action_steps (id uuid DEFAULT gen_random_uuid() NOT NULL, action_id uuid NOT NULL, code text NOT NULL, title text NOT NULL, intent text, owner text, priority integer, responsible text, accountable text, consulted text, informed text, display_order integer DEFAULT 0 NOT NULL, source_row integer, import_batch_id uuid, first_seen_batch_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_actions (id uuid DEFAULT gen_random_uuid() NOT NULL, goal_id uuid NOT NULL, code text NOT NULL, title text NOT NULL, action_kpi_text text, spoc text, display_order integer DEFAULT 0 NOT NULL, import_batch_id uuid, first_seen_batch_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_budget_years (id uuid DEFAULT gen_random_uuid() NOT NULL, step_id uuid NOT NULL, year_label text NOT NULL, amount numeric, amount_raw text, note text, import_batch_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_config (key text NOT NULL, value jsonb NOT NULL, description text, updated_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_goals (id uuid DEFAULT gen_random_uuid() NOT NULL, code integer NOT NULL, title text NOT NULL, champion text, display_order integer DEFAULT 0 NOT NULL, import_batch_id uuid, first_seen_batch_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_import_batches (id uuid DEFAULT gen_random_uuid() NOT NULL, filename text NOT NULL, source_sheet text NOT NULL, goal_scope text DEFAULT 'Goal 3'::text NOT NULL, imported_by uuid, imported_at timestamp with time zone DEFAULT now() NOT NULL, status text DEFAULT 'active'::text NOT NULL, row_count integer DEFAULT 0 NOT NULL, error_count integer DEFAULT 0 NOT NULL, warning_count integer DEFAULT 0 NOT NULL, notes text);
CREATE TABLE public.hc_kpis (id uuid DEFAULT gen_random_uuid() NOT NULL, step_id uuid NOT NULL, original_text text, kpi_type text, target_value numeric, target_value_raw text, target_unit text, target_date_raw text, direction text DEFAULT 'unvalidated'::text NOT NULL, measurable boolean DEFAULT false NOT NULL, import_batch_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_periods (code text NOT NULL, label text NOT NULL, sort_order integer NOT NULL, is_current boolean DEFAULT false NOT NULL);
CREATE TABLE public.hc_quarterly_updates (id uuid DEFAULT gen_random_uuid() NOT NULL, step_id uuid NOT NULL, period_code text NOT NULL, status text, execution_progress_pct numeric, kpi_actual_value numeric, kpi_actual_raw text, blocker_flag text, blocker_category text, blocker_details text, next_milestone text, expected_milestone_date_raw text, comments text, evidence text, import_batch_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.hc_validation_issues (id uuid DEFAULT gen_random_uuid() NOT NULL, batch_id uuid NOT NULL, severity text NOT NULL, issue_code text NOT NULL, message text NOT NULL, row_ref text, field text, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.internal_job_tokens (name text NOT NULL, token text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.monthly_budget_snapshots (id uuid DEFAULT gen_random_uuid() NOT NULL, publication_id uuid NOT NULL, month text NOT NULL, payload jsonb NOT NULL, observed_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.monthly_refresh_attempts (id uuid DEFAULT gen_random_uuid() NOT NULL, month text NOT NULL, attempt_number integer NOT NULL, started_at timestamp with time zone DEFAULT now() NOT NULL, completed_at timestamp with time zone, status text DEFAULT 'in_progress'::text NOT NULL, duration_ms integer, error_message text, units_succeeded integer DEFAULT 0 NOT NULL, units_failed integer DEFAULT 0 NOT NULL, budget_status text, details jsonb DEFAULT '{}'::jsonb NOT NULL, triggered_by text DEFAULT 'cron'::text NOT NULL, publication_id uuid, lease_epoch bigint, lease_token_hash text);
CREATE TABLE public.monthly_refresh_state (id text DEFAULT 'singleton'::text NOT NULL, current_status text DEFAULT 'idle'::text NOT NULL, active_month text, active_publication_id uuid, last_success_at timestamp with time zone, last_attempt_at timestamp with time zone, attempts_this_month integer DEFAULT 0 NOT NULL, next_retry_at timestamp with time zone, last_error text, updated_at timestamp with time zone DEFAULT now() NOT NULL, lease_token uuid, lease_epoch bigint DEFAULT 0 NOT NULL, lease_ttl_seconds integer, lease_expires_at timestamp with time zone, lease_heartbeat_at timestamp with time zone, lease_attempt_id uuid, lease_publication_id uuid, lease_month text);
CREATE TABLE public.monthly_snapshot_publications (id uuid DEFAULT gen_random_uuid() NOT NULL, month text NOT NULL, published_at timestamp with time zone DEFAULT now() NOT NULL, total_units integer NOT NULL, succeeded_units integer NOT NULL, budget_included boolean DEFAULT false NOT NULL, notes text, created_at timestamp with time zone DEFAULT now() NOT NULL, status text DEFAULT 'staged'::text NOT NULL, attempt_id uuid, validated_at timestamp with time zone, validation_details jsonb DEFAULT '{}'::jsonb NOT NULL, invalidated_at timestamp with time zone, invalidation_reason text);
CREATE TABLE public.monthly_unit_snapshots (id uuid DEFAULT gen_random_uuid() NOT NULL, publication_id uuid NOT NULL, month text NOT NULL, unit_id text NOT NULL, view_type text NOT NULL, payload jsonb NOT NULL, observed_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.profiles (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, username text NOT NULL, auth_email text NOT NULL, created_at timestamp with time zone DEFAULT now(), display_name text);
CREATE TABLE public.reports (id uuid DEFAULT gen_random_uuid() NOT NULL, reporting_period reporting_period NOT NULL, scope report_scope NOT NULL, report_type report_type NOT NULL, pillar text, title text NOT NULL, description text, file_path text NOT NULL, uploaded_by uuid NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, academic_year text DEFAULT '2025-2026'::text NOT NULL, unit_id text);
CREATE TABLE public.snapshot_unit_registry (unit_id text NOT NULL, is_active boolean DEFAULT true NOT NULL, added_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.strategic_snapshots (id uuid DEFAULT gen_random_uuid() NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, captured_by uuid NOT NULL, reporting_cycle text NOT NULL, academic_year text NOT NULL, term text NOT NULL, view_type text DEFAULT 'cumulative'::text NOT NULL, completion_pct numeric DEFAULT 0 NOT NULL, risk_index numeric DEFAULT 0 NOT NULL, budget_utilization numeric DEFAULT 0 NOT NULL, on_track_pct numeric DEFAULT 0 NOT NULL, below_target_pct numeric DEFAULT 0 NOT NULL, applicable_items integer DEFAULT 0 NOT NULL, total_items integer DEFAULT 0 NOT NULL, pillar_data jsonb DEFAULT '[]'::jsonb NOT NULL, unit_data jsonb DEFAULT '[]'::jsonb NOT NULL);
CREATE TABLE public.user_roles (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, role app_role NOT NULL, unit_id text, created_at timestamp with time zone DEFAULT now(), is_active boolean DEFAULT true NOT NULL);
CREATE TABLE public.user_session_snapshots (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, label text DEFAULT 'Session Snapshot'::text NOT NULL, notes text, academic_year text NOT NULL, term text NOT NULL, reporting_cycle text NOT NULL, view_type text DEFAULT 'cumulative'::text NOT NULL, filters jsonb DEFAULT '{}'::jsonb NOT NULL, metrics jsonb DEFAULT '{}'::jsonb NOT NULL, pillar_data jsonb DEFAULT '[]'::jsonb NOT NULL, unit_data jsonb DEFAULT '[]'::jsonb NOT NULL, total_items integer DEFAULT 0 NOT NULL, applicable_items integer DEFAULT 0 NOT NULL, on_track_pct numeric DEFAULT 0 NOT NULL, below_target_pct numeric DEFAULT 0 NOT NULL, completion_pct numeric DEFAULT 0 NOT NULL, budget_utilization numeric DEFAULT 0 NOT NULL, risk_index numeric DEFAULT 0 NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL);
ALTER TABLE public.contact_requests ADD CONSTRAINT contact_requests_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_action_steps ADD CONSTRAINT hc_action_steps_code_key UNIQUE (code);
ALTER TABLE public.hc_action_steps ADD CONSTRAINT hc_action_steps_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_actions ADD CONSTRAINT hc_actions_code_key UNIQUE (code);
ALTER TABLE public.hc_actions ADD CONSTRAINT hc_actions_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_budget_years ADD CONSTRAINT hc_budget_years_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_budget_years ADD CONSTRAINT hc_budget_years_step_id_year_label_import_batch_id_key UNIQUE (step_id, year_label, import_batch_id);
ALTER TABLE public.hc_config ADD CONSTRAINT hc_config_pkey PRIMARY KEY (key);
ALTER TABLE public.hc_goals ADD CONSTRAINT hc_goals_code_key UNIQUE (code);
ALTER TABLE public.hc_goals ADD CONSTRAINT hc_goals_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_import_batches ADD CONSTRAINT hc_import_batches_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_kpis ADD CONSTRAINT hc_kpis_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_periods ADD CONSTRAINT hc_periods_pkey PRIMARY KEY (code);
ALTER TABLE public.hc_quarterly_updates ADD CONSTRAINT hc_quarterly_updates_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_quarterly_updates ADD CONSTRAINT hc_quarterly_updates_step_id_period_code_import_batch_id_key UNIQUE (step_id, period_code, import_batch_id);
ALTER TABLE public.hc_validation_issues ADD CONSTRAINT hc_validation_issues_pkey PRIMARY KEY (id);
ALTER TABLE public.internal_job_tokens ADD CONSTRAINT internal_job_tokens_pkey PRIMARY KEY (name);
ALTER TABLE public.monthly_budget_snapshots ADD CONSTRAINT monthly_budget_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.monthly_budget_snapshots ADD CONSTRAINT monthly_budget_snapshots_publication_id_key UNIQUE (publication_id);
ALTER TABLE public.monthly_refresh_attempts ADD CONSTRAINT monthly_refresh_attempts_pkey PRIMARY KEY (id);
ALTER TABLE public.monthly_refresh_state ADD CONSTRAINT monthly_refresh_state_pkey PRIMARY KEY (id);
ALTER TABLE public.monthly_snapshot_publications ADD CONSTRAINT monthly_snapshot_publications_pkey PRIMARY KEY (id);
ALTER TABLE public.monthly_unit_snapshots ADD CONSTRAINT monthly_unit_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.monthly_unit_snapshots ADD CONSTRAINT monthly_unit_snapshots_publication_id_unit_id_view_type_key UNIQUE (publication_id, unit_id, view_type);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_username_key UNIQUE (username);
ALTER TABLE public.reports ADD CONSTRAINT reports_pkey PRIMARY KEY (id);
ALTER TABLE public.snapshot_unit_registry ADD CONSTRAINT snapshot_unit_registry_pkey PRIMARY KEY (unit_id);
ALTER TABLE public.strategic_snapshots ADD CONSTRAINT strategic_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);
ALTER TABLE public.user_session_snapshots ADD CONSTRAINT user_session_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.hc_action_steps ADD CONSTRAINT hc_action_steps_action_id_fkey FOREIGN KEY (action_id) REFERENCES hc_actions(id) ON DELETE CASCADE;
ALTER TABLE public.hc_action_steps ADD CONSTRAINT hc_action_steps_first_seen_batch_id_fkey FOREIGN KEY (first_seen_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_action_steps ADD CONSTRAINT hc_action_steps_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_actions ADD CONSTRAINT hc_actions_first_seen_batch_id_fkey FOREIGN KEY (first_seen_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_actions ADD CONSTRAINT hc_actions_goal_id_fkey FOREIGN KEY (goal_id) REFERENCES hc_goals(id) ON DELETE CASCADE;
ALTER TABLE public.hc_actions ADD CONSTRAINT hc_actions_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_budget_years ADD CONSTRAINT hc_budget_years_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_budget_years ADD CONSTRAINT hc_budget_years_step_id_fkey FOREIGN KEY (step_id) REFERENCES hc_action_steps(id) ON DELETE CASCADE;
ALTER TABLE public.hc_goals ADD CONSTRAINT hc_goals_first_seen_batch_id_fkey FOREIGN KEY (first_seen_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_goals ADD CONSTRAINT hc_goals_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_kpis ADD CONSTRAINT hc_kpis_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_kpis ADD CONSTRAINT hc_kpis_step_id_fkey FOREIGN KEY (step_id) REFERENCES hc_action_steps(id) ON DELETE CASCADE;
ALTER TABLE public.hc_quarterly_updates ADD CONSTRAINT hc_quarterly_updates_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES hc_import_batches(id) ON DELETE SET NULL;
ALTER TABLE public.hc_quarterly_updates ADD CONSTRAINT hc_quarterly_updates_period_code_fkey FOREIGN KEY (period_code) REFERENCES hc_periods(code);
ALTER TABLE public.hc_quarterly_updates ADD CONSTRAINT hc_quarterly_updates_step_id_fkey FOREIGN KEY (step_id) REFERENCES hc_action_steps(id) ON DELETE CASCADE;
ALTER TABLE public.hc_validation_issues ADD CONSTRAINT hc_validation_issues_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES hc_import_batches(id) ON DELETE CASCADE;
ALTER TABLE public.monthly_budget_snapshots ADD CONSTRAINT monthly_budget_snapshots_publication_id_fkey FOREIGN KEY (publication_id) REFERENCES monthly_snapshot_publications(id) ON DELETE CASCADE;
ALTER TABLE public.monthly_refresh_state ADD CONSTRAINT monthly_refresh_state_active_publication_id_fkey FOREIGN KEY (active_publication_id) REFERENCES monthly_snapshot_publications(id) ON DELETE SET NULL;
ALTER TABLE public.monthly_refresh_state ADD CONSTRAINT monthly_refresh_state_id_check CHECK ((id = 'singleton'::text));
ALTER TABLE public.monthly_snapshot_publications ADD CONSTRAINT monthly_snapshot_publications_status_check CHECK ((status = ANY (ARRAY['staged'::text, 'published'::text, 'incomplete'::text, 'invalidated'::text])));
ALTER TABLE public.monthly_unit_snapshots ADD CONSTRAINT monthly_unit_snapshots_publication_id_fkey FOREIGN KEY (publication_id) REFERENCES monthly_snapshot_publications(id) ON DELETE CASCADE;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.reports ADD CONSTRAINT reports_pillar_check CHECK (((pillar = ANY (ARRAY['PI'::text, 'PII'::text, 'PIII'::text, 'PIV'::text, 'PV'::text])) OR (pillar IS NULL)));
ALTER TABLE public.reports ADD CONSTRAINT scope_pillar_check CHECK ((((scope = 'university'::report_scope) AND (pillar IS NULL)) OR ((scope = 'per_pillar'::report_scope) AND (pillar IS NOT NULL))));
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE INDEX idx_monthly_refresh_attempts_month ON public.monthly_refresh_attempts USING btree (month, started_at DESC);
CREATE INDEX idx_monthly_unit_snapshots_lookup ON public.monthly_unit_snapshots USING btree (month, unit_id, view_type);
CREATE INDEX idx_user_session_snapshots_created_at ON public.user_session_snapshots USING btree (created_at DESC);
CREATE INDEX idx_user_session_snapshots_user_id ON public.user_session_snapshots USING btree (user_id);
CREATE INDEX monthly_refresh_attempts_token_hash ON public.monthly_refresh_attempts USING btree (lease_token_hash);
CREATE UNIQUE INDEX monthly_snapshot_publications_one_live_per_month ON public.monthly_snapshot_publications USING btree (month) WHERE (status = ANY (ARRAY['published'::text, 'incomplete'::text]));
CREATE UNIQUE INDEX monthly_snapshot_publications_single_staged ON public.monthly_snapshot_publications USING btree ((true)) WHERE (status = 'staged'::text);
CREATE INDEX monthly_snapshot_publications_status_month ON public.monthly_snapshot_publications USING btree (status, month DESC);
CREATE OR REPLACE FUNCTION public.get_auth_email_by_username(_username text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth_email
  FROM public.profiles
  WHERE username = lower(_username)
  LIMIT 1
$function$
;
CREATE OR REPLACE FUNCTION public.get_user_is_active(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT is_active FROM public.user_roles WHERE user_id = _user_id LIMIT 1),
    false
  )
$function$
;
CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role::text
  FROM public.user_roles
  WHERE user_id = _user_id
  LIMIT 1
$function$
;
CREATE OR REPLACE FUNCTION public.get_user_unit(_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT unit_id
  FROM public.user_roles
  WHERE user_id = _user_id
    AND is_active = true
  LIMIT 1
$function$
;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
      AND is_active = true
  )
$function$
;
CREATE OR REPLACE FUNCTION public.hc_can_read(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_user_id, 'admin'::app_role)
      OR public.has_role(_user_id, 'healthcare_admin'::app_role)
      OR public.has_role(_user_id, 'healthcare_executive'::app_role)
      OR public.has_role(_user_id, 'healthcare_viewer'::app_role)
$function$
;
CREATE OR REPLACE FUNCTION public.hc_can_write(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_user_id, 'admin'::app_role)
      OR public.has_role(_user_id, 'healthcare_admin'::app_role)
$function$
;
CREATE OR REPLACE FUNCTION public.snapshot_active_publication()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  p public.monthly_snapshot_publications;
  v_current text := public.snapshot_current_month();
BEGIN
  SELECT * INTO s FROM public.monthly_refresh_state WHERE id = 'singleton';
  SELECT * INTO p FROM public.monthly_snapshot_publications WHERE id = s.active_publication_id AND status = 'published';
  IF NOT FOUND THEN
    SELECT * INTO p FROM public.monthly_snapshot_publications WHERE status = 'published' ORDER BY month DESC, published_at DESC LIMIT 1;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  RETURN jsonb_build_object('id', p.id, 'month', p.month, 'published_at', p.published_at,
                            'total_units', p.total_units, 'succeeded_units', p.succeeded_units, 'budget_included', p.budget_included,
                            'current_month', v_current, 'is_current', p.month = v_current,
                            'refresh_status', s.current_status, 'next_retry_at', s.next_retry_at);
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_begin_run(p_triggered_by text DEFAULT 'cron'::text, p_ttl_seconds integer DEFAULT 600)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  v_now timestamptz;
  v_month text := public.snapshot_current_month();
  v_ttl int := greatest(1, least(coalesce(p_ttl_seconds, 600), 1800));
  v_trigger text := left(coalesce(nullif(btrim(p_triggered_by), ''), 'cron'), 60);
  v_token uuid := gen_random_uuid();
  v_epoch bigint;
  v_attempt_no int;
  v_attempt_id uuid;
  v_publication_id uuid;
  v_expected text[];
  v_existing uuid;
BEGIN
  PERFORM public.snapshot_internal_reap();
  SELECT * INTO s FROM public.monthly_refresh_state WHERE id = 'singleton' FOR UPDATE;
  v_now := clock_timestamp();

  IF s.lease_token IS NOT NULL AND s.lease_expires_at > v_now THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'lease_held', 'month', v_month,
                              'lease_expires_at', s.lease_expires_at, 'lease_epoch', s.lease_epoch);
  END IF;

  SELECT id INTO v_existing FROM public.monthly_snapshot_publications WHERE month = v_month AND status = 'published';
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'already_published', 'month', v_month, 'publication_id', v_existing);
  END IF;

  SELECT count(*) + 1 INTO v_attempt_no FROM public.monthly_refresh_attempts WHERE month = v_month;
  IF v_trigger IN ('cron', 'cron-retry') AND v_attempt_no > 60 THEN
    UPDATE public.monthly_refresh_state
       SET current_status = 'failed', next_retry_at = NULL, updated_at = v_now,
           last_error = 'Automatic retry limit (60 attempts) reached for ' || v_month || '. An admin can start a run manually.'
     WHERE id = 'singleton';
    RETURN jsonb_build_object('acquired', false, 'reason', 'retry_limit', 'month', v_month);
  END IF;

  SELECT array_agg(unit_id ORDER BY unit_id) INTO v_expected FROM public.snapshot_unit_registry WHERE is_active;
  IF v_expected IS NULL OR array_length(v_expected, 1) = 0 THEN
    RAISE EXCEPTION 'CONFIG_ERROR: the unit registry is empty' USING ERRCODE = 'SN005';
  END IF;

  v_epoch := s.lease_epoch + 1;
  INSERT INTO public.monthly_refresh_attempts (month, attempt_number, status, triggered_by, lease_epoch, lease_token_hash)
  VALUES (v_month, v_attempt_no, 'in_progress', v_trigger, v_epoch, md5(v_token::text))
  RETURNING id INTO v_attempt_id;

  INSERT INTO public.monthly_snapshot_publications (month, total_units, succeeded_units, budget_included, status, attempt_id, notes)
  VALUES (v_month, array_length(v_expected, 1), 0, false, 'staged', v_attempt_id, 'Staged: not visible to dashboards until validated.')
  RETURNING id INTO v_publication_id;

  UPDATE public.monthly_refresh_attempts SET publication_id = v_publication_id WHERE id = v_attempt_id;

  UPDATE public.monthly_refresh_state
     SET current_status = 'in_progress', last_attempt_at = v_now, attempts_this_month = v_attempt_no, next_retry_at = NULL,
         lease_token = v_token, lease_epoch = v_epoch, lease_ttl_seconds = v_ttl,
         lease_expires_at = v_now + make_interval(secs => v_ttl), lease_heartbeat_at = v_now,
         lease_attempt_id = v_attempt_id, lease_publication_id = v_publication_id, lease_month = v_month,
         updated_at = v_now
   WHERE id = 'singleton';

  RETURN jsonb_build_object('acquired', true, 'month', v_month, 'lease_token', v_token, 'lease_epoch', v_epoch,
                            'ttl_seconds', v_ttl, 'attempt_id', v_attempt_id, 'attempt_number', v_attempt_no,
                            'publication_id', v_publication_id, 'expected_units', to_jsonb(v_expected),
                            'max_unit_bytes', 8388608);
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_budget_payload_problem(p_payload jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pillar text;
  v_field text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN RETURN 'payload is not an object'; END IF;
  IF p_payload ? 'error' THEN RETURN 'source returned an error: ' || left(p_payload->>'error', 200); END IF;
  IF coalesce(p_payload->>'budgetUnavailable', 'false') = 'true' THEN RETURN 'budget is flagged unavailable'; END IF;
  IF coalesce(p_payload->>'stale', 'false') = 'true' THEN RETURN 'payload is a cached copy, not fresh from the source'; END IF;
  IF jsonb_typeof(p_payload->'pillars') IS DISTINCT FROM 'object' THEN RETURN 'payload has no pillars object'; END IF;
  FOREACH v_pillar IN ARRAY ARRAY['I', 'II', 'III', 'IV', 'V'] LOOP
    IF jsonb_typeof(p_payload->'pillars'->v_pillar) IS DISTINCT FROM 'object' THEN RETURN 'pillar ' || v_pillar || ' is missing'; END IF;
    FOREACH v_field IN ARRAY ARRAY['allocation', 'spent', 'committed', 'available'] LOOP
      IF jsonb_typeof(p_payload->'pillars'->v_pillar->v_field) IS DISTINCT FROM 'number' THEN
        RETURN 'pillar ' || v_pillar || ' has no numeric ' || v_field;
      END IF;
    END LOOP;
  END LOOP;
  IF jsonb_typeof(p_payload->'actionStepBudgets') IS DISTINCT FROM 'array' THEN RETURN 'payload has no actionStepBudgets array'; END IF;
  IF jsonb_array_length(p_payload->'actionStepBudgets') = 0 THEN RETURN 'actionStepBudgets is empty'; END IF;
  IF octet_length(p_payload::text) > 8388608 THEN RETURN 'payload is larger than the 8 MB limit'; END IF;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_current_month()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM')
$function$
;
CREATE OR REPLACE FUNCTION public.snapshot_fail_run(p_lease_token uuid, p_error text, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  v_result jsonb;
BEGIN
  s := public.snapshot_internal_require_lease(p_lease_token, true);
  PERFORM public.snapshot_internal_close_failed(s.lease_attempt_id, s.lease_publication_id,
                                                coalesce(nullif(btrim(p_error), ''), 'Unknown error'), p_details);
  v_result := public.snapshot_internal_schedule_retry(s.lease_month, coalesce(nullif(btrim(p_error), ''), 'Unknown error'), false);
  RETURN jsonb_build_object('ok', true) || v_result;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_guard_children()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
BEGIN
  IF coalesce(current_setting('app.snapshot_maintenance', true), '') = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status INTO v_status FROM public.monthly_snapshot_publications WHERE id = OLD.publication_id;
    IF v_status IS DISTINCT FROM 'staged' THEN
      RAISE EXCEPTION 'SNAPSHOT_GUARD: records of a % publication cannot be changed', coalesce(v_status, 'missing') USING ERRCODE = 'SN010';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status INTO v_status FROM public.monthly_snapshot_publications WHERE id = NEW.publication_id;
    IF v_status IS DISTINCT FROM 'staged' THEN
      RAISE EXCEPTION 'SNAPSHOT_GUARD: records can only be written to a staged publication (target is %)', coalesce(v_status, 'missing') USING ERRCODE = 'SN010';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_guard_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_maintenance boolean := coalesce(current_setting('app.snapshot_maintenance', true), '') = 'on';
  v_promoting boolean := coalesce(current_setting('app.snapshot_promoting', true), '') = 'on';
BEGIN
  IF v_maintenance THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'staged' THEN
      RAISE EXCEPTION 'SNAPSHOT_GUARD: a publication can only be created as staged (got %)', NEW.status USING ERRCODE = 'SN010';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'SNAPSHOT_GUARD: publication records are never deleted' USING ERRCODE = 'SN010';
  END IF;
  IF OLD.status <> 'staged' THEN
    RAISE EXCEPTION 'SNAPSHOT_GUARD: publication % is % and cannot be changed', OLD.id, OLD.status USING ERRCODE = 'SN010';
  END IF;
  IF NEW.status = 'published' AND NOT v_promoting THEN
    RAISE EXCEPTION 'SNAPSHOT_GUARD: only the validation and promotion function can publish a snapshot' USING ERRCODE = 'SN010';
  END IF;
  IF NEW.status NOT IN ('staged', 'published', 'invalidated') THEN
    RAISE EXCEPTION 'SNAPSHOT_GUARD: invalid transition staged -> %', NEW.status USING ERRCODE = 'SN010';
  END IF;
  IF NEW.month IS DISTINCT FROM OLD.month OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'SNAPSHOT_GUARD: publication identity cannot change' USING ERRCODE = 'SN010';
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_guard_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
BEGIN
  IF NEW.lease_epoch < OLD.lease_epoch THEN
    RAISE EXCEPTION 'SNAPSHOT_GUARD: the lease epoch never goes backwards' USING ERRCODE = 'SN010';
  END IF;
  IF NEW.active_publication_id IS DISTINCT FROM OLD.active_publication_id AND NEW.active_publication_id IS NOT NULL THEN
    SELECT status INTO v_status FROM public.monthly_snapshot_publications WHERE id = NEW.active_publication_id;
    IF v_status IS DISTINCT FROM 'published' THEN
      RAISE EXCEPTION 'SNAPSHOT_GUARD: the active publication must be a published one (target is %)', coalesce(v_status, 'missing') USING ERRCODE = 'SN010';
    END IF;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_heartbeat(p_lease_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  v_now timestamptz;
BEGIN
  s := public.snapshot_internal_require_lease(p_lease_token, false);
  v_now := clock_timestamp();
  UPDATE public.monthly_refresh_state
     SET lease_heartbeat_at = v_now, lease_expires_at = v_now + make_interval(secs => s.lease_ttl_seconds), updated_at = v_now
   WHERE id = 'singleton';
  RETURN jsonb_build_object('ok', true, 'lease_expires_at', v_now + make_interval(secs => s.lease_ttl_seconds));
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_internal_close_failed(p_attempt_id uuid, p_publication_id uuid, p_error text, p_details jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_manifest jsonb := '[]'::jsonb;
  v_units int := 0;
  v_budget int := 0;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF p_publication_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.monthly_snapshot_publications WHERE id = p_publication_id AND status = 'staged'
  ) THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('unit_id', u.unit_id, 'bytes', octet_length(u.payload::text), 'md5', md5(u.payload::text)) ORDER BY u.unit_id), '[]'::jsonb),
           count(*)
      INTO v_manifest, v_units
      FROM public.monthly_unit_snapshots u WHERE u.publication_id = p_publication_id;
    SELECT count(*) INTO v_budget FROM public.monthly_budget_snapshots WHERE publication_id = p_publication_id;
    DELETE FROM public.monthly_unit_snapshots WHERE publication_id = p_publication_id;
    DELETE FROM public.monthly_budget_snapshots WHERE publication_id = p_publication_id;
    UPDATE public.monthly_snapshot_publications
       SET status = 'invalidated', invalidated_at = v_now, invalidation_reason = left(p_error, 2000),
           succeeded_units = v_units, budget_included = false,
           notes = left('Not published: ' || p_error, 500),
           validation_details = jsonb_build_object('staged_units_at_failure', v_units, 'staged_budget_rows_at_failure', v_budget,
                                                   'staged_manifest', v_manifest, 'failure', coalesce(p_details, '{}'::jsonb))
     WHERE id = p_publication_id AND status = 'staged';
  END IF;
  IF p_attempt_id IS NOT NULL THEN
    UPDATE public.monthly_refresh_attempts
       SET status = 'failed', completed_at = v_now,
           duration_ms = least(2147483647, (extract(epoch FROM (v_now - started_at)) * 1000)::bigint)::int,
           error_message = left(p_error, 2000), units_succeeded = v_units,
           budget_status = CASE WHEN v_budget > 0 THEN 'staged, not published' ELSE coalesce(budget_status, 'not stored') END,
           details = details || jsonb_build_object('failure', coalesce(p_details, '{}'::jsonb))
     WHERE id = p_attempt_id AND status = 'in_progress';
  END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_internal_reap()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  v_now timestamptz := clock_timestamp();
  v_live boolean;
  v_reason text;
  v_month text;
  v_closed_attempts int := 0;
  v_closed_publications int := 0;
  r record;
BEGIN
  SELECT * INTO s FROM public.monthly_refresh_state WHERE id = 'singleton' FOR UPDATE;
  v_live := s.lease_token IS NOT NULL AND s.lease_expires_at > v_now;
  v_reason := CASE
    WHEN s.lease_token IS NOT NULL AND NOT v_live
      THEN format('Abandoned: the run stopped reporting (last heartbeat %s, lease expired %s).', s.lease_heartbeat_at, s.lease_expires_at)
    ELSE 'Abandoned: the run ended without reporting a result.' END;
  v_month := coalesce(s.lease_month, public.snapshot_current_month());

  FOR r IN
    SELECT a.id, a.month, a.publication_id FROM public.monthly_refresh_attempts a
     WHERE a.status = 'in_progress' AND (NOT v_live OR a.id <> s.lease_attempt_id)
  LOOP
    PERFORM public.snapshot_internal_close_failed(r.id, r.publication_id, v_reason, jsonb_build_object('detected_by', 'stale-attempt recovery'));
    v_closed_attempts := v_closed_attempts + 1;
    v_month := r.month;
  END LOOP;

  FOR r IN
    SELECT p.id, p.month FROM public.monthly_snapshot_publications p
     WHERE p.status = 'staged' AND (NOT v_live OR p.id <> s.lease_publication_id)
  LOOP
    PERFORM public.snapshot_internal_close_failed(NULL, r.id, v_reason, jsonb_build_object('detected_by', 'stale-attempt recovery'));
    v_closed_publications := v_closed_publications + 1;
  END LOOP;

  IF NOT v_live AND (s.lease_token IS NOT NULL OR s.current_status = 'in_progress' OR v_closed_attempts > 0) THEN
    PERFORM public.snapshot_internal_schedule_retry(v_month, v_reason, true);
    RETURN jsonb_build_object('reaped', true, 'reason', v_reason, 'closed_attempts', v_closed_attempts, 'closed_publications', v_closed_publications);
  END IF;
  RETURN jsonb_build_object('reaped', false, 'closed_attempts', v_closed_attempts, 'closed_publications', v_closed_publications);
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_internal_require_lease(p_lease_token uuid, p_allow_expired boolean)
 RETURNS monthly_refresh_state
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
BEGIN
  SELECT * INTO s FROM public.monthly_refresh_state WHERE id = 'singleton' FOR UPDATE;
  IF p_lease_token IS NULL OR s.lease_token IS NULL OR s.lease_token <> p_lease_token THEN
    RAISE EXCEPTION 'LEASE_LOST: this execution does not own the synchronization lease' USING ERRCODE = 'SN001';
  END IF;
  IF NOT p_allow_expired AND s.lease_expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'LEASE_EXPIRED: the synchronization lease expired at %', s.lease_expires_at USING ERRCODE = 'SN002';
  END IF;
  RETURN s;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_internal_schedule_retry(p_month text, p_error text, p_retry_now boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_attempts int;
  v_status text;
  v_next timestamptz;
BEGIN
  SELECT count(*) INTO v_attempts FROM public.monthly_refresh_attempts WHERE month = p_month;
  IF EXISTS (SELECT 1 FROM public.monthly_snapshot_publications WHERE month = p_month AND status = 'published') THEN
    v_status := 'success'; v_next := NULL;
  ELSIF v_attempts >= 60 THEN
    v_status := 'failed'; v_next := NULL;
  ELSE
    v_status := 'pending_retry';
    v_next := CASE WHEN p_retry_now THEN v_now
                   WHEN v_attempts < 12 THEN v_now + interval '30 minutes'
                   ELSE v_now + interval '3 hours' END;
  END IF;
  UPDATE public.monthly_refresh_state
     SET current_status = v_status, next_retry_at = v_next,
         last_error = CASE WHEN v_status = 'success' THEN NULL ELSE left(p_error, 2000) END,
         attempts_this_month = v_attempts,
         lease_token = NULL, lease_ttl_seconds = NULL, lease_expires_at = NULL, lease_heartbeat_at = NULL,
         lease_attempt_id = NULL, lease_publication_id = NULL, lease_month = NULL,
         updated_at = v_now
   WHERE id = 'singleton';
  RETURN jsonb_build_object('status', v_status, 'next_retry_at', v_next, 'attempts_this_month', v_attempts);
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_promote(p_lease_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  a public.monthly_refresh_attempts;
  v_now timestamptz;
  v_expected text[];
  v_missing text[];
  v_unexpected text[];
  v_invalid jsonb;
  v_rows int;
  v_distinct int;
  v_budget_rows int;
  v_budget_problem text;
  v_problems jsonb := '[]'::jsonb;
  v_manifest jsonb;
  v_total_bytes bigint;
BEGIN
  SELECT * INTO s FROM public.monthly_refresh_state WHERE id = 'singleton' FOR UPDATE;
  IF p_lease_token IS NULL OR s.lease_token IS NULL OR s.lease_token <> p_lease_token THEN
    -- A repeated call after a successful promotion is answered, not re-run.
    SELECT * INTO a FROM public.monthly_refresh_attempts WHERE lease_token_hash = md5(p_lease_token::text);
    IF FOUND AND a.status = 'success' AND EXISTS (
      SELECT 1 FROM public.monthly_snapshot_publications WHERE id = a.publication_id AND status = 'published'
    ) THEN
      RETURN jsonb_build_object('ok', true, 'already_promoted', true, 'publication_id', a.publication_id, 'month', a.month);
    END IF;
    RAISE EXCEPTION 'LEASE_LOST: this execution does not own the synchronization lease' USING ERRCODE = 'SN001';
  END IF;
  v_now := clock_timestamp();
  IF s.lease_expires_at <= v_now THEN
    RAISE EXCEPTION 'LEASE_EXPIRED: the synchronization lease expired at %', s.lease_expires_at USING ERRCODE = 'SN002';
  END IF;

  SELECT array_agg(unit_id ORDER BY unit_id) INTO v_expected FROM public.snapshot_unit_registry WHERE is_active;

  SELECT count(*), count(DISTINCT unit_id) INTO v_rows, v_distinct
    FROM public.monthly_unit_snapshots WHERE publication_id = s.lease_publication_id;
  SELECT array_agg(e ORDER BY e) INTO v_missing FROM unnest(v_expected) e
   WHERE NOT EXISTS (SELECT 1 FROM public.monthly_unit_snapshots u
                      WHERE u.publication_id = s.lease_publication_id AND u.unit_id = e AND u.view_type = 'all');
  SELECT array_agg(DISTINCT u.unit_id || CASE WHEN u.view_type <> 'all' THEN ' (' || u.view_type || ')' ELSE '' END) INTO v_unexpected
    FROM public.monthly_unit_snapshots u
   WHERE u.publication_id = s.lease_publication_id AND (u.view_type <> 'all' OR NOT (u.unit_id = ANY (v_expected)));
  SELECT jsonb_agg(jsonb_build_object('unit_id', u.unit_id, 'problem', public.snapshot_unit_payload_problem(u.payload)))
    INTO v_invalid
    FROM public.monthly_unit_snapshots u
   WHERE u.publication_id = s.lease_publication_id AND public.snapshot_unit_payload_problem(u.payload) IS NOT NULL;
  SELECT count(*) INTO v_budget_rows FROM public.monthly_budget_snapshots WHERE publication_id = s.lease_publication_id;
  IF v_budget_rows = 1 THEN
    SELECT public.snapshot_budget_payload_problem(payload) INTO v_budget_problem
      FROM public.monthly_budget_snapshots WHERE publication_id = s.lease_publication_id;
  END IF;

  IF v_missing IS NOT NULL THEN v_problems := v_problems || jsonb_build_object('check', 'missing_units', 'units', to_jsonb(v_missing)); END IF;
  IF v_unexpected IS NOT NULL THEN v_problems := v_problems || jsonb_build_object('check', 'unexpected_units', 'units', to_jsonb(v_unexpected)); END IF;
  IF v_rows <> v_distinct THEN v_problems := v_problems || jsonb_build_object('check', 'duplicate_units', 'rows', v_rows, 'distinct', v_distinct); END IF;
  IF v_invalid IS NOT NULL THEN v_problems := v_problems || jsonb_build_object('check', 'invalid_unit_payloads', 'units', v_invalid); END IF;
  IF v_budget_rows <> 1 THEN v_problems := v_problems || jsonb_build_object('check', 'budget_missing', 'budget_rows', v_budget_rows);
  ELSIF v_budget_problem IS NOT NULL THEN v_problems := v_problems || jsonb_build_object('check', 'budget_incomplete', 'problem', v_budget_problem); END IF;

  IF jsonb_array_length(v_problems) > 0 THEN
    -- Nothing is changed: the caller reports the failure with its lease.
    RETURN jsonb_build_object('ok', false, 'problems', v_problems);
  END IF;

  SELECT jsonb_agg(jsonb_build_object('unit_id', u.unit_id, 'bytes', octet_length(u.payload::text),
                                      'items', jsonb_array_length(u.payload->'data')) ORDER BY u.unit_id),
         sum(octet_length(u.payload::text))
    INTO v_manifest, v_total_bytes
    FROM public.monthly_unit_snapshots u WHERE u.publication_id = s.lease_publication_id;

  PERFORM set_config('app.snapshot_promoting', 'on', true);
  UPDATE public.monthly_snapshot_publications
     SET status = 'published', published_at = v_now, validated_at = v_now,
         total_units = array_length(v_expected, 1), succeeded_units = v_distinct, budget_included = true, notes = NULL,
         validation_details = jsonb_build_object('validated_by', 'snapshot_promote', 'lease_epoch', s.lease_epoch,
           'expected_units', array_length(v_expected, 1), 'unit_rows', v_rows, 'budget_rows', v_budget_rows,
           'unit_payload_bytes', v_total_bytes, 'units', v_manifest)
   WHERE id = s.lease_publication_id AND status = 'staged';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROMOTION_FAILED: the staged publication is no longer available' USING ERRCODE = 'SN006';
  END IF;
  PERFORM set_config('app.snapshot_promoting', 'off', true);

  UPDATE public.monthly_refresh_attempts
     SET status = 'success', completed_at = v_now,
         duration_ms = least(2147483647, (extract(epoch FROM (v_now - started_at)) * 1000)::bigint)::int,
         units_succeeded = v_distinct, units_failed = 0, budget_status = 'ok', error_message = NULL,
         details = details || jsonb_build_object('unit_payload_bytes', v_total_bytes)
   WHERE id = s.lease_attempt_id;

  UPDATE public.monthly_refresh_state
     SET current_status = 'success', active_month = s.lease_month, active_publication_id = s.lease_publication_id,
         last_success_at = v_now, next_retry_at = NULL, last_error = NULL,
         lease_token = NULL, lease_ttl_seconds = NULL, lease_expires_at = NULL, lease_heartbeat_at = NULL,
         lease_attempt_id = NULL, lease_publication_id = NULL, lease_month = NULL, updated_at = v_now
   WHERE id = 'singleton';

  RETURN jsonb_build_object('ok', true, 'already_promoted', false, 'publication_id', s.lease_publication_id,
                            'month', s.lease_month, 'units', v_distinct, 'unit_payload_bytes', v_total_bytes);
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_recovery_tick()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  v_now timestamptz;
  v_month text := public.snapshot_current_month();
BEGIN
  PERFORM public.snapshot_internal_reap();
  SELECT * INTO s FROM public.monthly_refresh_state WHERE id = 'singleton';
  v_now := clock_timestamp();
  IF s.lease_token IS NOT NULL AND s.lease_expires_at > v_now THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.monthly_snapshot_publications WHERE month = v_month AND status = 'published') THEN RETURN false; END IF;
  IF s.current_status = 'pending_retry' AND (s.next_retry_at IS NULL OR s.next_retry_at <= v_now) THEN RETURN true; END IF;
  -- The scheduled run for this month never started (no attempt recorded): start it.
  IF s.current_status IN ('success', 'idle')
     AND (v_now AT TIME ZONE 'UTC') >= date_trunc('month', v_now AT TIME ZONE 'UTC') + interval '2 hours 20 minutes'
     AND NOT EXISTS (SELECT 1 FROM public.monthly_refresh_attempts WHERE month = v_month) THEN
    RETURN true;
  END IF;
  RETURN false;
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_stage_budget(p_lease_token uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  v_now timestamptz;
  v_problem text;
  v_observed timestamptz;
BEGIN
  s := public.snapshot_internal_require_lease(p_lease_token, false);
  v_problem := public.snapshot_budget_payload_problem(p_payload);
  IF v_problem IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: budget: %', v_problem USING ERRCODE = 'SN004';
  END IF;
  v_now := clock_timestamp();
  v_observed := CASE WHEN p_payload->>'observedAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}' THEN (p_payload->>'observedAt')::timestamptz ELSE v_now END;

  INSERT INTO public.monthly_budget_snapshots (publication_id, month, payload, observed_at)
  VALUES (s.lease_publication_id, s.lease_month, p_payload, v_observed)
  ON CONFLICT (publication_id) DO UPDATE SET payload = EXCLUDED.payload, observed_at = EXCLUDED.observed_at;

  UPDATE public.monthly_refresh_state
     SET lease_heartbeat_at = v_now, lease_expires_at = v_now + make_interval(secs => s.lease_ttl_seconds), updated_at = v_now
   WHERE id = 'singleton';
  RETURN jsonb_build_object('ok', true, 'bytes', octet_length(p_payload::text),
                            'action_steps', jsonb_array_length(p_payload->'actionStepBudgets'));
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_stage_unit(p_lease_token uuid, p_unit_id text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.monthly_refresh_state;
  v_now timestamptz;
  v_problem text;
  v_observed timestamptz;
  v_staged int;
BEGIN
  s := public.snapshot_internal_require_lease(p_lease_token, false);
  IF NOT EXISTS (SELECT 1 FROM public.snapshot_unit_registry WHERE unit_id = p_unit_id AND is_active) THEN
    RAISE EXCEPTION 'INVALID_UNIT: "%" is not in the configured unit registry', p_unit_id USING ERRCODE = 'SN003';
  END IF;
  v_problem := public.snapshot_unit_payload_problem(p_payload);
  IF v_problem IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: unit %: %', p_unit_id, v_problem USING ERRCODE = 'SN004';
  END IF;
  v_now := clock_timestamp();
  v_observed := CASE WHEN p_payload->>'observedAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}' THEN (p_payload->>'observedAt')::timestamptz ELSE v_now END;

  INSERT INTO public.monthly_unit_snapshots (publication_id, month, unit_id, view_type, payload, observed_at)
  VALUES (s.lease_publication_id, s.lease_month, p_unit_id, 'all', p_payload, v_observed)
  ON CONFLICT (publication_id, unit_id, view_type)
  DO UPDATE SET payload = EXCLUDED.payload, observed_at = EXCLUDED.observed_at;

  UPDATE public.monthly_refresh_state
     SET lease_heartbeat_at = v_now, lease_expires_at = v_now + make_interval(secs => s.lease_ttl_seconds), updated_at = v_now
   WHERE id = 'singleton';
  SELECT count(*) INTO v_staged FROM public.monthly_unit_snapshots WHERE publication_id = s.lease_publication_id;
  RETURN jsonb_build_object('ok', true, 'unit_id', p_unit_id, 'bytes', octet_length(p_payload::text), 'staged_units', v_staged);
END $function$
;
CREATE OR REPLACE FUNCTION public.snapshot_unit_payload_problem(p_payload jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN RETURN 'payload is not an object'; END IF;
  IF p_payload ? 'error' THEN RETURN 'source returned an error: ' || left(p_payload->>'error', 200); END IF;
  IF coalesce(p_payload->>'stale', 'false') = 'true' THEN RETURN 'payload is a cached copy, not fresh from the source'; END IF;
  IF jsonb_typeof(p_payload->'data') IS DISTINCT FROM 'array' THEN RETURN 'payload has no data array'; END IF;
  IF jsonb_array_length(p_payload->'data') = 0 THEN RETURN 'data array is empty'; END IF;
  IF octet_length(p_payload::text) > 8388608 THEN RETURN 'payload is larger than the 8 MB per-unit limit'; END IF;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.update_reports_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.update_user_session_snapshots_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$
;
CREATE TRIGGER snapshot_guard_budget_rows BEFORE INSERT OR DELETE OR UPDATE ON public.monthly_budget_snapshots FOR EACH ROW EXECUTE FUNCTION snapshot_guard_children();
CREATE TRIGGER snapshot_guard_publication BEFORE INSERT OR DELETE OR UPDATE ON public.monthly_snapshot_publications FOR EACH ROW EXECUTE FUNCTION snapshot_guard_publication();
CREATE TRIGGER snapshot_guard_state BEFORE UPDATE ON public.monthly_refresh_state FOR EACH ROW EXECUTE FUNCTION snapshot_guard_state();
CREATE TRIGGER snapshot_guard_unit_rows BEFORE INSERT OR DELETE OR UPDATE ON public.monthly_unit_snapshots FOR EACH ROW EXECUTE FUNCTION snapshot_guard_children();
CREATE TRIGGER trg_user_session_snapshots_updated_at BEFORE UPDATE ON public.user_session_snapshots FOR EACH ROW EXECUTE FUNCTION update_user_session_snapshots_updated_at();
CREATE TRIGGER update_reports_updated_at BEFORE UPDATE ON public.reports FOR EACH ROW EXECUTE FUNCTION update_reports_updated_at();
ALTER TABLE public.contact_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_action_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_budget_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_quarterly_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_validation_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_job_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budget_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_refresh_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_refresh_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_snapshot_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_unit_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.snapshot_unit_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strategic_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_session_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can delete contact requests" ON public.contact_requests AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read contact requests" ON public.contact_requests AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can update contact requests" ON public.contact_requests AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Anyone can submit contact request" ON public.contact_requests AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK (((status = 'pending'::text) AND ((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 200)) AND ((char_length(btrim(email)) >= 1) AND (char_length(btrim(email)) <= 320)) AND ((char_length(btrim(message)) >= 1) AND (char_length(btrim(message)) <= 5000))));
CREATE POLICY "Healthcare admins can manage hc_action_steps" ON public.hc_action_steps AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_action_steps" ON public.hc_action_steps AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_actions" ON public.hc_actions AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_actions" ON public.hc_actions AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_budget_years" ON public.hc_budget_years AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_budget_years" ON public.hc_budget_years AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_config" ON public.hc_config AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_config" ON public.hc_config AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_goals" ON public.hc_goals AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_goals" ON public.hc_goals AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_import_batches" ON public.hc_import_batches AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_import_batches" ON public.hc_import_batches AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_kpis" ON public.hc_kpis AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_kpis" ON public.hc_kpis AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_periods" ON public.hc_periods AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_periods" ON public.hc_periods AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_quarterly_updates" ON public.hc_quarterly_updates AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_quarterly_updates" ON public.hc_quarterly_updates AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Healthcare admins can manage hc_validation_issues" ON public.hc_validation_issues AS PERMISSIVE FOR ALL TO authenticated USING (hc_can_write(auth.uid())) WITH CHECK (hc_can_write(auth.uid()));
CREATE POLICY "Healthcare users can read hc_validation_issues" ON public.hc_validation_issues AS PERMISSIVE FOR SELECT TO authenticated USING (hc_can_read(auth.uid()));
CREATE POLICY "Admins can read budget snapshots" ON public.monthly_budget_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read refresh attempts" ON public.monthly_refresh_attempts AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read refresh state" ON public.monthly_refresh_state AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read publications" ON public.monthly_snapshot_publications AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read unit snapshots" ON public.monthly_unit_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can manage profiles" ON public.profiles AS PERMISSIVE FOR ALL TO public USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read all profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can read own profile" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING ((user_id = auth.uid()));
CREATE POLICY "Admins can manage reports" ON public.reports AS PERMISSIVE FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Board members can read reports" ON public.reports AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(auth.uid(), 'board_member'::app_role) AND ((scope = 'university'::report_scope) OR (scope = 'per_pillar'::report_scope))));
CREATE POLICY "Pillar champions can read reports" ON public.reports AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'pillar_champion'::app_role));
CREATE POLICY "Unit users can read reports" ON public.reports AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(auth.uid(), 'unit_user'::app_role) AND ((scope = 'university'::report_scope) OR (scope = 'per_pillar'::report_scope) OR ((scope = 'per_unit'::report_scope) AND (unit_id = get_user_unit(auth.uid()))))));
CREATE POLICY "University viewers can read all reports" ON public.reports AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'university_viewer'::app_role));
CREATE POLICY "Admins can read unit registry" ON public.snapshot_unit_registry AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Authenticated users can insert snapshots" ON public.strategic_snapshots AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((captured_by = auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'university_viewer'::app_role) OR has_role(auth.uid(), 'board_member'::app_role))));
CREATE POLICY "Authorized roles can read strategic snapshots" ON public.strategic_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'university_viewer'::app_role) OR has_role(auth.uid(), 'board_member'::app_role)));
CREATE POLICY "Admins can manage roles" ON public.user_roles AS PERMISSIVE FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read all roles" ON public.user_roles AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can read own role" ON public.user_roles AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "Admins can view all session snapshots" ON public.user_session_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can create their own session snapshots" ON public.user_session_snapshots AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Users can delete their own session snapshots" ON public.user_session_snapshots AS PERMISSIVE FOR DELETE TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "Users can update their own session snapshots" ON public.user_session_snapshots AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Users can view their own session snapshots" ON public.user_session_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "Admins can delete report files" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'reports'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins can update report files" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'reports'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins can upload report files" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'reports'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Authorized users can read report files" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'reports'::text) AND (EXISTS ( SELECT 1
   FROM reports r
  WHERE ((r.file_path = objects.name) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'university_viewer'::app_role) OR has_role(auth.uid(), 'pillar_champion'::app_role) OR (has_role(auth.uid(), 'board_member'::app_role) AND (r.scope = ANY (ARRAY['university'::report_scope, 'per_pillar'::report_scope]))) OR (has_role(auth.uid(), 'unit_user'::app_role) AND ((r.scope = ANY (ARRAY['university'::report_scope, 'per_pillar'::report_scope])) OR ((r.scope = 'per_unit'::report_scope) AND (r.unit_id = get_user_unit(auth.uid())))))))))));
REVOKE ALL ON FUNCTION get_auth_email_by_username(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION get_auth_email_by_username(text) TO PUBLIC; GRANT EXECUTE ON FUNCTION get_auth_email_by_username(text) TO anon; GRANT EXECUTE ON FUNCTION get_auth_email_by_username(text) TO authenticated; GRANT EXECUTE ON FUNCTION get_auth_email_by_username(text) TO service_role;
REVOKE ALL ON FUNCTION get_user_is_active(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION get_user_is_active(uuid) TO PUBLIC; GRANT EXECUTE ON FUNCTION get_user_is_active(uuid) TO anon; GRANT EXECUTE ON FUNCTION get_user_is_active(uuid) TO authenticated; GRANT EXECUTE ON FUNCTION get_user_is_active(uuid) TO service_role;
REVOKE ALL ON FUNCTION get_user_role(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION get_user_role(uuid) TO PUBLIC; GRANT EXECUTE ON FUNCTION get_user_role(uuid) TO anon; GRANT EXECUTE ON FUNCTION get_user_role(uuid) TO authenticated; GRANT EXECUTE ON FUNCTION get_user_role(uuid) TO service_role;
REVOKE ALL ON FUNCTION get_user_unit(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION get_user_unit(uuid) TO PUBLIC; GRANT EXECUTE ON FUNCTION get_user_unit(uuid) TO anon; GRANT EXECUTE ON FUNCTION get_user_unit(uuid) TO authenticated; GRANT EXECUTE ON FUNCTION get_user_unit(uuid) TO service_role;
REVOKE ALL ON FUNCTION has_role(uuid,app_role) FROM PUBLIC; GRANT EXECUTE ON FUNCTION has_role(uuid,app_role) TO PUBLIC; GRANT EXECUTE ON FUNCTION has_role(uuid,app_role) TO anon; GRANT EXECUTE ON FUNCTION has_role(uuid,app_role) TO authenticated; GRANT EXECUTE ON FUNCTION has_role(uuid,app_role) TO service_role;
REVOKE ALL ON FUNCTION hc_can_read(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION hc_can_read(uuid) TO PUBLIC; GRANT EXECUTE ON FUNCTION hc_can_read(uuid) TO anon; GRANT EXECUTE ON FUNCTION hc_can_read(uuid) TO authenticated; GRANT EXECUTE ON FUNCTION hc_can_read(uuid) TO service_role;
REVOKE ALL ON FUNCTION hc_can_write(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION hc_can_write(uuid) TO PUBLIC; GRANT EXECUTE ON FUNCTION hc_can_write(uuid) TO anon; GRANT EXECUTE ON FUNCTION hc_can_write(uuid) TO authenticated; GRANT EXECUTE ON FUNCTION hc_can_write(uuid) TO service_role;
REVOKE ALL ON FUNCTION snapshot_active_publication() FROM PUBLIC; GRANT EXECUTE ON FUNCTION snapshot_active_publication() TO service_role;
REVOKE ALL ON FUNCTION snapshot_begin_run(text,integer) FROM PUBLIC; GRANT EXECUTE ON FUNCTION snapshot_begin_run(text,integer) TO service_role;
REVOKE ALL ON FUNCTION snapshot_budget_payload_problem(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_current_month() FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_fail_run(uuid,text,jsonb) FROM PUBLIC; GRANT EXECUTE ON FUNCTION snapshot_fail_run(uuid,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION snapshot_guard_children() FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_guard_publication() FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_guard_state() FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_heartbeat(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION snapshot_heartbeat(uuid) TO service_role;
REVOKE ALL ON FUNCTION snapshot_internal_close_failed(uuid,uuid,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_internal_reap() FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_internal_require_lease(uuid,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_internal_schedule_retry(text,text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_promote(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION snapshot_promote(uuid) TO service_role;
REVOKE ALL ON FUNCTION snapshot_recovery_tick() FROM PUBLIC;
REVOKE ALL ON FUNCTION snapshot_stage_budget(uuid,jsonb) FROM PUBLIC; GRANT EXECUTE ON FUNCTION snapshot_stage_budget(uuid,jsonb) TO service_role;
REVOKE ALL ON FUNCTION snapshot_stage_unit(uuid,text,jsonb) FROM PUBLIC; GRANT EXECUTE ON FUNCTION snapshot_stage_unit(uuid,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION snapshot_unit_payload_problem(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION update_reports_updated_at() FROM PUBLIC; GRANT EXECUTE ON FUNCTION update_reports_updated_at() TO PUBLIC; GRANT EXECUTE ON FUNCTION update_reports_updated_at() TO anon; GRANT EXECUTE ON FUNCTION update_reports_updated_at() TO authenticated; GRANT EXECUTE ON FUNCTION update_reports_updated_at() TO service_role;
REVOKE ALL ON FUNCTION update_user_session_snapshots_updated_at() FROM PUBLIC; GRANT EXECUTE ON FUNCTION update_user_session_snapshots_updated_at() TO PUBLIC; GRANT EXECUTE ON FUNCTION update_user_session_snapshots_updated_at() TO anon; GRANT EXECUTE ON FUNCTION update_user_session_snapshots_updated_at() TO authenticated; GRANT EXECUTE ON FUNCTION update_user_session_snapshots_updated_at() TO service_role;
-- Table privileges (from the table access lists)
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.contact_requests TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.contact_requests TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.contact_requests TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_action_steps TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_action_steps TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_action_steps TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_actions TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_actions TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_actions TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_budget_years TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_budget_years TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_budget_years TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_config TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_config TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_config TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_goals TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_goals TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_goals TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_import_batches TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_import_batches TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_import_batches TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_kpis TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_kpis TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_kpis TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_periods TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_periods TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_periods TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_quarterly_updates TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_quarterly_updates TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_quarterly_updates TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_validation_issues TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_validation_issues TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.hc_validation_issues TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.internal_job_tokens TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.internal_job_tokens TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.internal_job_tokens TO service_role;
GRANT MAINTAIN,SELECT ON public.monthly_budget_snapshots TO anon;
GRANT MAINTAIN,SELECT ON public.monthly_budget_snapshots TO authenticated;
GRANT MAINTAIN,SELECT ON public.monthly_budget_snapshots TO service_role;
GRANT MAINTAIN,SELECT ON public.monthly_refresh_attempts TO anon;
GRANT MAINTAIN,SELECT ON public.monthly_refresh_attempts TO authenticated;
GRANT MAINTAIN,SELECT ON public.monthly_refresh_attempts TO service_role;
GRANT MAINTAIN,SELECT ON public.monthly_refresh_state TO anon;
GRANT MAINTAIN,SELECT ON public.monthly_refresh_state TO authenticated;
GRANT MAINTAIN,SELECT ON public.monthly_refresh_state TO service_role;
GRANT MAINTAIN,SELECT ON public.monthly_snapshot_publications TO anon;
GRANT MAINTAIN,SELECT ON public.monthly_snapshot_publications TO authenticated;
GRANT MAINTAIN,SELECT ON public.monthly_snapshot_publications TO service_role;
GRANT MAINTAIN,SELECT ON public.monthly_unit_snapshots TO anon;
GRANT MAINTAIN,SELECT ON public.monthly_unit_snapshots TO authenticated;
GRANT MAINTAIN,SELECT ON public.monthly_unit_snapshots TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.profiles TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.profiles TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.profiles TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.reports TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.reports TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.reports TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.snapshot_unit_registry TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.snapshot_unit_registry TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.snapshot_unit_registry TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.strategic_snapshots TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.strategic_snapshots TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.strategic_snapshots TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.user_roles TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.user_roles TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.user_roles TO service_role;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.user_session_snapshots TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.user_session_snapshots TO authenticated;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE ON public.user_session_snapshots TO service_role;

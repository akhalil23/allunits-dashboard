-- =====================================================================
-- Monthly snapshot hardening: staged ingestion, validation, atomic
-- publication, lease + fencing, self-healing recovery.
-- University SP snapshot pipeline only. No Healthcare (hc_*) object,
-- auth object or scheduled job is touched by this migration.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Trusted unit registry (what a complete publication must contain)
-- ---------------------------------------------------------------------
CREATE TABLE public.snapshot_unit_registry (
  unit_id text PRIMARY KEY,
  is_active boolean NOT NULL DEFAULT true,
  added_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.snapshot_unit_registry TO authenticated;
GRANT SELECT ON public.snapshot_unit_registry TO service_role;
ALTER TABLE public.snapshot_unit_registry ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read unit registry" ON public.snapshot_unit_registry
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));

INSERT INTO public.snapshot_unit_registry (unit_id) VALUES
  ('GSR'),('SON'),('SArD'),('SOP'),('SOM'),('AKSOB'),('SOE'),('SAS'),('DIRA'),('CIL'),('Libraries'),
  ('BDGA'),('SDEM'),('IT'),('Facilities'),('Finance'),('UGRC'),('StratCom_Alumni'),('Advancement'),
  ('Provost'),('PwD'),('OfS'),('HR'),('Procurement'),('ADM'),('GC');

-- ---------------------------------------------------------------------
-- 2. Publication lifecycle columns. New rows are 'staged' by default and
--    are never visible to dashboards until promoted.
-- ---------------------------------------------------------------------
ALTER TABLE public.monthly_snapshot_publications
  ADD COLUMN status text NOT NULL DEFAULT 'staged',
  ADD COLUMN attempt_id uuid,
  ADD COLUMN validated_at timestamptz,
  ADD COLUMN validation_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN invalidated_at timestamptz,
  ADD COLUMN invalidation_reason text;

-- Classify existing rows from the records actually stored behind them.
UPDATE public.monthly_snapshot_publications p
SET status = CASE
      WHEN p.total_units > 0 AND ev.unit_rows = p.total_units AND ev.budget_rows = 1 THEN 'published'
      WHEN p.total_units > 0 AND ev.unit_rows = p.total_units THEN 'incomplete'
      ELSE 'invalidated' END,
    validated_at = CASE WHEN p.total_units > 0 AND ev.unit_rows = p.total_units AND ev.budget_rows = 1 THEN now() END,
    invalidated_at = CASE WHEN NOT (p.total_units > 0 AND ev.unit_rows = p.total_units) THEN now() END,
    invalidation_reason = CASE WHEN NOT (p.total_units > 0 AND ev.unit_rows = p.total_units)
      THEN 'Publication row was created but its unit and budget records were never stored (run ended without reporting). Row kept unchanged as evidence.' END,
    validation_details = jsonb_build_object(
      'classified_by', 'lifecycle backfill',
      'expected_units', p.total_units,
      'unit_rows', ev.unit_rows,
      'budget_rows', ev.budget_rows,
      'note', CASE
        WHEN p.total_units > 0 AND ev.unit_rows = p.total_units AND ev.budget_rows = 1 THEN 'All unit records and the budget snapshot are stored.'
        WHEN p.total_units > 0 AND ev.unit_rows = p.total_units THEN 'Historically incomplete: all unit records stored, budget snapshot missing. Not served to dashboards.'
        ELSE 'No usable records stored.' END)
FROM (
  SELECT x.id,
    (SELECT count(DISTINCT u.unit_id) FROM public.monthly_unit_snapshots u WHERE u.publication_id = x.id AND u.view_type = 'all') AS unit_rows,
    (SELECT count(*) FROM public.monthly_budget_snapshots b WHERE b.publication_id = x.id) AS budget_rows
  FROM public.monthly_snapshot_publications x
) ev
WHERE ev.id = p.id;

ALTER TABLE public.monthly_snapshot_publications
  ADD CONSTRAINT monthly_snapshot_publications_status_check
  CHECK (status IN ('staged', 'published', 'incomplete', 'invalidated'));

-- A month may have many failed (invalidated) runs but only one live record,
-- and only one run may be staged at any time.
ALTER TABLE public.monthly_snapshot_publications DROP CONSTRAINT monthly_snapshot_publications_month_key;
CREATE UNIQUE INDEX monthly_snapshot_publications_one_live_per_month
  ON public.monthly_snapshot_publications (month) WHERE status IN ('published', 'incomplete');
CREATE UNIQUE INDEX monthly_snapshot_publications_single_staged
  ON public.monthly_snapshot_publications ((true)) WHERE status = 'staged';
CREATE INDEX monthly_snapshot_publications_status_month
  ON public.monthly_snapshot_publications (status, month DESC);

ALTER TABLE public.monthly_refresh_attempts
  ADD COLUMN publication_id uuid,
  ADD COLUMN lease_epoch bigint,
  ADD COLUMN lease_token_hash text;
CREATE INDEX monthly_refresh_attempts_token_hash ON public.monthly_refresh_attempts (lease_token_hash);

ALTER TABLE public.monthly_refresh_state
  ADD COLUMN lease_token uuid,
  ADD COLUMN lease_epoch bigint NOT NULL DEFAULT 0,
  ADD COLUMN lease_ttl_seconds integer,
  ADD COLUMN lease_expires_at timestamptz,
  ADD COLUMN lease_heartbeat_at timestamptz,
  ADD COLUMN lease_attempt_id uuid,
  ADD COLUMN lease_publication_id uuid,
  ADD COLUMN lease_month text;

-- Point the single active-publication pointer at the newest complete publication.
-- current_status is deliberately left as it is: the pending month is not marked successful.
UPDATE public.monthly_refresh_state s
SET active_publication_id = p.id, active_month = p.month, updated_at = now()
FROM (SELECT id, month FROM public.monthly_snapshot_publications WHERE status = 'published' ORDER BY month DESC LIMIT 1) p
WHERE s.id = 'singleton';

-- ---------------------------------------------------------------------
-- 3. Writes only through the lease-checked functions below.
-- ---------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.monthly_snapshot_publications, public.monthly_unit_snapshots, public.monthly_budget_snapshots,
     public.monthly_refresh_state, public.monthly_refresh_attempts
  FROM anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Guards: published data is immutable; only the promotion function publishes.
--    Deliberate corrections must set app.snapshot_maintenance = 'on' in their own transaction.
-- ---------------------------------------------------------------------
CREATE FUNCTION public.snapshot_guard_publication() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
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
END $fn$;

CREATE TRIGGER snapshot_guard_publication
  BEFORE INSERT OR UPDATE OR DELETE ON public.monthly_snapshot_publications
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_guard_publication();

CREATE FUNCTION public.snapshot_guard_children() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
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
END $fn$;

CREATE TRIGGER snapshot_guard_unit_rows
  BEFORE INSERT OR UPDATE OR DELETE ON public.monthly_unit_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_guard_children();
CREATE TRIGGER snapshot_guard_budget_rows
  BEFORE INSERT OR UPDATE OR DELETE ON public.monthly_budget_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_guard_children();

CREATE FUNCTION public.snapshot_guard_state() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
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
END $fn$;

CREATE TRIGGER snapshot_guard_state
  BEFORE UPDATE ON public.monthly_refresh_state
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_guard_state();

-- ---------------------------------------------------------------------
-- 5. Validation helpers
-- ---------------------------------------------------------------------
CREATE FUNCTION public.snapshot_current_month() RETURNS text
LANGUAGE sql STABLE SET search_path TO 'public' AS $fn$
  SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM')
$fn$;

-- Returns NULL when a unit payload is acceptable, otherwise the reason.
CREATE FUNCTION public.snapshot_unit_payload_problem(p_payload jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $fn$
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN RETURN 'payload is not an object'; END IF;
  IF p_payload ? 'error' THEN RETURN 'source returned an error: ' || left(p_payload->>'error', 200); END IF;
  IF coalesce(p_payload->>'stale', 'false') = 'true' THEN RETURN 'payload is a cached copy, not fresh from the source'; END IF;
  IF jsonb_typeof(p_payload->'data') IS DISTINCT FROM 'array' THEN RETURN 'payload has no data array'; END IF;
  IF jsonb_array_length(p_payload->'data') = 0 THEN RETURN 'data array is empty'; END IF;
  IF octet_length(p_payload::text) > 8388608 THEN RETURN 'payload is larger than the 8 MB per-unit limit'; END IF;
  RETURN NULL;
END $fn$;

-- Returns NULL when a budget payload is complete, otherwise the reason.
CREATE FUNCTION public.snapshot_budget_payload_problem(p_payload jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $fn$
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
END $fn$;

-- ---------------------------------------------------------------------
-- 6. Internal helpers (never callable from outside)
-- ---------------------------------------------------------------------
-- Locks the state row and proves the caller owns the lease.
CREATE FUNCTION public.snapshot_internal_require_lease(p_lease_token uuid, p_allow_expired boolean)
RETURNS public.monthly_refresh_state
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- Ends one run as failed: keeps a manifest of what had been staged, drops the
-- partial payloads, invalidates the staged publication and records the attempt.
CREATE FUNCTION public.snapshot_internal_close_failed(p_attempt_id uuid, p_publication_id uuid, p_error text, p_details jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- Retry schedule: first 12 attempts of a month 30 minutes apart, then every 3 hours,
-- automatic retries stop after 60 attempts in a month.
CREATE FUNCTION public.snapshot_internal_schedule_retry(p_month text, p_error text, p_retry_now boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- Detects abandoned work: an expired lease, an 'in_progress' state nobody owns,
-- unfinished attempts and staged publications that no live lease owns.
CREATE FUNCTION public.snapshot_internal_reap() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- ---------------------------------------------------------------------
-- 7. Orchestrator API (backend only)
-- ---------------------------------------------------------------------
CREATE FUNCTION public.snapshot_begin_run(p_triggered_by text DEFAULT 'cron', p_ttl_seconds integer DEFAULT 600)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

CREATE FUNCTION public.snapshot_heartbeat(p_lease_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

CREATE FUNCTION public.snapshot_stage_unit(p_lease_token uuid, p_unit_id text, p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

CREATE FUNCTION public.snapshot_stage_budget(p_lease_token uuid, p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- Validates the staged publication against the registry and, only if everything
-- is complete, publishes it, moves the active pointer and closes the attempt:
-- one transaction, all or nothing.
CREATE FUNCTION public.snapshot_promote(p_lease_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- Reports a failed run. Only the lease owner can do this; an execution that
-- lost its lease cannot touch the newer run.
CREATE FUNCTION public.snapshot_fail_run(p_lease_token uuid, p_error text, p_details jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  s public.monthly_refresh_state;
  v_result jsonb;
BEGIN
  s := public.snapshot_internal_require_lease(p_lease_token, true);
  PERFORM public.snapshot_internal_close_failed(s.lease_attempt_id, s.lease_publication_id,
                                                coalesce(nullif(btrim(p_error), ''), 'Unknown error'), p_details);
  v_result := public.snapshot_internal_schedule_retry(s.lease_month, coalesce(nullif(btrim(p_error), ''), 'Unknown error'), false);
  RETURN jsonb_build_object('ok', true) || v_result;
END $fn$;

-- The one answer to "which publication do the dashboards read?".
CREATE FUNCTION public.snapshot_active_publication() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- Called by the 30-minute recovery job: cleans up abandoned work and says
-- whether a synchronization should be started now.
CREATE FUNCTION public.snapshot_recovery_tick() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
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
END $fn$;

-- ---------------------------------------------------------------------
-- 8. Who may run what
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.snapshot_guard_publication(), public.snapshot_guard_children(), public.snapshot_guard_state(),
  public.snapshot_current_month(), public.snapshot_unit_payload_problem(jsonb), public.snapshot_budget_payload_problem(jsonb),
  public.snapshot_internal_require_lease(uuid, boolean), public.snapshot_internal_close_failed(uuid, uuid, text, jsonb),
  public.snapshot_internal_schedule_retry(text, text, boolean), public.snapshot_internal_reap(),
  public.snapshot_begin_run(text, integer), public.snapshot_heartbeat(uuid), public.snapshot_stage_unit(uuid, text, jsonb),
  public.snapshot_stage_budget(uuid, jsonb), public.snapshot_promote(uuid), public.snapshot_fail_run(uuid, text, jsonb),
  public.snapshot_active_publication(), public.snapshot_recovery_tick()
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  public.snapshot_begin_run(text, integer), public.snapshot_heartbeat(uuid), public.snapshot_stage_unit(uuid, text, jsonb),
  public.snapshot_stage_budget(uuid, jsonb), public.snapshot_promote(uuid), public.snapshot_fail_run(uuid, text, jsonb),
  public.snapshot_active_publication()
  TO service_role;
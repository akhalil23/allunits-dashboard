-- Test-only helpers (never applied to production).
-- Rebuilds a known starting point: last month's snapshot is published and active, nothing is running.
CREATE OR REPLACE FUNCTION public.test_reset() RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_prev text := to_char((date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC') - interval '1 month'), 'YYYY-MM');
  v_pub uuid := '00000000-0000-4000-8000-000000000001';
BEGIN
  PERFORM set_config('app.snapshot_maintenance', 'on', true);
  UPDATE public.monthly_refresh_state SET active_publication_id = NULL WHERE id = 'singleton';
  DELETE FROM public.monthly_unit_snapshots;
  DELETE FROM public.monthly_budget_snapshots;
  DELETE FROM public.monthly_snapshot_publications;
  DELETE FROM public.monthly_refresh_attempts;
  INSERT INTO public.monthly_snapshot_publications (id, month, published_at, total_units, succeeded_units, budget_included, status, validated_at)
  VALUES (v_pub, v_prev, clock_timestamp() - interval '31 days', 26, 26, true, 'published', clock_timestamp() - interval '31 days');
  INSERT INTO public.monthly_unit_snapshots (publication_id, month, unit_id, view_type, payload)
  SELECT v_pub, v_prev, unit_id, 'all', jsonb_build_object('data', jsonb_build_array(jsonb_build_object('previous', true, 'unit', unit_id)), 'observedAt', '2026-01-01T00:00:00Z')
  FROM public.snapshot_unit_registry;
  INSERT INTO public.monthly_budget_snapshots (publication_id, month, payload)
  VALUES (v_pub, v_prev, public.test_budget_payload());
  INSERT INTO public.monthly_refresh_state (id) VALUES ('singleton') ON CONFLICT (id) DO NOTHING;
  UPDATE public.monthly_refresh_state
     SET current_status = 'success', active_month = v_prev, active_publication_id = v_pub, last_success_at = clock_timestamp() - interval '31 days',
         last_attempt_at = NULL, attempts_this_month = 0, next_retry_at = NULL, last_error = NULL,
         lease_token = NULL, lease_ttl_seconds = NULL, lease_expires_at = NULL, lease_heartbeat_at = NULL,
         lease_attempt_id = NULL, lease_publication_id = NULL, lease_month = NULL
   WHERE id = 'singleton';
  PERFORM set_config('app.snapshot_maintenance', 'off', true);
END $fn$;

CREATE OR REPLACE FUNCTION public.test_budget_payload() RETURNS jsonb LANGUAGE sql AS $fn$
  SELECT jsonb_build_object(
    'pillars', (SELECT jsonb_object_agg(p, jsonb_build_object('allocation', 100, 'spent', 10, 'unspent', 5, 'committed', 15, 'available', 85, 'year4', 50, 'year5', 50))
                FROM unnest(ARRAY['I','II','III','IV','V']) p),
    'actionStepBudgets', jsonb_build_array(jsonb_build_object('pillar', 'I', 'allocation', 100)),
    'observedAt', '2026-01-01T00:00:00Z', 'validationErrors', '[]'::jsonb)
$fn$;

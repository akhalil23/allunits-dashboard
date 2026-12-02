-- Synthetic records for the integrated tests (isolated database only). Nothing here is production data.
SET session_replication_role = replica;
-- The 26 registered units of the app's unit list.
INSERT INTO public.snapshot_unit_registry (unit_id) SELECT unnest(ARRAY['ADM','AKSOB','Advancement','BDGA','CIL','DIRA','Facilities','Finance','GC','GSR','HR','IT','Libraries','OfS',
  'Procurement','Provost','PwD','SAS','SArD','SDEM','SOE','SOM','SON','SOP','StratCom_Alumni','UGRC']) ON CONFLICT DO NOTHING;
INSERT INTO public.monthly_refresh_state (id) VALUES ('singleton') ON CONFLICT DO NOTHING;
SET session_replication_role = origin;

-- One published month, produced by the pipeline's own functions (stage every unit and the budget, then promote).
DO $$ DECLARE r jsonb; tok uuid; u text; pillars jsonb := '{}'::jsonb; p text; BEGIN
  r := public.snapshot_begin_run('isolated-fixture', 600);
  IF (r ->> 'acquired') IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'fixture: no lease: %', r; END IF;
  tok := (r ->> 'lease_token')::uuid;
  FOR u IN SELECT jsonb_array_elements_text(r -> 'expected_units') LOOP
    r := public.snapshot_stage_unit(tok, u, jsonb_build_object('data', jsonb_build_array(
           jsonb_build_object('unit', u, 'pillar', 'PI', 'goal', 'Synthetic goal', 'action', 'Synthetic action', 'step', 'Synthetic step for ' || u, 'status', 'In Progress', 'completion', 40),
           jsonb_build_object('unit', u, 'pillar', 'PII', 'goal', 'Synthetic goal', 'action', 'Synthetic action', 'step', 'Second synthetic step for ' || u, 'status', 'Completed', 'completion', 100)),
         'observedAt', now(), 'dataQuality', '{}'::jsonb));
  END LOOP;
  FOREACH p IN ARRAY ARRAY['I','II','III','IV','V'] LOOP
    pillars := pillars || jsonb_build_object(p, jsonb_build_object('allocation', 1000, 'spent', 100, 'unspent', 50, 'committed', 150, 'available', 850, 'year4', 500, 'year5', 500));
  END LOOP;
  r := public.snapshot_stage_budget(tok, jsonb_build_object('pillars', pillars, 'actionStepBudgets', jsonb_build_array(jsonb_build_object('pillar', 'I', 'allocation', 1000, 'spent', 100)),
         'observedAt', now(), 'validationErrors', '[]'::jsonb));
  r := public.snapshot_promote(tok);
  IF NOT EXISTS (SELECT 1 FROM public.monthly_snapshot_publications WHERE status = 'published') THEN RAISE EXCEPTION 'fixture: publication not promoted: %', r; END IF;
END $$;

-- Healthcare: two goals with an action, a step, an indicator and an update each (synthetic).
INSERT INTO public.hc_goals (code, title) VALUES (4, 'Second synthetic goal') ON CONFLICT DO NOTHING;
INSERT INTO public.hc_actions (goal_id, code, title) SELECT g.id, g.code || '.1', 'Synthetic action ' || g.code FROM public.hc_goals g;
INSERT INTO public.hc_action_steps (action_id, code, title) SELECT a.id, a.code || '.1', 'Synthetic step ' || a.code FROM public.hc_actions a;
INSERT INTO public.hc_quarterly_updates (step_id, period_code, status, execution_progress_pct) SELECT s.id, 'T1', 'On Track', 50 FROM public.hc_action_steps s;

-- Report files, read and changed AS THE CALLER so the storage rules decide (test database only).
CREATE FUNCTION public.zz_report_files() RETURNS text[] LANGUAGE sql SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(name ORDER BY name), '{}') FROM storage.objects WHERE bucket_id = 'reports' $$;
CREATE FUNCTION public.zz_put_report_file(p_name text) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
  BEGIN INSERT INTO storage.objects (bucket_id, name) VALUES ('reports', p_name); RETURN true; END $$;
CREATE FUNCTION public.zz_drop_report_file(p_name text) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
  DECLARE n integer; BEGIN DELETE FROM storage.objects WHERE bucket_id = 'reports' AND name = p_name; GET DIAGNOSTICS n = ROW_COUNT; RETURN n; END $$;
REVOKE ALL ON FUNCTION public.zz_report_files(), public.zz_put_report_file(text), public.zz_drop_report_file(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zz_report_files(), public.zz_put_report_file(text), public.zz_drop_report_file(text) TO authenticated, service_role;

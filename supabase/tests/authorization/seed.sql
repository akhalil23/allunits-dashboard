-- Synthetic accounts and records for the isolated authorization tests. No production account data.
CREATE FUNCTION public.zz_uid(n text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ select md5('authz-test-' || n)::uuid $$;
-- name, role (null = no role row), unit, active, sign-in domain
CREATE TEMP TABLE acct(n text, r text, u text, a boolean, e text);
INSERT INTO acct VALUES
 ('t_admin','admin',NULL,true,'t_admin.person@example.org'),
 ('t_viewer','university_viewer',NULL,true,'t_viewer@spdashboard.lau'),
 ('t_board','board_member',NULL,true,'t_board@sp-dashboard.internal'),
 ('t_pillar','pillar_champion',NULL,true,'t_pillar@sp-dashboard.internal'),
 ('t_unit_gsr','unit_user','GSR',true,'t_unit_gsr@spdashboard.lau'),
 ('t_unit_son','unit_user','SON',true,'t_unit_son@spdashboard.lau'),
 ('t_hc_admin','healthcare_admin',NULL,true,'t_hc_admin@sp-dashboard.internal'),
 ('t_hc_exec','healthcare_executive',NULL,true,'t_hc_exec@sp-dashboard.internal'),
 ('t_hc_viewer','healthcare_viewer',NULL,true,'t_hc_viewer@sp-dashboard.internal'),
 ('t_inactive','unit_user','GSR',false,'t_inactive@spdashboard.lau'),
 ('t_inactive_admin','admin',NULL,false,'t_inactive_admin@spdashboard.lau'),
 ('t_norole',NULL,NULL,true,'t_norole@spdashboard.lau'),
 ('t_nounit','unit_user',NULL,true,'t_nounit@spdashboard.lau'),
 ('t_tworoles','unit_user','GSR',true,'t_tworoles@spdashboard.lau');
INSERT INTO auth.users (id, email, encrypted_password)
  SELECT public.zz_uid(n), e, extensions.crypt('Pw-' || n || '-1!', extensions.gen_salt('bf', 4)) FROM acct;
INSERT INTO public.profiles (user_id, username, auth_email, display_name) SELECT public.zz_uid(n), n, e, n FROM acct;
INSERT INTO public.user_roles (user_id, role, unit_id, is_active) SELECT public.zz_uid(n), r::public.app_role, u, a FROM acct WHERE r IS NOT NULL;
INSERT INTO public.user_roles (user_id, role, unit_id, is_active) VALUES (public.zz_uid('t_tworoles'), 'university_viewer', NULL, true);

-- Sign-in stand-in helpers (test database only; service key only).
CREATE FUNCTION public.zz_test_sign_in(p_email text, p_password text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', id, 'email', email) FROM auth.users
   WHERE email = lower(p_email) AND encrypted_password = extensions.crypt(p_password, encrypted_password) $$;
CREATE FUNCTION public.zz_test_set_password(p_user uuid, p_password text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
  BEGIN UPDATE auth.users SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 4)) WHERE id = p_user; RETURN FOUND; END $$;
CREATE FUNCTION public.zz_test_user(p_user uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', id, 'email', email) FROM auth.users WHERE id = p_user $$;
REVOKE ALL ON FUNCTION public.zz_test_sign_in(text, text), public.zz_test_set_password(uuid, text), public.zz_test_user(uuid), public.zz_uid(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zz_test_sign_in(text, text), public.zz_test_set_password(uuid, text), public.zz_test_user(uuid) TO service_role;

INSERT INTO public.internal_job_tokens (name, token) VALUES ('monthly-refresh', 'isolated-test-job-token');
INSERT INTO public.contact_requests (name, email, message) VALUES ('Test Person', 'test@example.org', 'Synthetic request');
INSERT INTO public.reports (reporting_period, scope, report_type, pillar, title, file_path, uploaded_by, unit_id) VALUES
 ('mid_year','university','executive',NULL,'University report','university/u.pdf',public.zz_uid('t_admin'),NULL),
 ('mid_year','per_pillar','full','PI','Pillar I report','pillar/p1.pdf',public.zz_uid('t_admin'),NULL);
-- Per-unit reports cannot be stored: production's scope_pillar_check only admits university and per-pillar rows.
INSERT INTO storage.objects (bucket_id, name) SELECT 'reports', file_path FROM public.reports;
INSERT INTO storage.objects (bucket_id, name) VALUES ('reports', 'orphan/not-listed.pdf');
INSERT INTO public.strategic_snapshots (captured_by, reporting_cycle, academic_year, term) VALUES (public.zz_uid('t_viewer'), 'c', '2026-2027', 'mid_year');
INSERT INTO public.user_session_snapshots (user_id, academic_year, term, reporting_cycle, label) VALUES
 (public.zz_uid('t_viewer'), '2026-2027', 'mid_year', 'c', 'viewer session'),
 (public.zz_uid('t_board'), '2026-2027', 'mid_year', 'c', 'board session');

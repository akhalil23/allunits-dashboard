-- Database rules of the account-creation guard. Every case runs inside a block that is rolled back.
\set ON_ERROR_STOP on
CREATE OR REPLACE FUNCTION pg_temp.try_insert(_label text, _expect boolean, _email text, _sso boolean, _provider text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE ok boolean := true;
BEGIN
  BEGIN
    INSERT INTO auth.users(id, instance_id, aud, role, email, is_sso_user, raw_app_meta_data)
      VALUES (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', _email, _sso, jsonb_build_object('provider', _provider));
    RAISE EXCEPTION 'undo' USING ERRCODE = 'P0099';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN ok := true; WHEN insufficient_privilege THEN ok := false; END;
  IF ok IS DISTINCT FROM _expect THEN RAISE EXCEPTION 'FAILED: % (created=%, expected=%)', _label, ok, _expect; END IF;
  RAISE NOTICE 'ok   %', _label;
END $$;
DO $$
DECLARE prov text := 'sso:7c6b5d00-3420-4ce8-929c-2bc22e860e46'; r text;
BEGIN
  PERFORM pg_temp.try_insert('allowlisted institutional identity through the registered provider is created', true, 'elias.bouantoun@lau.edu.lb', true, prov);
  PERFORM pg_temp.try_insert('same identity in another letter case is created', true, 'Elias.Bouantoun@LAU.edu.lb', true, prov);
  PERFORM pg_temp.try_insert('another institutional identity is refused', false, 'someone.else@lau.edu.lb', true, prov);
  PERFORM pg_temp.try_insert('allowlisted identity through a different provider is refused', false, 'elias.bouantoun@lau.edu.lb', true, 'sso:00000000-0000-4000-8000-000000000001');
  PERFORM pg_temp.try_insert('forged provider label on a non-institutional sign-up is refused', false, 'elias.bouantoun@lau.edu.lb', false, prov);
  PERFORM pg_temp.try_insert('password sign-up with the allowlisted address is refused', false, 'elias.bouantoun@lau.edu.lb', false, 'email');
  PERFORM pg_temp.try_insert('password sign-up without a ticket is refused', false, 'intruder@example.org', false, 'email');
  PERFORM pg_temp.try_insert('anonymous account without an address is refused', false, NULL, false, '');
  INSERT INTO public.sp_hub_provision_ticket(email, created_by) VALUES ('ticketed@spdashboard.lau', gen_random_uuid());
  PERFORM pg_temp.try_insert('account with a valid ticket is created', true, 'ticketed@spdashboard.lau', false, 'email');
  UPDATE public.sp_hub_provision_ticket SET expires_at = now() - interval '1 second';
  PERFORM pg_temp.try_insert('account with an expired ticket is refused', false, 'ticketed@spdashboard.lau', false, 'email');
  DELETE FROM public.sp_hub_provision_ticket;
  UPDATE public.sp_hub_sso_allowlist SET active = false;
  PERFORM pg_temp.try_insert('deactivated allowlist entry is refused', false, 'elias.bouantoun@lau.edu.lb', true, prov);
  UPDATE public.sp_hub_sso_allowlist SET active = true, expires_at = now() - interval '1 second';
  PERFORM pg_temp.try_insert('expired allowlist entry is refused', false, 'elias.bouantoun@lau.edu.lb', true, prov);
  UPDATE public.sp_hub_sso_allowlist SET expires_at = '2027-01-15T00:00:00Z';
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_table_privilege(r, 'public.sp_hub_sso_allowlist', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege(r, 'public.sp_hub_provision_ticket', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
       OR has_table_privilege(r, 'public.sp_hub_auth_guard_setting', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_function_privilege(r, 'public.sp_hub_guard_account_creation()', 'EXECUTE')
    THEN RAISE EXCEPTION 'FAILED: % holds a privilege on the guard', r; END IF;
  END LOOP;
  RAISE NOTICE 'ok   visitors and signed-in accounts hold no privilege on the allowlist, tickets, setting or guard';
  IF (SELECT count(*) FROM public.sp_hub_sso_allowlist) <> 1 OR NOT EXISTS (SELECT 1 FROM public.sp_hub_sso_allowlist WHERE email = 'elias.bouantoun@lau.edu.lb' AND sso_provider_id = '7c6b5d00-3420-4ce8-929c-2bc22e860e46' AND active)
  THEN RAISE EXCEPTION 'FAILED: allowlist is not exactly the one authorized identity'; END IF;
  RAISE NOTICE 'ok   the allowlist holds exactly the one authorized identity';
  RAISE NOTICE 'rules: all passed';
END $$;

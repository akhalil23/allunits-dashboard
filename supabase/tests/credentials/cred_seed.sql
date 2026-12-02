-- Makes the synthetic accounts usable by the real sign-in service and reproduces the production
-- weakness on three of them (password equal to the username). No production account data.
UPDATE auth.users SET aud = 'authenticated', role = 'authenticated', instance_id = '00000000-0000-0000-0000-000000000000',
  email_confirmed_at = now(), confirmation_token = '', recovery_token = '', email_change_token_new = '', email_change = '',
  email_change_token_current = '', phone_change = '', phone_change_token = '', reauthentication_token = '',
  raw_app_meta_data = '{"provider":"email","providers":["email"]}', raw_user_meta_data = '{}', created_at = now(), updated_at = now();
INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
  SELECT gen_random_uuid(), id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now() FROM auth.users;
UPDATE auth.users u SET encrypted_password = extensions.crypt(p.username, extensions.gen_salt('bf', 4))
  FROM public.profiles p WHERE p.user_id = u.id AND p.username IN ('t_unit_son', 't_board', 't_pillar');
-- Reads used by the tests only (service key only).
CREATE FUNCTION public.zz_sessions(p_user uuid) RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT count(*)::integer FROM auth.sessions WHERE user_id = p_user $$;
CREATE FUNCTION public.zz_table_md5(p_table text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
  DECLARE h text; BEGIN EXECUTE format('SELECT md5(coalesce(string_agg(t::text, E''\n'' ORDER BY t::text), '''')) FROM public.%I t', p_table) INTO h; RETURN h; END $$;
REVOKE ALL ON FUNCTION public.zz_sessions(uuid), public.zz_table_md5(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zz_sessions(uuid), public.zz_table_md5(text) TO service_role;
-- A little Healthcare content so Healthcare reads return rows (synthetic).
INSERT INTO public.hc_periods (code, label, sort_order, is_current) VALUES ('T1', 'Test period', 1, true);
INSERT INTO public.hc_goals (code, title) VALUES (3, 'Synthetic goal');

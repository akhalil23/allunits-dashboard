-- Extra synthetic accounts for the integrated tests. No production account data.
-- t_fresh1..5 hold no role at all: they receive access only through the Access Management Center.
-- t_bridge is a unit account changed through the existing account administration path.
INSERT INTO auth.users (id, email, encrypted_password)
  SELECT public.zz_uid(n), n || '@spdashboard.lau', extensions.crypt('Pw-' || n || '-1!', extensions.gen_salt('bf', 4))
    FROM unnest(ARRAY['t_fresh1','t_fresh2','t_fresh3','t_fresh4','t_fresh5','t_bridge']) n;
INSERT INTO public.profiles (user_id, username, auth_email, display_name)
  SELECT public.zz_uid(n), n, n || '@spdashboard.lau', initcap(replace(n, '_', ' ')) FROM unnest(ARRAY['t_fresh1','t_fresh2','t_fresh3','t_fresh4','t_fresh5','t_bridge']) n;
INSERT INTO public.user_roles (user_id, role, unit_id, is_active) VALUES (public.zz_uid('t_bridge'), 'unit_user', 'SON', true);

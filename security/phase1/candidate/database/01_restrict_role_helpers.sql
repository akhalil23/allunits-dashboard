-- Phase 1 security hardening, script 1 of 3 (NOT applied to production; deployment needs separate approval).
-- Role and account helpers can no longer be called without signing in, and a signed-in
-- user can only ask about their own account. Administrators, backend services and direct
-- database sessions (schedules, maintenance) keep asking about any account.
-- No table, column, data, snapshot object or schedule is changed.

-- Who may ask about an account: the account itself, an active administrator, a backend
-- service, or a direct database session (no API request context).
CREATE OR REPLACE FUNCTION public.authz_may_inspect(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _user_id IS NOT NULL AND (
    _user_id = auth.uid()
    OR coalesce(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NULL AND coalesce(auth.role(), '') NOT IN ('anon', 'authenticated'))
    OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'::public.app_role AND is_active = true)
  )
$function$;
REVOKE ALL ON FUNCTION public.authz_may_inspect(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.authz_may_inspect(_user_id) AND EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
      AND is_active = true
  )
$function$;

CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role::text
  FROM public.user_roles
  WHERE user_id = _user_id
    AND public.authz_may_inspect(_user_id)
  LIMIT 1
$function$;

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
    AND public.authz_may_inspect(_user_id)
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.get_user_is_active(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT is_active FROM public.user_roles WHERE user_id = _user_id AND public.authz_may_inspect(_user_id) LIMIT 1),
    false
  )
$function$;

-- Not callable without signing in. (hc_can_read / hc_can_write keep their definitions; they rely on has_role.)
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_unit(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_is_active(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.hc_can_read(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.hc_can_write(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role), public.get_user_role(uuid), public.get_user_unit(uuid),
  public.get_user_is_active(uuid), public.hc_can_read(uuid), public.hc_can_write(uuid) TO authenticated, service_role;

-- Trigger functions are run by the database, never called through the API.
REVOKE EXECUTE ON FUNCTION public.update_reports_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_user_session_snapshots_updated_at() FROM PUBLIC, anon, authenticated;

-- Profile rules applied to signed-in users only (same conditions as before).
ALTER POLICY "Admins can manage profiles" ON public.profiles TO authenticated;
ALTER POLICY "Admins can read all profiles" ON public.profiles TO authenticated;
ALTER POLICY "Users can read own profile" ON public.profiles TO authenticated;

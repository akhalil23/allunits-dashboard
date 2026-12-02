-- Rollback of 04_credential_safeguards.sql. Roll back the app and the backend functions first.
-- Restores the Step A role check and removes the gate. The credential state and its log are
-- kept (history is preserved); they simply stop being consulted. Passwords are not touched:
-- a temporary password that was issued stays the account's password.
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
DROP POLICY IF EXISTS "Credential gate for session snapshots" ON public.user_session_snapshots;

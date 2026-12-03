-- Rollback of 04_credential_safeguards.sql. Run in ONE transaction, as the last step of a rollback.
--
-- Order of a rollback (no step may be taken out of order):
--   0. SELECT public.credential_rollback_begin();   -- refuses while any account is locked; otherwise pauses credential changes
--   1. the "require current password" sign-in setting off   2. the app   3. the backend functions   4. this script
-- Step 0 comes before the app and the functions because the earlier function versions do not know the
-- lock: redeployed while an account is locked, they would answer it. While step 0 refuses, NO layer is
-- rolled back; the fault is corrected forward and the locked accounts are resolved (owner sets a password,
-- or a new temporary password is issued). To abandon a rollback after step 0: SELECT public.credential_rollback_abort();
--
-- This script restores the Step A role check and removes the gate. The credential state and its log are
-- kept; they stop being consulted. Passwords are not touched, so completed rotations stay as they are.
DO $guard$
DECLARE started timestamptz; b jsonb;
BEGIN
  SELECT c.rollback_started_at INTO started FROM public.credential_control c FOR UPDATE;
  IF started IS NULL THEN
    RAISE EXCEPTION '04_rollback refused, nothing changed: begin with SELECT public.credential_rollback_begin(), before the app and the functions are rolled back';
  END IF;
  LOCK TABLE public.account_credentials IN SHARE ROW EXCLUSIVE MODE;
  b := public.credential_rollback_blockers();
  IF (b->>'blocked')::boolean THEN
    RAISE EXCEPTION '04_rollback refused, nothing changed: %', b;
  END IF;
END $guard$;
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

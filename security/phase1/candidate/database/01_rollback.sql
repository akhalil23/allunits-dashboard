-- Rollback of script 1 that does NOT reopen public access: it only removes the
-- "own account only" condition for signed-in users, in case a legitimate signed-in
-- path fails. Helpers stay closed to callers who are not signed in.
CREATE OR REPLACE FUNCTION public.authz_may_inspect(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT _user_id IS NOT NULL AND coalesce(auth.role(), '') <> 'anon' $function$;

-- Phase 1 security hardening, script 3 of 3 (NOT applied to production).
-- Deploy only after the new login page is published and open browser tabs have had time
-- to reload: the old login page still calls this lookup.
REVOKE EXECUTE ON FUNCTION public.get_auth_email_by_username(text) FROM PUBLIC, anon, authenticated;

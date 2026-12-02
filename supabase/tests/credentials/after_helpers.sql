-- Test-only helper for the "after" database (service key only): makes a temporary password expire.
CREATE FUNCTION public.zz_expire_temporary(p_user uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.account_credentials SET temporary_expires_at = now() - interval '1 minute' WHERE user_id = p_user $$;
REVOKE ALL ON FUNCTION public.zz_expire_temporary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zz_expire_temporary(uuid) TO service_role;

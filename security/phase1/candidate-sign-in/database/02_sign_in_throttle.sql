-- Phase 1 security hardening, script 2 of 3 (NOT applied to production). Independently deployable with the
-- backend sign-in step. Stores only one-way hashes of the username and network address of sign-in attempts,
-- never a password or token, and is reachable by the backend service only.
CREATE TABLE public.sign_in_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username_hash text NOT NULL,
  ip_hash text NOT NULL,
  succeeded boolean NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.sign_in_attempts TO service_role;
ALTER TABLE public.sign_in_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX sign_in_attempts_username_idx ON public.sign_in_attempts (username_hash, attempted_at);
CREATE INDEX sign_in_attempts_ip_idx ON public.sign_in_attempts (ip_hash, attempted_at);

-- True when another attempt is allowed. Limits count failed attempts in the last 15 minutes:
-- 5 for the same username from the same address, 20 for a username overall, 30 for an address overall.
CREATE FUNCTION public.sign_in_allowed(p_username_hash text, p_ip_hash text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (SELECT count(*) FROM public.sign_in_attempts WHERE NOT succeeded AND attempted_at > now() - interval '15 minutes'
            AND username_hash = p_username_hash AND ip_hash = p_ip_hash) < 5
     AND (SELECT count(*) FROM public.sign_in_attempts WHERE NOT succeeded AND attempted_at > now() - interval '15 minutes'
            AND username_hash = p_username_hash) < 20
     AND (SELECT count(*) FROM public.sign_in_attempts WHERE NOT succeeded AND attempted_at > now() - interval '15 minutes'
            AND ip_hash = p_ip_hash) < 30
$function$;

CREATE FUNCTION public.sign_in_record(p_username_hash text, p_ip_hash text, p_succeeded boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF p_succeeded THEN
    DELETE FROM public.sign_in_attempts WHERE username_hash = p_username_hash AND ip_hash = p_ip_hash AND NOT succeeded;
  END IF;
  INSERT INTO public.sign_in_attempts (username_hash, ip_hash, succeeded) VALUES (p_username_hash, p_ip_hash, p_succeeded);
  DELETE FROM public.sign_in_attempts WHERE attempted_at < now() - interval '1 day';
END $function$;
REVOKE ALL ON FUNCTION public.sign_in_allowed(text, text), public.sign_in_record(text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sign_in_allowed(text, text), public.sign_in_record(text, text, boolean) TO service_role;

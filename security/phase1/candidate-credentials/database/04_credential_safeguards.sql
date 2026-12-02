-- Credential safeguards (NOT applied to production; deployment needs separate approval).
-- Adds a per-account credential state, an append-only credential log and one gate that
-- every role check passes through. An account with no state row behaves exactly as today.
-- No existing table, column, row, snapshot object, Healthcare object or schedule is changed.

-- 1. Credential state: written only by the functions below, never by a browser.
CREATE TABLE public.account_credentials (
  user_id uuid PRIMARY KEY,
  must_change_password boolean NOT NULL DEFAULT false,
  temporary_expires_at timestamptz,
  sessions_valid_after timestamptz,
  password_set_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.account_credentials TO authenticated, service_role;
ALTER TABLE public.account_credentials ENABLE ROW LEVEL SECURITY;

-- 2. Credential log: append-only, written in the same transaction as the state change.
CREATE TABLE public.credential_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  actor_id uuid,
  event text NOT NULL CHECK (event IN ('temporary_password_issued', 'password_changed', 'sessions_revoked', 'change_refused')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX credential_events_user_created_idx ON public.credential_events (user_id, created_at DESC);
GRANT SELECT ON public.credential_events TO authenticated, service_role;
ALTER TABLE public.credential_events ENABLE ROW LEVEL SECURITY;

-- 3. The state of one account for one session: 'ok', 'password_change_required' or 'session_revoked'.
--    A session counts only when it still exists and was opened after the last credential change.
CREATE FUNCTION public.credential_state(_user_id uuid, _session_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN c.user_id IS NULL THEN 'ok'
    WHEN c.must_change_password THEN 'password_change_required'
    WHEN c.sessions_valid_after IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM auth.sessions s
       WHERE s.id = _session_id AND s.user_id = _user_id AND s.created_at >= c.sessions_valid_after
    ) THEN 'session_revoked'
    ELSE 'ok'
  END
  FROM (SELECT 1) one LEFT JOIN public.account_credentials c ON c.user_id = _user_id
$function$;
REVOKE ALL ON FUNCTION public.credential_state(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credential_state(uuid, uuid) TO service_role;

-- 4. The gate used inside database rules. It only ever answers about the caller's own
--    account and session; asked about anyone else it says nothing (true).
CREATE FUNCTION public.credential_ok(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _user_id IS DISTINCT FROM auth.uid()
      OR public.credential_state(_user_id, CASE
           WHEN (auth.jwt() ->> 'session_id') ~ '^[0-9a-fA-F-]{36}$' THEN (auth.jwt() ->> 'session_id')::uuid END) = 'ok'
$function$;
REVOKE ALL ON FUNCTION public.credential_ok(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.credential_ok(uuid) TO authenticated, service_role;

-- 5. Every role check now also passes the gate. The role part is identical to Step A.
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
  ) AND (
    -- The gate, written inline (same rule as credential_ok) so an account without a credential
    -- record costs one index lookup. It applies to the caller's own account only.
    _user_id IS DISTINCT FROM auth.uid() OR NOT EXISTS (
      SELECT 1 FROM public.account_credentials c
       WHERE c.user_id = _user_id
         AND (c.must_change_password
              OR (c.sessions_valid_after IS NOT NULL AND NOT EXISTS (
                    SELECT 1 FROM auth.sessions s
                     WHERE s.id = CASE WHEN (auth.jwt() ->> 'session_id') ~ '^[0-9a-fA-F-]{36}$' THEN (auth.jwt() ->> 'session_id')::uuid END
                       AND s.user_id = _user_id AND s.created_at >= c.sessions_valid_after)))
    )
  )
$function$;

-- 6. Rules that do not go through a role check get the gate directly.
CREATE POLICY "Credential gate for session snapshots" ON public.user_session_snapshots
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.credential_ok(auth.uid())) WITH CHECK (public.credential_ok(auth.uid()));

CREATE POLICY "Users can read own credential state" ON public.account_credentials
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Admins can read credential states" ON public.account_credentials
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read credential events" ON public.credential_events
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 7. State changes. Each one updates the state and writes the log in one transaction.
--    Callable by backend functions only (service key); never from a browser.
CREATE FUNCTION public.credential_mark_rotated(_user_id uuid, _actor_id uuid, _expires_at timestamptz, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _user_id IS NULL OR _actor_id IS NULL THEN RAISE EXCEPTION 'credential_mark_rotated: account and actor are required'; END IF;
  IF _user_id = _actor_id THEN RAISE EXCEPTION 'credential_mark_rotated: an administrator cannot issue a temporary password to their own account'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor_id AND role = 'admin'::public.app_role AND is_active = true) THEN
    RAISE EXCEPTION 'credential_mark_rotated: actor is not an active administrator';
  END IF;
  IF _expires_at IS NULL OR _expires_at <= now() OR _expires_at > now() + interval '14 days' THEN
    RAISE EXCEPTION 'credential_mark_rotated: expiry must be within 14 days';
  END IF;
  INSERT INTO public.account_credentials (user_id, must_change_password, temporary_expires_at, sessions_valid_after, updated_at)
  VALUES (_user_id, true, _expires_at, now(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET must_change_password = true, temporary_expires_at = excluded.temporary_expires_at,
        sessions_valid_after = excluded.sessions_valid_after, updated_at = now();
  INSERT INTO public.credential_events (user_id, actor_id, event, details)
  VALUES (_user_id, _actor_id, 'temporary_password_issued',
          jsonb_build_object('expires_at', _expires_at, 'reason', left(coalesce(_reason, ''), 300)));
END $function$;

CREATE FUNCTION public.credential_mark_changed(_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'credential_mark_changed: account is required'; END IF;
  INSERT INTO public.account_credentials (user_id, must_change_password, temporary_expires_at, sessions_valid_after, password_set_at, updated_at)
  VALUES (_user_id, false, NULL, now(), now(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET must_change_password = false, temporary_expires_at = NULL,
        sessions_valid_after = now(), password_set_at = now(), updated_at = now();
  INSERT INTO public.credential_events (user_id, actor_id, event) VALUES (_user_id, _user_id, 'password_changed');
END $function$;

CREATE FUNCTION public.credential_mark_sessions_revoked(_user_id uuid, _actor_id uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _user_id IS NULL OR _actor_id IS NULL THEN RAISE EXCEPTION 'credential_mark_sessions_revoked: account and actor are required'; END IF;
  IF _user_id <> _actor_id AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor_id AND role = 'admin'::public.app_role AND is_active = true) THEN
    RAISE EXCEPTION 'credential_mark_sessions_revoked: actor is not an active administrator';
  END IF;
  INSERT INTO public.account_credentials (user_id, sessions_valid_after, updated_at) VALUES (_user_id, now(), now())
  ON CONFLICT (user_id) DO UPDATE SET sessions_valid_after = now(), updated_at = now();
  INSERT INTO public.credential_events (user_id, actor_id, event, details)
  VALUES (_user_id, _actor_id, 'sessions_revoked', jsonb_build_object('reason', left(coalesce(_reason, ''), 300)));
END $function$;

-- Records a refused password change and returns how many were refused in the last 15 minutes.
CREATE FUNCTION public.credential_note_refused(_user_id uuid, _why text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  INSERT INTO public.credential_events (user_id, actor_id, event, details)
  VALUES (_user_id, _user_id, 'change_refused', jsonb_build_object('why', left(coalesce(_why, ''), 60)));
  SELECT count(*) INTO n FROM public.credential_events
   WHERE user_id = _user_id AND event = 'change_refused' AND created_at > now() - interval '15 minutes';
  RETURN n;
END $function$;

CREATE FUNCTION public.credential_recent_refusals(_user_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT count(*)::integer FROM public.credential_events
   WHERE user_id = _user_id AND event = 'change_refused' AND created_at > now() - interval '15 minutes'
$function$;

-- 8. Counts only, for verification after a rotation: how many accounts per role still have a
--    password equal to the username, a pending change or an expired temporary password.
--    Returns no usernames and no password material. Administrators and backend services only.
CREATE FUNCTION public.credential_hygiene_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result jsonb;
BEGIN
  IF NOT (coalesce(auth.role(), '') = 'service_role'
          OR (auth.uid() IS NULL AND coalesce(auth.role(), '') NOT IN ('anon', 'authenticated'))
          OR public.has_role(auth.uid(), 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_object_agg(role, counts), '{}'::jsonb) INTO result FROM (
    SELECT r.role::text AS role, jsonb_build_object(
      'accounts', count(*),
      'password_equals_username', count(*) FILTER (WHERE u.encrypted_password = extensions.crypt(p.username, u.encrypted_password)),
      'change_pending', count(*) FILTER (WHERE c.must_change_password),
      'temporary_expired', count(*) FILTER (WHERE c.must_change_password AND c.temporary_expires_at < now())
    ) AS counts
    FROM public.user_roles r
    JOIN public.profiles p ON p.user_id = r.user_id
    JOIN auth.users u ON u.id = r.user_id
    LEFT JOIN public.account_credentials c ON c.user_id = r.user_id
    GROUP BY r.role
  ) x;
  RETURN result;
END $function$;

REVOKE ALL ON FUNCTION public.credential_mark_rotated(uuid, uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.credential_mark_changed(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.credential_mark_sessions_revoked(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.credential_note_refused(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.credential_recent_refusals(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.credential_hygiene_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.credential_mark_rotated(uuid, uuid, timestamptz, text),
  public.credential_mark_changed(uuid), public.credential_mark_sessions_revoked(uuid, uuid, text),
  public.credential_note_refused(uuid, text), public.credential_recent_refusals(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.credential_hygiene_counts() TO authenticated, service_role;

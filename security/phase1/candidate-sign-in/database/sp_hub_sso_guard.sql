-- Applied to the live backend on 18 December 2026 by owner authorization (release/SP-HUB-HOME.md); this file is the
-- exact text applied. Verified first by supabase/tests/credentials/sso_guard.sh against a real isolated sign-in service.
-- Existing account updates, passwords, sessions and roles are not changed by this INSERT-only guard.
-- Account creation guard for the LAU SAML pilot.
-- Verified against the running sign-in service (GoTrue v2.199.0 source): a first SAML sign-in inserts auth.users with
-- is_sso_user = true, raw_app_meta_data.provider = 'sso:<provider id>' and the asserted email; neither field is user-editable.
-- Admin-supplied app_metadata is written only AFTER the insert, so Admin creation is recognised by a one-time server ticket instead.

CREATE TABLE public.sp_hub_sso_allowlist (
  email text PRIMARY KEY CHECK (email = lower(btrim(email)) AND email <> ''),
  sso_provider_id uuid NOT NULL,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz NOT NULL DEFAULT '2027-01-15T00:00:00Z',
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sp_hub_provision_ticket (
  email text PRIMARY KEY CHECK (email = lower(btrim(email)) AND email <> ''),
  created_by uuid NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes')
);
CREATE TABLE public.sp_hub_auth_guard_setting (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  require_admin_ticket boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.sp_hub_sso_allowlist, public.sp_hub_provision_ticket, public.sp_hub_auth_guard_setting FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.sp_hub_sso_allowlist, public.sp_hub_provision_ticket, public.sp_hub_auth_guard_setting TO service_role;
ALTER TABLE public.sp_hub_sso_allowlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sp_hub_provision_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sp_hub_auth_guard_setting ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: only privileged server code and maintenance can read or change these tables.

CREATE FUNCTION public.sp_hub_guard_account_creation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  mail text := lower(btrim(coalesce(NEW.email, '')));
  prov text := coalesce(NEW.raw_app_meta_data->>'provider', '');
BEGIN
  IF NEW.is_sso_user IS TRUE OR prov LIKE 'sso:%' THEN
    IF NEW.is_sso_user IS TRUE AND EXISTS (
      SELECT 1 FROM public.sp_hub_sso_allowlist a
      WHERE a.email = mail AND a.active AND a.expires_at > now() AND prov = 'sso:' || a.sso_provider_id::text) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Institutional sign-in is not authorized for this account'
      USING ERRCODE = '42501', DETAIL = format('sp_hub_guard sso=%s provider=%s', NEW.is_sso_user, prov);
  END IF;
  DELETE FROM public.sp_hub_provision_ticket t WHERE t.email = mail AND t.expires_at > now();
  IF FOUND THEN RETURN NEW; END IF;
  IF (SELECT s.require_admin_ticket FROM public.sp_hub_auth_guard_setting s) IS FALSE THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Accounts are created by an SP Hub administrator only'
    USING ERRCODE = '42501', DETAIL = format('sp_hub_guard sso=%s provider=%s', NEW.is_sso_user, prov);
END $$;
REVOKE ALL ON FUNCTION public.sp_hub_guard_account_creation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sp_hub_guard_account_creation BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sp_hub_guard_account_creation();

-- Every createUser path of admin-reset-password issues a ticket, so the requirement starts switched on.
INSERT INTO public.sp_hub_auth_guard_setting (id, require_admin_ticket) VALUES (true, true);
INSERT INTO public.sp_hub_sso_allowlist (email, sso_provider_id, note)
  VALUES ('elias.bouantoun@lau.edu.lb', '7c6b5d00-3420-4ce8-929c-2bc22e860e46', 'LAU IT SAML pilot');

-- The guard never grants a role: an allowlisted first sign-in creates a permissionless account.
-- Revocation: deactivate the allowlist row; remove the frontend fingerprint to retire the entry.
-- Do not disable the guard while sign-up is open; switch sign-up off again before any rollback.

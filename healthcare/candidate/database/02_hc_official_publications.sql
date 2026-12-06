-- Healthcare V3 official publications & receiver — CANDIDATE, NOT APPLIED.
-- Applying it to production needs separate owner approval.
--
-- Stores server-to-server official publications signed and sent by the Healthcare Reporting Studio (Contract 2.1.0).
-- Additive: no existing table, function, rule, snapshot object or schedule is changed.
--
-- Tables:
--   hc_official_publications: immutable official publications (one current per period, previous versions kept)
--   hc_publication_receipts: delivery audit receipts (accepted, replayed, refused)
--   hc_integration_settings: Hub-side configuration, including the official_mode_active activation flag (default: false)
--
-- Function:
--   hc_receive_official_publication(): atomic transactional ingestion with advisory locking on the period key
--
-- Who can read: signed-in accounts for which hc_can_read() is true (administrator and the three Healthcare roles).
-- Who can write: service_role only via hc_receive_official_publication().
-- Visitors without sign-in: no access at all.

CREATE TABLE IF NOT EXISTS public.hc_official_publications (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_key          text NOT NULL CHECK (period_key ~ '^[0-9]{4}-Q[1-4]$'),
  idempotency_key     text NOT NULL UNIQUE,
  version             integer NOT NULL CHECK (version >= 1),
  checksum            text NOT NULL CHECK (length(checksum) = 64),
  environment         text NOT NULL CHECK (environment IN ('production', 'test')),
  data_class          text NOT NULL DEFAULT 'official' CHECK (data_class = 'official'),
  source              text NOT NULL DEFAULT 'reporting-studio',
  published_at        timestamptz NOT NULL,
  published_by        text NOT NULL,
  reissue_reason      text,
  payload             jsonb NOT NULL,
  raw_canonical_body  text NOT NULL,
  is_current          boolean NOT NULL DEFAULT false,
  is_superseded       boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hc_official_pub_unique_version UNIQUE (period_key, version)
);

CREATE INDEX IF NOT EXISTS hc_official_pub_period_current_idx
  ON public.hc_official_publications (period_key, is_current) WHERE is_current;

CREATE TABLE IF NOT EXISTS public.hc_publication_receipts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL,
  status          text NOT NULL CHECK (status IN ('accepted', 'replayed', 'refused')),
  code            text,
  checksum        text,
  version         integer,
  environment     text,
  received_at     timestamptz NOT NULL DEFAULT now(),
  details         jsonb
);

CREATE INDEX IF NOT EXISTS hc_pub_receipts_key_idx
  ON public.hc_publication_receipts (idempotency_key, received_at DESC);

CREATE TABLE IF NOT EXISTS public.hc_integration_settings (
  key         text PRIMARY KEY,
  value       text NOT NULL,
  description text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.hc_integration_settings (key, value, description) VALUES
  ('official_mode_active', 'false', 'When true, Healthcare Dashboard V3 displays official publications instead of synthetic demonstration'),
  ('receiver_environment', 'production', 'Allowed environment for received publications (production or test)')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.hc_receive_official_publication(
  p_idempotency_key text,
  p_period_key text,
  p_version integer,
  p_checksum text,
  p_environment text,
  p_published_at timestamptz,
  p_published_by text,
  p_reissue_reason text,
  p_payload jsonb,
  p_raw_body text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_active boolean := false;
  v_existing public.hc_official_publications%ROWTYPE;
  v_max_version integer := 0;
  v_now timestamptz := clock_timestamp();
BEGIN
  -- Lock the period key during the transaction to ensure strict atomicity
  PERFORM pg_advisory_xact_lock(hashtext(p_period_key));

  -- Read current activation state
  SELECT (value = 'true') INTO v_active
  FROM public.hc_integration_settings
  WHERE key = 'official_mode_active';
  v_active := COALESCE(v_active, false);

  -- 1. Check if a newer version is already recorded for this period
  SELECT COALESCE(MAX(version), 0) INTO v_max_version
  FROM public.hc_official_publications
  WHERE period_key = p_period_key;

  IF v_max_version > p_version THEN
    INSERT INTO public.hc_publication_receipts (
      idempotency_key, status, code, checksum, version, environment, received_at, details
    ) VALUES (
      p_idempotency_key, 'refused', 'superseded', p_checksum, p_version, p_environment, v_now,
      jsonb_build_object('current_max_version', v_max_version, 'attempted_version', p_version)
    );
    RETURN jsonb_build_object(
      'status', 'refused',
      'code', 'superseded'
    );
  END IF;

  -- 2. Check if this exact idempotency key is already recorded
  SELECT * INTO v_existing
  FROM public.hc_official_publications
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.checksum = p_checksum THEN
      INSERT INTO public.hc_publication_receipts (
        idempotency_key, status, code, checksum, version, environment, received_at, details
      ) VALUES (
        p_idempotency_key, 'replayed', NULL, p_checksum, v_existing.version, p_environment, v_now,
        jsonb_build_object('existing_id', v_existing.id)
      );
      RETURN jsonb_build_object(
        'status', 'replayed',
        'idempotencyKey', p_idempotency_key,
        'checksum', p_checksum,
        'version', v_existing.version,
        'activated', v_active,
        'receivedAt', to_char(v_existing.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      );
    ELSE
      INSERT INTO public.hc_publication_receipts (
        idempotency_key, status, code, checksum, version, environment, received_at, details
      ) VALUES (
        p_idempotency_key, 'refused', 'key_conflict', p_checksum, p_version, p_environment, v_now,
        jsonb_build_object('existing_checksum', v_existing.checksum)
      );
      RETURN jsonb_build_object(
        'status', 'refused',
        'code', 'key_conflict'
      );
    END IF;
  END IF;

  -- 3. Supersede previous versions for this period
  UPDATE public.hc_official_publications
  SET is_current = false, is_superseded = true
  WHERE period_key = p_period_key;

  -- 4. Insert new official publication
  INSERT INTO public.hc_official_publications (
    period_key, idempotency_key, version, checksum, environment,
    data_class, source, published_at, published_by, reissue_reason,
    payload, raw_canonical_body, is_current, is_superseded, created_at
  ) VALUES (
    p_period_key, p_idempotency_key, p_version, p_checksum, p_environment,
    'official', 'reporting-studio', p_published_at, p_published_by, p_reissue_reason,
    p_payload, p_raw_body, true, false, v_now
  );

  -- 5. Record accepted receipt
  INSERT INTO public.hc_publication_receipts (
    idempotency_key, status, code, checksum, version, environment, received_at, details
  ) VALUES (
    p_idempotency_key, 'accepted', NULL, p_checksum, p_version, p_environment, v_now,
    jsonb_build_object('period_key', p_period_key, 'version', p_version)
  );

  RETURN jsonb_build_object(
    'status', 'accepted',
    'idempotencyKey', p_idempotency_key,
    'checksum', p_checksum,
    'version', p_version,
    'activated', v_active,
    'receivedAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.hc_receive_official_publication(text, text, integer, text, text, timestamptz, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hc_receive_official_publication(text, text, integer, text, text, timestamptz, text, text, jsonb, text) TO service_role;

REVOKE ALL ON public.hc_official_publications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.hc_publication_receipts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.hc_integration_settings FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.hc_official_publications TO authenticated;
GRANT SELECT ON public.hc_integration_settings TO authenticated;
GRANT ALL ON public.hc_official_publications TO service_role;
GRANT ALL ON public.hc_publication_receipts TO service_role;
GRANT ALL ON public.hc_integration_settings TO service_role;

ALTER TABLE public.hc_official_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_publication_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hc_integration_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Healthcare users can read current official publications"
  ON public.hc_official_publications
  FOR SELECT TO authenticated
  USING (public.hc_can_read(auth.uid()));

CREATE POLICY "Healthcare users can read integration settings"
  ON public.hc_integration_settings
  FOR SELECT TO authenticated
  USING (public.hc_can_read(auth.uid()));

CREATE POLICY "Administrators can read publication receipts"
  ON public.hc_publication_receipts
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator'));
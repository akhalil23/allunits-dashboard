-- APPLIED 8 Dec 2026 as migration 0005 (owner authorization); kept as the tested source. Do not re-run.
BEGIN;
CREATE TABLE public.hc_official_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), period_key text NOT NULL CHECK (period_key ~ '^[0-9]{4}-Q[1-4]$'),
  idempotency_key text NOT NULL UNIQUE, version integer NOT NULL CHECK (version > 0),
  checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  environment text NOT NULL CHECK (environment IN ('production','test')),
  payload jsonb NOT NULL, raw_canonical_body text NOT NULL,
  raw_sha256 text NOT NULL, published_at timestamptz NOT NULL,
  reissue_reason text, is_current boolean NOT NULL DEFAULT true, is_superseded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(period_key, version), CHECK (is_current <> is_superseded)
);
GRANT SELECT ON public.hc_official_publications TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.hc_official_publications FROM anon, authenticated, service_role;
ALTER TABLE public.hc_official_publications ENABLE ROW LEVEL SECURITY;
-- Policy added below after settings exist. No data API write privilege, even for the service key.
CREATE UNIQUE INDEX hc_one_current_period ON public.hc_official_publications(period_key) WHERE is_current;
CREATE TABLE public.hc_publication_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), idempotency_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('accepted','replayed','refused','activated','deactivated')),
  code text, checksum text, version integer, environment text,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(), reason text
);
GRANT SELECT ON public.hc_publication_receipts TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.hc_publication_receipts FROM anon, authenticated, service_role;
ALTER TABLE public.hc_publication_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY hc_receipts_admin ON public.hc_publication_receipts FOR SELECT TO authenticated
  USING (public.hc_can_read(auth.uid()) AND public.has_role(auth.uid(),'admin'));
CREATE INDEX hc_receipts_recent ON public.hc_publication_receipts(received_at DESC);
CREATE TABLE public.hc_integration_settings (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp());
GRANT SELECT ON public.hc_integration_settings TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.hc_integration_settings FROM anon, authenticated, service_role;
ALTER TABLE public.hc_integration_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY hc_mode_reader ON public.hc_integration_settings FOR SELECT TO authenticated
  USING (key = 'official_mode_active' AND public.hc_can_read(auth.uid()));
INSERT INTO public.hc_integration_settings VALUES ('official_mode_active','false',clock_timestamp()),('receiver_environment','production',clock_timestamp());
CREATE POLICY hc_current_publications ON public.hc_official_publications FOR SELECT TO authenticated USING (
  public.hc_can_read(auth.uid()) AND environment = 'production' AND
  ((is_current AND EXISTS (SELECT 1 FROM public.hc_integration_settings WHERE key='official_mode_active' AND value='true'))
    OR public.has_role(auth.uid(),'admin'))
);
CREATE FUNCTION public.hc_publication_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Healthcare history is immutable'; END IF;
  IF TG_TABLE_NAME = 'hc_publication_receipts' OR
    (to_jsonb(NEW) - 'is_current' - 'is_superseded') IS DISTINCT FROM (to_jsonb(OLD) - 'is_current' - 'is_superseded')
    THEN RAISE EXCEPTION 'Healthcare history is immutable'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hc_publication_immutable() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hc_publication_immutable BEFORE UPDATE OR DELETE ON public.hc_official_publications FOR EACH ROW EXECUTE FUNCTION public.hc_publication_immutable();
CREATE TRIGGER hc_receipt_immutable BEFORE UPDATE OR DELETE ON public.hc_publication_receipts FOR EACH ROW EXECUTE FUNCTION public.hc_publication_immutable();
CREATE FUNCTION public.hc_receive_official_publication(p_payload jsonb, p_raw_body text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  k text := p_payload #>> '{publication,idempotencyKey}'; q text := p_payload #>> '{period,key}';
  n integer := (p_payload #>> '{publication,version}')::integer; c text := p_payload #>> '{checksum,value}';
  e text := p_payload->>'environment'; active boolean; max_v integer; previous public.hc_official_publications;
  code text; status text; received timestamptz := clock_timestamp(); stored_at timestamptz;
BEGIN
  -- Shared gate serializes first activation with acceptance; period gate serializes corrections and replays.
  PERFORM pg_advisory_xact_lock_shared(hashtext('hc_official_activation'));
  PERFORM pg_advisory_xact_lock(hashtext(q));
  IF e IS DISTINCT FROM (SELECT value FROM public.hc_integration_settings WHERE key='receiver_environment') THEN
    RETURN jsonb_build_object('status','refused','code','environment_mismatch');
  END IF;
  IF p_raw_body IS NULL OR octet_length(p_raw_body)>5242880 OR p_raw_body::jsonb IS DISTINCT FROM p_payload
    OR p_payload->>'schemaVersion' IS DISTINCT FROM '2.1.0' OR p_payload->>'contractVersion' IS DISTINCT FROM '2'
    OR p_payload->>'source' IS DISTINCT FROM 'reporting-studio' OR p_payload->>'dataClass' IS DISTINCT FROM 'official'
    OR p_payload->'scenario' IS DISTINCT FROM 'null'::jsonb
    OR p_payload #>> '{publication,state}' IS DISTINCT FROM 'published'
    OR p_payload #>> '{period,reportingMode}' IS DISTINCT FROM 'structured'
    OR p_payload #>> '{period,institutionalState}' IS DISTINCT FROM 'closed'
    OR k IS DISTINCT FROM q||'#v'||n OR p_payload #>> '{publication,id}' IS DISTINCT FROM 'studio:'||q||':v'||n
    OR p_payload #>> '{publication,publishedBy}' IS DISTINCT FROM 'Reporting Studio Admin'
    OR p_payload->>'structureAsOf' IS DISTINCT FROM p_payload #>> '{publication,publishedAt}'
    OR n IS NULL OR n < 1 OR c IS NULL OR c !~ '^[0-9a-f]{64}$'
    OR (n>1 AND nullif(btrim(p_payload #>> '{publication,reissueReason}'),'') IS NULL)
    THEN RETURN jsonb_build_object('status','refused','code','invalid_publication'); END IF;
  SELECT value='true' INTO active FROM public.hc_integration_settings WHERE key='official_mode_active';
  active := coalesce(active,false) AND e='production';
  SELECT coalesce(max(version),0) INTO max_v FROM public.hc_official_publications WHERE period_key=q;
  SELECT * INTO previous FROM public.hc_official_publications WHERE idempotency_key=k;
  -- Superseded even for an exact retry of a no-longer-current version (supplied fixture 5).
  IF max_v>n THEN code := 'superseded';
  ELSIF previous.id IS NOT NULL AND (previous.checksum<>c OR previous.payload IS DISTINCT FROM p_payload) THEN code := 'key_conflict'; END IF;
  IF code IS NOT NULL THEN
    INSERT INTO public.hc_publication_receipts(idempotency_key,status,code,checksum,version,environment) VALUES(k,'refused',code,c,n,e);
    RETURN jsonb_build_object('status','refused','code',code);
  END IF;
  IF previous.id IS NOT NULL THEN status := 'replayed'; stored_at := previous.created_at;
  ELSE
    UPDATE public.hc_official_publications SET is_current=false,is_superseded=true WHERE period_key=q AND is_current;
    INSERT INTO public.hc_official_publications(period_key,idempotency_key,version,checksum,environment,payload,raw_canonical_body,raw_sha256,published_at,reissue_reason)
      VALUES(q,k,n,c,e,p_payload,p_raw_body,encode(sha256(convert_to(p_raw_body,'UTF8')),'hex'),(p_payload #>> '{publication,publishedAt}')::timestamptz,p_payload #>> '{publication,reissueReason}') RETURNING created_at INTO stored_at;
    status := 'accepted';
  END IF;
  INSERT INTO public.hc_publication_receipts(idempotency_key,status,checksum,version,environment,received_at) VALUES(k,status,c,n,e,received);
  RETURN jsonb_build_object('status',status,'idempotencyKey',k,'checksum',c,'version',n,'activated',active,'receivedAt',to_char(stored_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
END $$;
REVOKE ALL ON FUNCTION public.hc_receive_official_publication(jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hc_receive_official_publication(jsonb,text) TO service_role;
-- Separate operator-only activation. Requires an exact already-accepted production publication and authorization reason.
CREATE FUNCTION public.hc_set_official_mode(p_enable boolean,p_key text,p_checksum text,p_reason text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p public.hc_official_publications;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('hc_official_activation'));
  IF p_enable IS NULL OR nullif(btrim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'Authorization reason required'; END IF;
  IF p_enable THEN
    IF (SELECT value FROM public.hc_integration_settings WHERE key='receiver_environment') IS DISTINCT FROM 'production' THEN RAISE EXCEPTION 'Test receiver cannot activate'; END IF;
    SELECT * INTO p FROM public.hc_official_publications WHERE idempotency_key=p_key AND checksum=p_checksum AND is_current AND environment='production';
    IF p.id IS NULL THEN RAISE EXCEPTION 'Validated current production publication required'; END IF;
  END IF;
  UPDATE public.hc_integration_settings SET value=p_enable::text,updated_at=clock_timestamp() WHERE key='official_mode_active';
  INSERT INTO public.hc_publication_receipts(idempotency_key,status,checksum,environment,reason)
    VALUES(coalesce(p_key,'activation'),CASE WHEN p_enable THEN 'activated' ELSE 'deactivated' END,p_checksum,'production',p_reason);
  -- Demonstration rows stay intact. The read switch, not deletion or mixing, deactivates their presentation.
  RETURN p_enable;
END $$;
REVOKE ALL ON FUNCTION public.hc_set_official_mode(boolean,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hc_set_official_mode(boolean,text,text,text) TO service_role;
COMMIT;

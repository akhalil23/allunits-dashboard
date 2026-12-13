-- Healthcare official publications: accept a quarter that is still open (owner decision of 13 Dec 2026).
-- The only change to hc_receive_official_publication is the period-state condition: 'open' or 'closed' instead of 'closed'.
-- Every other check, the tables, their privileges and the activation switch are unchanged. Rollback: re-create the function from script 02.
-- No transaction statements here: the migration tool and the isolated setup (psql -1) each wrap this file in one transaction.
CREATE OR REPLACE FUNCTION public.hc_receive_official_publication(p_payload jsonb, p_raw_body text) RETURNS jsonb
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
    OR coalesce(p_payload #>> '{period,institutionalState}','') NOT IN ('open','closed')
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

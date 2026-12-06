-- Read-only, targeted verification of the approved delivery table after recording/acceptance.
-- Run with psql -X -v ON_ERROR_STOP=1 -f scripts/healthcare/delivery/verify-recorded-table.sql
BEGIN READ ONLY;
DO $$
DECLARE
  t regclass := 'public.hc_v3_dataset_files'::regclass;
  role_name text;
  privilege_name text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = t) THEN
    RAISE EXCEPTION 'Delivery table must enforce row security';
  END IF;
  FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege('anon', t, privilege_name) THEN
      RAISE EXCEPTION 'Signed-out visitors must have no % privilege', privilege_name;
    END IF;
  END LOOP;
  IF NOT has_table_privilege('authenticated', t, 'SELECT') THEN
    RAISE EXCEPTION 'Signed-in readers require SELECT';
  END IF;
  FOREACH privilege_name IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege('authenticated', t, privilege_name) THEN
      RAISE EXCEPTION 'Application users must not have % privilege', privilege_name;
    END IF;
  END LOOP;
  FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
    IF NOT has_table_privilege('service_role', t, privilege_name) THEN
      RAISE EXCEPTION 'Approved administrative path needs % privilege', privilege_name;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='hc_v3_dataset_files') <> 1
    OR NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hc_v3_dataset_files'
      AND cmd='SELECT' AND permissive='PERMISSIVE' AND roles=ARRAY['authenticated']::name[]
      AND qual='(is_active AND hc_can_read(auth.uid()))' AND with_check IS NULL
    ) THEN
    RAISE EXCEPTION 'Only active files and the existing Healthcare authorization rule may permit reads';
  END IF;
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid=t AND conname IN
    ('hc_v3_dataset_class_matches_kind','hc_v3_dataset_checksum','hc_v3_dataset_length')) <> 3 THEN
    RAISE EXCEPTION 'Separate data classes, checksum and byte-length constraints are required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index WHERE indrelid=t AND indisunique
    AND indexrelid='public.hc_v3_dataset_one_active_per_kind'::regclass
    AND pg_get_expr(indpred,indrelid)='is_active') THEN
    RAISE EXCEPTION 'Only one active file per kind is permitted';
  END IF;
END $$;
SELECT 'PASS: recorded table access, write restrictions and integrity safeguards' AS result;
ROLLBACK;
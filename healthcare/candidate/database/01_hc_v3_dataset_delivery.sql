-- Healthcare V3 dataset delivery — CANDIDATE, NOT APPLIED. Applying it to production needs separate owner approval.
-- One new table holding the two validated dataset files (institutional structure, synthetic scenario) exactly as
-- they are kept in Files. Additive: no existing table, function, rule, snapshot object or schedule is changed.
--
-- Who can read: signed-in accounts for which hc_can_read() is true (administrator and the three Healthcare roles),
--   the same rule as the existing Healthcare tables, and only the files marked active. Because hc_can_read() goes
--   through has_role(), the credential safeguards (script 04) apply to this table the moment they are deployed.
-- Who can write: nobody through the application. Files are loaded by an approved administrative action only.
-- Visitors without sign-in: no access at all.
CREATE TABLE public.hc_v3_dataset_files (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_label text NOT NULL CHECK (length(release_label) BETWEEN 1 AND 120),
  kind          text NOT NULL CHECK (kind IN ('institutional_structure', 'synthetic_scenario')),
  data_class    text NOT NULL,
  content       text NOT NULL,
  sha256        text NOT NULL,
  byte_length   integer NOT NULL,
  is_active     boolean NOT NULL DEFAULT false,
  uploaded_at   timestamptz NOT NULL DEFAULT now(),
  -- institutional and synthetic content never share a row
  CONSTRAINT hc_v3_dataset_class_matches_kind CHECK (
    (kind = 'institutional_structure' AND data_class = 'institutional') OR (kind = 'synthetic_scenario' AND data_class = 'synthetic')),
  -- a file is stored whole and unaltered, or not at all
  CONSTRAINT hc_v3_dataset_checksum CHECK (sha256 = encode(sha256(convert_to(content, 'UTF8')), 'hex')),
  CONSTRAINT hc_v3_dataset_length CHECK (byte_length = octet_length(convert_to(content, 'UTF8')))
);
CREATE UNIQUE INDEX hc_v3_dataset_one_active_per_kind ON public.hc_v3_dataset_files (kind) WHERE is_active;
COMMENT ON TABLE public.hc_v3_dataset_files IS 'Healthcare V3: validated dataset files delivered to authorized Healthcare users only. Independent of the monthly snapshot pipeline.';

REVOKE ALL ON public.hc_v3_dataset_files FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hc_v3_dataset_files TO authenticated;
GRANT ALL ON public.hc_v3_dataset_files TO service_role;

ALTER TABLE public.hc_v3_dataset_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Healthcare users can read active hc_v3_dataset_files" ON public.hc_v3_dataset_files
  FOR SELECT TO authenticated USING (is_active AND public.hc_can_read(auth.uid()));

-- Removes the Healthcare V3 dataset delivery table and the files in it. NOT APPLIED; needs owner approval.
-- Nothing else depends on it: the published V3 screens then show "dataset not available" and no figure.
DROP POLICY IF EXISTS "Healthcare users can read active hc_v3_dataset_files" ON public.hc_v3_dataset_files;
DROP TABLE IF EXISTS public.hc_v3_dataset_files;

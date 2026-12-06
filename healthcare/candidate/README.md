# Healthcare backend candidates (unapplied)

Files here mirror real paths and are **not deployed, not applied and not imported by the application**.
Nothing in this folder runs. Deploying any of it needs separate explicit owner approval.

- `supabase/functions/healthcare-advisor/index.ts` — the live AI Advisor updated for Healthcare V3 (Contract 2 context,
  data classes, synthetic label, disabled methods). The V3 screens do not call it: they use the local demonstration
  Advisor (`src/lib/healthcare/advisor/engine.ts`). Differences from the function in production are listed at the top
  of the file. Before deployment: the context must be built on the server from an accepted publication (today it would
  be supplied by the browser), and the function must pass the authorization and integrated regression suites.
- `database/01_hc_v3_dataset_delivery.sql` — one additive table, `hc_v3_dataset_files`, that holds the two validated V3
  dataset files and lets only administrators and the three Healthcare roles read the active ones (same rule as the
  existing Healthcare tables, so the credential safeguards apply to it once deployed). No one can write through the
  application. `database/01_rollback.sql` removes it. Tested only in isolation: `scripts/healthcare/delivery/run.sh`.
  Loading the files is a separate approved action (`scripts/healthcare/delivery/make-upload-sql.sh`; its output contains
  institutional content and is never committed). Before the Phase 2 cut-over, `hc_v3_dataset_files` must be added to the
  table list of script 12, otherwise accounts holding only a new-style grant would not receive the dataset.


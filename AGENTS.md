# Project rules

## Monthly snapshot pipeline (University SP)

- Snapshot tables (`monthly_snapshot_publications`, `monthly_unit_snapshots`, `monthly_budget_snapshots`, `monthly_refresh_state`, `monthly_refresh_attempts`) are written only through the `snapshot_*` database functions; never add direct inserts/updates from an edge function. Why: lease ownership and atomic publication are enforced there, and direct write privileges are revoked.
- Readers resolve the publication only via `resolveActivePublication` in `supabase/functions/get-snapshot/publication.ts`; never select "the newest publication row". Why: one reporting period for every dashboard, and unpublished rows must stay invisible.
- A publication becomes visible only through `snapshot_promote`; budget is required for publication. Why: no partial or budget-less month may be served.
- The expected unit list for publication is the `snapshot_unit_registry` table. Adding or removing a unit needs a migration for that table in addition to `src/lib/unit-config.ts` and the unit list in `get-snapshot`. Why: promotion validates against the registry, not a caller-supplied list.
- A deliberate correction to a published snapshot must run in one transaction that first sets `app.snapshot_maintenance` to `on`. Why: guard triggers make published data immutable otherwise.
- After changing the orchestrator, reader or snapshot functions, run `supabase/tests/snapshot-pipeline/run.sh` (isolated local database) before deploying. Why: the failure scenarios are only covered there.
- The monthly run paces source fetches (`fetchSpacingMs`) and waits on rate limits with bounded, jittered backoff that never undercuts Retry-After; do not raise concurrency or remove the pacing. Why: one service account shares a per-minute Google Sheets read quota, and an unpaced run exhausts it near the last units.
- Staged units are kept and reused only inside one run; a failed run's staged rows are discarded and the next run fetches everything again. Why: a snapshot must come from one fetch pass, and resumable publications would weaken the lease model.
- Write every backup or export of snapshot tables straight to `/mnt/documents/` with checksums before changing anything, never only under `/tmp`. Why: `/tmp` is wiped on sandbox restart and a pre-change backup was lost that way.
- Healthcare (`hc_*` tables, `healthcare-advisor`, `src/lib/healthcare`) is independent of the snapshot pipeline and must not be coupled to it.

## Security hardening staging (SP Hub 2.0 Phase 1)

- Changes awaiting deployment approval live under `security/phase1/candidate/` mirroring real paths, with database scripts unapplied; never place them in `supabase/functions`, `src` or a migration before approval. Why: saved functions and migrations can reach the one live backend.
- Authorization tests run only against the local stack in `supabase/tests/authorization` (structure export, synthetic accounts, outbound requests blocked). Why: preview shares the production backend, so it is not an isolated environment.
- Deploy Phase 1 access hardening in the order functions, database script, app, retire legacy functions, and keep `candidate-sign-in` separate. Why: only that order and split were tested in mixed states.

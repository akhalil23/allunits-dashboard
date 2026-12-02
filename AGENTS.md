# Project rules

## Monthly snapshot pipeline (University SP)

- Snapshot tables (`monthly_snapshot_publications`, `monthly_unit_snapshots`, `monthly_budget_snapshots`, `monthly_refresh_state`, `monthly_refresh_attempts`) are written only through the `snapshot_*` database functions; never add direct inserts/updates from an edge function. Why: lease ownership and atomic publication are enforced there, and direct write privileges are revoked.
- Readers resolve the publication only via `resolveActivePublication` in `supabase/functions/get-snapshot/publication.ts`; never select "the newest publication row". Why: one reporting period for every dashboard, and unpublished rows must stay invisible.
- A publication becomes visible only through `snapshot_promote`; budget is required for publication. Why: no partial or budget-less month may be served.
- The expected unit list for publication is the `snapshot_unit_registry` table. Adding or removing a unit needs a migration for that table in addition to `src/lib/unit-config.ts` and the unit list in `get-snapshot`. Why: promotion validates against the registry, not a caller-supplied list.
- A deliberate correction to a published snapshot must run in one transaction that first sets `app.snapshot_maintenance` to `on`. Why: guard triggers make published data immutable otherwise.
- After changing the orchestrator, reader or snapshot functions, run `supabase/tests/snapshot-pipeline/run.sh` (isolated local database) before deploying. Why: the failure scenarios are only covered there.
- Healthcare (`hc_*` tables, `healthcare-advisor`, `src/lib/healthcare`) is independent of the snapshot pipeline and must not be coupled to it.

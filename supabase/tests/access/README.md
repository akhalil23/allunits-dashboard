# Phase 2 access tests (isolated)

`run.sh` rebuilds everything from nothing on the local PostgreSQL of the credential environment (port 55532) and runs `access_test.ts`:

- `access_before`: production structure export + Step A + credential safeguards, synthetic accounts;
- `access_after`: the same plus `security/phase2/candidate/database/10_entitlements.sql`, `11_catalogue_and_backfill.sql` and the backfill;
- `access_rb`: a copy used to test `10_rollback.sql`;
- a local data API (55545) and local backend (55555) hosting the project functions with the credential and Phase 2 candidates laid over a temporary copy.

Nothing connects to production. Evidence is written to `/tmp/access/evidence/`; copy it to Files before the sandbox restarts, and copy `decision_matrix.json` to `src/staging/__fixtures__/` when the catalogue or the decision changes.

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

- Step A is live; `security/phase1/candidate/` is the record of what was deployed. Changes still awaiting approval (`candidate-sign-in/`, any later phase) stay under `security/` mirroring real paths with database scripts unapplied, never in `supabase/functions`, `src` or a migration; the one exception is `src/staging/`. Why: saved functions and migrations reach the one live backend.
- Every backend function except the signature-authenticated machine endpoint `healthcare-receiver` resolves the caller through `supabase/functions/_shared/authz.ts` and lists the roles it serves; source fetchers accept only the service key. Why: the live access matrix was verified against exactly this rule.
- Never restore the pre-Step-A function versions or the retired `dashboard-login`/`seed-*` functions as a rollback; correct forward. Why: both reopen closed gaps or fixed credentials.
- Compare production structure with `supabase/tests/authorization/fingerprint.sql` before a backend deployment. Why: candidates are tested against a reconstruction of that structure.
- Authorization tests run only against the local stack in `supabase/tests/authorization` (structure export, synthetic accounts, outbound requests blocked). Why: preview shares the production backend, so it is not an isolated environment.
- Deploy Phase 1 access hardening in the order functions, database script, app, retire legacy functions, and keep `candidate-sign-in` separate. Why: only that order and split were tested in mixed states.
- Credential safeguards awaiting approval live in `security/phase1/candidate-credentials/` and are verified with `supabase/tests/credentials/run.sh`, which uses a real local sign-in service. Why: password rules, sessions and renewals only behave truthfully against the real service, and the candidate must not reach the live backend.
- Deploy credential safeguards in the order sign-in rules, database script, functions, app, then the require-current-password setting. Any rollback starts with `credential_rollback_begin()`; while it refuses, no layer is rolled back (correct forward). Why: earlier functions ignore credential locks and the earlier password screen sends no current password.
- Every password set by an administrator action is generated on the server and recorded with a required change; never accept a typed password. Why: typed or predictable passwords are the weakness being removed.

## SP Hub 2.0 Phase 2 (modular access, gateway, Healthcare design) — staged, not deployed

- The database scripts in `security/phase2/candidate/database/` are the authoritative access engine; `src/staging/catalogue.ts` and `engine.ts` are a copy. After changing either side, run `supabase/tests/access/run.sh` and copy `/tmp/access/evidence/decision_matrix.json` to `src/staging/__fixtures__/`. Why: the conformance test compares every decision of the copy with the database's.
- Access tables change only through the `access_*` database functions called by the `access-admin` backend function, with the actor taken from the verified token; no role, including the service key, gets direct write privileges. Why: escalation checks and the audit record live in those functions.
- Phase 2 scripts are additive and leave `user_roles`, `has_role` and every existing rule deciding access until a separately approved cut-over; never write several grants back into `user_roles`. Why: owner decision; production keeps the single-role model until every consumer has migrated.
- A scope type (`pillar`, `hc_goal`) stays non-grantable until every resource enforces it on the server. Why: a restriction enforced only by a screen is not a restriction.
- Phase 2 is applied after the credential safeguards (script 04): the decision calls `credential_ok`. Why: a pending password change or revoked session must refuse every capability.
- Regression for access changes is `supabase/tests/integrated/run.sh` with an evidence folder under `/mnt/documents/`; its rules are in `supabase/tests/AGENTS.md`. Why: the Phase 1 harness depended on temporary inputs that were lost.
- Cut-over order is script 12, then the cut-over functions; the Access Management Center is used only after both. Why: old functions read `user_roles`, which grants never write back.
- Phase 2 app candidate rules (generated copies, page access by capability, rollback limit): `security/phase2/AGENTS.md`. Why: folder-specific.
- Full regression is `supabase/tests/run-all.sh <evidence folder under /mnt/documents>`. Why: it restarts every service and proves running versions match the source.
- The release candidate `e813513` is the immutable baseline (`release/FREEZE.md`). Protected zone: `security/`, `supabase/`, `release/`, `src/staging/` and everything in `src/` outside Healthcare (including `App.tsx`, sign-in, role lookup, page guard, `components/ui`, theme, existing tests), packages and build settings; change it only for a genuine defect, then re-run the full regression and re-freeze. Why: what is deployed must be what was tested.
- Healthcare development (open zone: `src/components/healthcare/`, `src/lib/healthcare/`, `src/pages/HealthcareDashboard.tsx`, `src/hooks/use-healthcare-advisor.ts`, new Healthcare tests) happens only in a development draft, never on main, upgrading V2 in place (no parallel dashboard or route). Why: main is the release line for credential safeguards and Phase 2, and the site is public.
- SP Hub home page (`/hub`) rules: `src/components/hub/AGENTS.md`. Why: folder-specific.
- Folder rules: staging preview in `src/staging/AGENTS.md`; Healthcare V3 (candidates, acceptance, data files, roll-ups) in `src/lib/healthcare/AGENTS.md`. Why: folder-specific.

- Receiver rules: `healthcare/candidate/AGENTS.md` (isolation).

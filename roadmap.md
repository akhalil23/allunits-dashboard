# Roadmap

## SP Hub 2.0 — Phase 1 security hardening
- [x] Isolated database rebuilt from the production structure (23 tables, 52 rules, 27 functions) with synthetic accounts, the checksummed December backup and the Healthcare pilot records
- [x] Candidate backend access checks and database scripts written in `security/phase1/candidate/` (not deployed, not applied)
- [x] Isolated services start-up: `supabase/tests/authorization/setup.sh` starts the data APIs and local backends but does not detach them from the calling shell; fix, then confirm all three local backends answer
- [x] Candidate page guard, role lookup, session-refresh fix and login change (frontend), with unit tests
- [x] Authorization matrix tests for every role, negative tests, direct database tests, browser regression, full snapshot suite
- [x] Before/after: December publication identity, University figures, Healthcare pilot
- [x] Credential remediation plan for the 64 predictable-password accounts (proposal only)
- [x] Implementation report, deployment runbook, GO/NO-GO delivered (Files: sp-hub-2.0/phase1)
- [x] Production deployment of Step A (2 Dec 2026): functions, database script, app, legacy endpoints retired; 546 live checks, 0 gaps; report in Files (sp-hub-2.0/phase1)
- [ ] Owner confirmation of real sign-in/sign-out by one administrator and one unit user; watch the 1 January 2027 scheduled sync (first live run through the new internal fetcher check)
- [ ] Sign-in redesign (Step B) — deferred; waits on confirming platform sign-in limits for backend-originated requests

## SP Hub 2.0 — Phase 1 closure, credential safeguards, Phase 2 architecture (instructions of 2 Dec 17:30 UTC)
- [x] Phase 1 closure confirmation and protected baseline record; P2-R1 recorded
- [x] Read-only assessment of native sign-in controls, recovery, username enumeration, throttling
- [x] Credential safeguards built under `security/phase1/candidate-credentials/` and tested in isolation (23/23 backend, 61/61 app, browser flow)
- [x] Account lists for SP Office confirmation (no account changed)
- [x] Controlled credential-rotation runbook
- [x] Healthcare Reporting Studio access model reviewed read-only (from its source)
- [x] Revised Phase 2 architecture, capability and scope matrix, migration and rollback strategy (documents only)
- [x] Remaining risks and GO/NO-GO delivered (Files: sp-hub-2.0/phase1-closure)
- [ ] Waiting on the owner's separate approval: production deployment of the safeguards; any password reset or suspension; creating individual Pillar Champion accounts; Phase 2 isolated implementation; Step B
- [ ] Waiting on the owner: sign-in service password rules (minimum 12, four character types), a second administrator, SP Office lists returned, role bundles confirmed

Open points to report: per-unit reports cannot be stored today (existing database rule admits only university and per-pillar reports); unit AI insights card is not shown on any screen, so the candidate limits that service to executive roles; backend sign-in vs. no-lookup sign-in to be decided on test evidence.

## SP Hub 2.0 — Accelerated parallel workstreams (instructions of 2 Dec 18:22 UTC)
- [x] A: credential safeguards regression (23/23), snapshot reliability (27/27), native sign-in protections reviewed, deployment readiness written
- [x] B: access foundation, catalogue, grants, audit, decision engine, delegation, shadow comparison, several grants, reviews — `security/phase2/candidate/`, tested with `supabase/tests/access/run.sh` (22/22)
- [x] B: staged `access-admin` backend function and shared capability check, tested locally over HTTP
- [x] B+C: staging preview at `/staging` (gateway, Access Management Center) on synthetic data, preview hosts only
- [x] D: provisional Healthcare published-period interface and Dashboard V3 design on synthetic data (`/staging/healthcare`)
- [x] Deliverables in Files: sp-hub-2.0/accelerated (documents 1–7, evidence)
- [x] B: cut-over script 12 (database and report-file rules by capability, bridge for the existing account screen, exact rollback) and cut-over copies of 9 backend functions, behind the reconstructed 294-case matrix
- [ ] B: pillar and Healthcare-goal enforcement on reader, reports, saved sessions; server-built advisor context; 5-minute report links; administrator-reset confirmation
- [x] B: the existing dashboard pages' page guard, menus, headers and data hook read server entitlements (candidate app; `security/phase2/candidate/src`, generated copies in `security/phase2/cutover/src`)
- [x] B+C: gateway and Access Management Center work against real isolated sign-in and `access-admin` (harness only)
- [ ] E: identity link table for SSO (design only until approved)
- [ ] Waiting on the owner: safeguards authorization, date and sign-in settings; second administrators; SP Office lists; Healthcare decisions H1–H9 (the seven role-bundle decisions were approved on 3 Dec)


## SP Hub 2.0 — Integrated candidate 2 (instructions of 2 Dec 18:51 UTC)
- [x] Permanent regression suite `supabase/tests/integrated` (matrix, fixtures, expected results in the repository; rebuilt from nothing after a workspace reset)
- [x] Published builds contain no staging code (`scripts/verify-production-bundle.sh`)
- [x] Healthcare V3 design: goal filter and plain period-to-period changes (synthetic)
- [x] Deliverables in Files: sp-hub-2.0/integrated-candidate
- [ ] Waiting on the owner: the two sign-in password settings and safeguards authorization; second administrators; SP Office lists; Healthcare H1–H9; 1 January sync checkpoint

## SP Hub 2.0 — Integrated staging release candidate (instructions of 3 Dec 15:08 UTC)
- [x] Seven role decisions implemented; page permissions for the Executive Dashboard and Pillar Command View added to the catalogue (29 permissions)
- [x] Release-candidate app assembled and tested in isolation: capability page guard, clear refusal states, `/hub` gateway, Access Management Center, several grants per person (68 app tests, 14 browser checks with real isolated sign-in)
- [x] Report files tested through a real storage service (signed links, expiry, revocation); concurrency, session continuity, running-version proof
- [x] Rollback guarded: allowed before several grants, refused afterwards until accounts are reconciled
- [x] Snapshot suite on a permanent synthetic fixture; original backup kept for integrity comparison only
- [x] `supabase/tests/run-all.sh` runs every suite from a clean start; deliverables in Files: sp-hub-2.0/release-candidate
- [x] Report links: five minutes in the candidate, applied at cut-over (approved 3 Dec); a link issued before a revocation works until it expires
- [ ] Pillar and Healthcare-goal enforcement on every resource before those grants can be offered
- [ ] Waiting on the owner: production gates R1 onward (report section 7), each needing separate authorization; 1 January sync checkpoint

## SP Hub 2.0 — Frozen release candidate (instructions of 3 Dec 16:10 UTC)
- [x] Candidate frozen: source, database scripts, fixtures, evidence, production build, test runner (`release/FREEZE.md`; Files: sp-hub-2.0/frozen-candidate)
- [x] Credential safeguards deployment checklist, staging acceptance walkthrough, Healthcare H1–H9 recommendations delivered
- [ ] Waiting on the owner: safeguards date and authorization; the two password settings; second Platform administrator; SP Office lists; answers to H1–H9; staging acceptance; 1 January sync checkpoint

## SP Hub 2.0 — Credential rollback corrections and re-freeze (instructions of 3 Dec 16:22 UTC)
- [x] Rollback guard: pending changes, temporary credentials (expired or not), still-valid revoked sessions, against the configured token lifetime; atomic, safe against concurrent credential changes
- [x] Function/app rollback cannot bypass locks (privileged paths, direct database, storage, existing sessions); minimum secure change and recovery kept, otherwise partial rollback prohibited
- [x] Tests with the current-password setting on: administrator reset, mandatory change, ordinary change
- [x] Healthcare integration requirements document (Files)
- [x] Complete regression once on the corrected candidate; new frozen release with checksums and change record relative to d484cb3
- [x] One final report
- [ ] Waiting on the owner: safeguards date and authorization; second Platform administrator; SP Office lists; gateway review; Healthcare stakeholder confirmations; full regression again on the frozen version before cut-over; 1 January sync checkpoint
- [x] Consolidated Credential Safeguards Deployment and Recovery Procedure in Files (supersedes earlier orders; mandatory rollback check; safe cancellation; stop conditions; evidence), checksummed — document only, frozen paths untouched

## Healthcare Dashboard V3 (approved 4 Dec 18:32 UTC; demonstration 17 Dec)
- [x] Audit verified against the Hub; plan, selective freeze policy and export specification in Files (sp-hub-2.0/healthcare-v3)
- [ ] Development draft created; verification gates (backend, publishing, data protection, protected-zone and import-boundary checks) — in the draft
- [ ] Waiting on the owner: institutional structure export from the Reporting Studio chat, uploaded in the draft's chat
- [ ] Draft: Contract 2, validator, calculations; seven tabs; Guide; Advisor (conditional); demonstration dataset; rehearsal
- [ ] Gated, each needing separate approval: acceptance into main, publishing, Advisor function deployment, database changes, live Studio integration

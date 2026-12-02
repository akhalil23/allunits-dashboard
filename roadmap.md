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

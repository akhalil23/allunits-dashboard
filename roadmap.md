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
- [ ] Phase 1 closure confirmation and protected baseline record (commit, structure fingerprint, schedule and evidence checksums); P2-R1 recorded
- [ ] Read-only assessment: native sign-in controls, password recovery, username enumeration, login throttling
- [ ] Credential safeguards built under `security/` only (server-side password rules, temporary credentials, forced change that cannot be bypassed by direct requests, session revocation) and tested in the isolated stack
- [ ] Account lists for SP Office confirmation: named unused Board accounts, numbered placeholders, all 37 predictable-password Board accounts, 26 unit accounts, Pillar Champion handover (no account changed)
- [ ] Controlled credential-rotation runbook
- [ ] Healthcare Reporting Studio access model reviewed read-only
- [ ] Revised Phase 2 architecture, complete capability and scope matrix, migration and rollback strategy (documents only; no tables, no migration)
- [ ] Remaining risks and GO/NO-GO; delivered in Files
- [ ] Not authorized, waiting on separate approval: production deployment of the safeguards, any password reset or suspension, Phase 2 isolated implementation, Step B

Open points to report: per-unit reports cannot be stored today (existing database rule admits only university and per-pillar reports); unit AI insights card is not shown on any screen, so the candidate limits that service to executive roles; backend sign-in vs. no-lookup sign-in to be decided on test evidence.

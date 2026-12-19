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

## Healthcare Dashboard V3 (owner approval of 4 Dec 2026; development draft only; demonstration 17 Dec 2026)
- [x] Audit verified against the Hub; plan, selective freeze policy and export specification in Files (sp-hub-2.0/healthcare-v3)
- [x] Phase 0: project notes copied; gates G1–G6 passed (protected-zone check, own test database, preview refuses unsigned requests incl. data files and assets, import-boundary test proven); structure export verified (SHA-256, size, all counts)
- [x] Phase 1: Contract 2 types, strict validator, assembler, institutional loader, rule-driven scenario generator; dataset in Files (`sp-hub-2.0/healthcare-v3/dataset`), restored into the ignored data folder, never committed
- [x] Phase 2: one calculation module (142 default / 156 alternative), with tests from the plan's wording and dataset-dependent checks
- [x] Phase 3: Executive Snapshot, Goals Overview, Goal Explorer (to Track), Quarterly Execution, Decisions & Blockers, Budget Intelligence moved to V3 in place; data ribbon; filters, open list and open record kept in the address; every count opens its records
- [x] Phase 4: KPI Intelligence tab; Dashboard Guide rewritten from the calculation module's own method sentences; local demonstration Advisor (deterministic, offline, limits stated); unapplied Advisor function candidate under `healthcare/candidate/`
- [x] Phase 5: independent calculation (1,670 figures, 0 different) and on-screen figure check (238, 0 different); desktop and tablet review; rehearsal notes; `scripts/healthcare/validate.sh` with six gates including a scan for institutional text in logs; report and screenshots in Files (`sp-hub-2.0/healthcare-v3/validation-2026-12-04`)
- [x] Refinement of 5 Dec 2026: scenario revision 2 (Q4 2026 illustrative targets: 6 met, 6 partially met, 4 not met, 4 without a value; only target-bearing indicator values changed; previous scenario archived in Files); "partially met" band in the calculation module, screens, Guide and Advisor; light-theme label contrast; phone layout reviewed; Advisor now recognises Track codes; Advisor checked against the figures on the dataset
- [x] Final readiness outputs of 5 Dec 2026: full regression on a copy of commit `aa94b1d` (all suites passed; boundary test corrected for the release-candidate sidebar), screenshots (seven tabs, both themes, three sizes), presidential walkthrough, readiness report in Files (`sp-hub-2.0/healthcare-v3/readiness-2026-12-05`)
- [ ] Waiting on the owner: correction at source of the Champion name spelled two ways on Goals 1 and 5
- [ ] Waiting on the owner: confirmation that no shared preview link exists; separate approvals for accepting the draft, publishing, database changes, function deployment, Studio connection

## Healthcare V3 controlled release preparation (owner instruction of 5 Dec 2026, 17:10 UTC; nothing deployed)
- [x] Secure delivery: unapplied table candidate, reader, loader script; isolated access matrix, safeguards/Phase 2/rollback compatibility, published-files scan and browser check (`scripts/healthcare/delivery/run.sh`)
- [x] Reporting Studio link in the Healthcare sidebar (new window, nothing passed)
- [x] Differences published / main / V3 established; release order, record and rollback in Files (`sp-hub-2.0/healthcare-v3/release-2026-12-05`)

## Healthcare V3 final release preparation (owner instruction of 5 Dec 2026, 17:43 UTC; nothing deployed)
- [x] Earlier Healthcare sample removed from the application (one authorized protected-file exception, pinned by checksum); published-files scan now searches for its texts too
- [x] Stakeholder delivery edition of the dataset (original budget wording, original indicator wording and record-origin marker withheld); reconciled with the validated dataset; reader refuses withheld fields
- [x] Read-only pre-flight of the live backend; release checks and the one full regression on the release commit; release record, rollback and results in Files (`sp-hub-2.0/healthcare-v3/final-release-2026-12-05`)
- [x] A preparation (owner-approved revised sequence, 6 Dec 2026): approved table SQL recorded as migration 0004 in this draft only; verified against the approved script (terminal newline only), with read-only checks of access, write restrictions and integrity safeguards. Table remains empty. Application type regeneration discarded to preserve the selective freeze. Acceptance carries the structure change to the app; no live change now.
- [x] Freeze record reconciliation (owner instruction of 6 Dec 2026, 08:09 UTC): `release/HEALTHCARE-V3-ACCEPTANCE.md` added beside the unchanged baseline record of `e813513`; the protected-zone check accepts the analysis page and the three migration files only with their recorded checksums (five refusal tests); live backend read-only: migrations 0000–0003 applied with main's checksums, table absent, so acceptance applies exactly one database change; evidence in Files (`sp-hub-2.0/healthcare-v3/acceptance-2026-12-06`)
- [x] Draft updated with main's one notes-only commit (`7f87daf`, 6 Dec 2026): every draft change re-applied; only `roadmap.md` needed a hand merge; protected-zone check passes afterwards
- [x] C: accepted on 6 Dec 2026; migration 0004 applied once (history checksum equals the recorded file); live structure 23→24 tables, 48→49 rules, nothing else changed; `verify-recorded-table.sql` passed on the live table.
- [x] B: the two checksummed stakeholder delivery files loaded on 6 Dec 2026 (label `healthcare-v3-2026-12-05`), both active, stored checksums equal Files; visitors refused. Record in Files (`sp-hub-2.0/healthcare-v3/production-load-2026-12-06`).
- [x] Generated table description pinned as an owner-approved exception (6 Dec 2026, 08:26 UTC) and recorded in the acceptance record.
- [x] D: published on 6 Dec 2026 from `0f1d58d` after the protected-zone check and `delivery/run.sh` passed; live visitor, public-files, dataset and synchronization checks passed (Files: `sp-hub-2.0/healthcare-v3/publication-2026-12-06`).
- [ ] Waiting on the owner: signed-in live acceptance (Healthcare executive, administrator, one unit or board account, Reporting Studio click, sign-out/sign-in).
- [ ] Waiting on the owner (not blocking): link back from the Reporting Studio; Champion spelling corrected in the Studio; confirmation that no shared preview link exists

## SP Hub home page and unified navigation (instructions of 6 Dec 10:15 UTC)
- [x] `/hub` home page with University and Healthcare workspaces; Healthcare workspace with the Dashboard and the Reporting Studio; navigation between Hub, workspace, dashboard and Studio on desktop and phone
- [x] Single-purpose accounts keep their direct landing; bookmarks and page guard unchanged; targeted tests, browser check, published-files scan, protected-zone check; record in `release/SP-HUB-HOME.md`
- [ ] Waiting on the owner: authorization to publish (then the mandatory `scripts/healthcare/delivery/run.sh` first) — administrators landing on the Hub home page was confirmed on 6 Dec
- [x] Link back from the Reporting Studio: implemented separately by the owner in that project (owner statement of 6 Dec; not verified from here)
- [ ] MANDATORY GATE (owner decision of 6 Dec 10:39 UTC) before deploying the credential safeguards or the Phase 2 cut-over: carry the `/hub` lines into the frozen candidates, regenerate the cut-over copies, full regression, new freeze record

## Healthcare automated data integration (owner authorization of 6 Dec 2026, 10:57 UTC; nothing deployed)
- [x] Proposal approved as the direction: signed publication from the Reporting Studio, immutable versioned quarters, Hub receives only
- [x] Studio handover and 13 signed test fixtures received (handover 2026-12-06, Contract V2 schema 2.1.0)
- [x] Contract V2 schema 2.1.0 updates: environment marker, ActionUpdate.summary, canonical JSON ordering, preserve demonstration compatibility
- [x] Unapplied backend candidates under `healthcare/candidate/`: database candidate (publication storage, receipts, versioning, activation flag) and receiver edge function (Standard Webhooks HMAC-SHA256 raw bytes, timestamp, environment, idempotency, atomic transaction)
- [x] Execute all 13 test fixtures against the isolated test stack with the test clock and secret (100% pass required)
- [x] Dashboard presentation updates: official publication labels, Action summaries, corrected/re-issued markers, "Not published" state for quarters lacking official publications, activation gate
- [x] Isolated verification: access matrix, compatibility, bundle scan, browser checks, demonstration compatibility verified; published address HTTP 200 (no live signed-in acceptance claimed)
- [x] SP Hub production deployment (owner authorization of 8 Dec 2026, 16:40 UTC): migrations 0005 and 0006 applied and verified, `healthcare-receiver` deployed (signature only, no user token), official mode off, demonstration dataset untouched; record `release/HEALTHCARE-INTEGRATION.md`, evidence in Files (`sp-hub-2.0/healthcare-integration-2026-12-08`)
- [x] `HS_HUB_SIGNING_SECRET` entered by the owner in the secure form (8 Dec); live receiver refuses unsigned, wrongly signed and user-token requests
- [x] Frontend published on 8 Dec 2026 from `3f6f18b` after `delivery/run.sh` (33/33, 11/11, scan clean, 15/15), the staging scan and the protected-zone check passed; includes the SP Hub home page
- [ ] Waiting on the owner: Reporting Studio side (same signing secret, receiver address, production environment), then the first official publication; signed-in live acceptance of the published site
- [ ] Not authorized: first official activation (`hc_set_official_mode`) and demonstration deactivation

- [ ] Coordinated Studio-to-Hub deployment and first real delivery: waits on explicit production authorizations and Studio-side activation; final full regression and `/hub` compatibility gate before release.

- [ ] LAU SAML sign-in: identity provider registered on the SP Hub backend on 8 Dec 2026 (no button, no account linking). Waits on the owner confirming this is the intended backend (Hub vs Reporting Studio), then the attribute specification and report for LAU IT.

## Healthcare Hub landing correction (owner request, 8 Dec 2026 17:28 UTC)
- [x] Reuse /hub Healthcare workspace as the post-login Healthcare Hub; preserve dashboard bookmarks and direct Studio links
- [x] Verify targeted navigation and permission regressions; record and pin the approved frontend-only exception
- [x] Not published; publication remains separate; no authentication, backend, official-mode or frozen candidate change

## Live progress on the Healthcare dashboard (owner decision, 13 Dec 2026 10:11 UTC)
- [x] SP Hub accepts a quarter that is still open: receiver, receiving procedure (migration 0007) and dashboard reader; open quarter marked "In progress"
- [x] SP Hub frontend publication requested 13 Dec 2026 from `db4b3b5` after `delivery/run.sh` passed (33/33, 11/11, scan clean, 15/15), staging scan and protected-zone check clean; carries the Healthcare Hub landing and white look. Signed-in check of the published site not done
- [ ] Reporting Studio: remove its closed-quarter rule and publish automatically on each submission; built in the Studio project, not here

## Healthcare readability (16 Dec 2026)
- [x] Move repetitive methodological captions and footnotes into accessible information controls across five Healthcare tabs; preserve figures, rules, provenance and Guide.
- [x] Targeted regression: 64 tests passed, one dataset-dependent skip; protected-zone and preview compilation clean. Information controls verified by mouse and keyboard at desktop/mobile sizes. Preview only; no publication.
- [ ] Full signed-in Healthcare review and dataset milestone: blocked by unavailable authorized session and local dataset; no access or data changes made.

## Restricted SP Hub LAU SSO pilot (17–18 December 2026)
- [x] Dedicated token, restricted entry, actual session identity and unchanged normal password login committed.
- [x] Isolation checks, mandatory pre-publication verification (PASS on `038a036`, evidence in Files `sp-hub-2.0/saml-2026-12-17/prepublication`) and publication requested 18 Dec 2026.
- [x] Account-creation guard and allowlist applied and verified 18 Dec 2026 (migration 0008, ticket-aware administrator creation; evidence in Files `sp-hub-2.0/saml-2026-12-17/guard`). Sign-up still switched off.
- [x] Owner confirmed live Admin panel test account creation and deletion both succeeded (18 Dec, 12:29 UTC).
- [x] Owner: switch Disable sign-up OFF only after the corrected Site URL is confirmed; then run the live rejection checks before Elie's next test.
- [ ] Elie's first institutional sign-in after the owner switches sign-up OFF; he lands with no permissions (none are to be granted here).
- [x] 18 Dec: first LAU IT test returned to the obsolete address with `signup_disabled`; return handling on /login and pilot sign-out corrected (17 pilot tests, preview browser check). Mandatory release verification PASS on `6106616`: 255 tests passed, 1 skipped; 1,675 figures unchanged; access 33/33; compatibility 11/11; browser 15/15; published files clean. Publication requested; live deployment not yet confirmed.
- [x] Owner: set the sign-in Site URL to `https://sp-dashboard.lau-ih.com/login` (More → Users → Settings → Advanced).
- [x] After live administrator creation is confirmed and sign-up is switched on (18 Dec, all refused, 110 accounts): two live rejection tests (unauthorized address; password registration with the allowlisted address), then GO for the second test.
- [x] 19 Dec: institutional logout redirect to the LAU logout page after confirmed session clearance (21 pilot tests). Mandatory release verification PASS on `39646dd` (259 tests, 1 skipped; 1,675 figures unchanged; access 33/33; compatibility 11/11; browser 15/15; published files clean; evidence in Files `sp-hub-2.0/saml-2026-12-17/prepublication-logout`). Published and confirmed live. Site URL and redirect list hold no `gsr-dashboard.lau`.
- [x] Elie's first institutional sign-in completed 18 Dec 13:26 UTC: account created through the registered provider, no permissions.
- [ ] Elie: end-to-end test including the LAU logout redirect (not exercisable without a real LAU account).

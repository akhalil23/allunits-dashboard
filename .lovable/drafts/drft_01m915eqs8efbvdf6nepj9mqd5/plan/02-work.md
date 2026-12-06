## Work, in order

**Phase 0 — remaining gate work**
- Copy the three project-notes files byte-for-byte (`AGENTS.md`, `src/staging/AGENTS.md`, `src/lib/healthcare/AGENTS.md`).
- `scripts/healthcare/verify-protected.sh`; shown failing on a temporary edit to a protected file, then restored.
- Import-boundary test in `src/lib/healthcare/`; shown failing on a deliberate violation, then removed.
- Data folder `src/lib/healthcare/demo/data/` with its own ignore file, and `scripts/healthcare/restore-dataset.sh`. The export is stored unchanged with its checksum in Files (`sp-hub-2.0/healthcare-v3/dataset/`) and restored from there; it is never committed.
- One short gate report to you, then on to Phase 1.

**Phase 1 — Contract 2 and dataset machinery**
- Contract 2 types, strict validator (whole payload refused on any failure), assembler.
- Institutional loader (reads only your export; reconciles counts and SHA-256 before use) and a rule-driven synthetic scenario generator, as separate modules joined only by the assembler; data class and provenance on every record and derived figure.
- The institutional layer is your export only; nothing is invented. Screens show "Demonstration dataset not loaded" when the files are absent. Tests use tiny "TEST-ONLY" fixtures no screen can load.
- Your eight decisions of 19:08 UTC are applied: Track budget lines counted in their Step once; to-be-determined lines outside the known fixed total; original budget text kept in the dataset but hidden in drill-downs; no institutional KPI attainment; direct source respected for all 98 Steps; Q1 2027 illustrative only; Champion and SPOC names exactly as recorded; missing assignment flags shown as unknown.

**Phase 2 — one calculation module**
Pure, tested, obligation model as a parameter (142 default, 156 alternative): seven statuses plus Not Reported; four independent coverage measures; Step-balanced progress with counted/total, direct and derived sources, no substitution, no carry-forward; four separate signal counts; six budget classifications; indicator result states and versions. Disabled methods stay absent.

**Phase 3 — core tabs, upgraded in place**
Executive Snapshot, Goals Overview, Goal Explorer (Goal → Action → Step → Track), Quarterly Execution, Decisions & Blockers, Budget Intelligence; persistent "Synthetic demonstration data" ribbon; filters (quarter, Goal, Action, priority, status, level) kept in the address. Fixes the two known Budget defects. `HealthcareSidebar.tsx` keeps the three lines the cut-over generator rewrites.

**Phase 4 — KPI Intelligence, Guide, Advisor**
KPI tab (three levels, verbatim wording, versions, result states; achievement only on labelled synthetic targets). Dashboard Guide rewritten with approved / provisional / disabled lists. Local demonstration Advisor; candidate function under `healthcare/candidate/`.

**Phase 5 — validation and rehearsal**
Figure-by-figure check against the dataset by an independent calculation, desktop and tablet review, rehearsal notes and fallback screenshots in Files.

**At every milestone:** protected-zone check, existing 73 app tests, type check, analytical validation, `roadmap.md` updated.

## What I need from you
- Approval of this plan, which switches the draft to building.
- Confirmation that no shared preview link exists (Share dialog); I cannot list them from here. This does not hold up the build.

## Stop conditions
Any gate failing; any need to touch a protected path; any step that would write to a database, change a backend function, or reach the Reporting Studio; export counts or checksum not reconciling.

## Not done under this plan
Accepting the draft, publishing, database scripts, function deployment, data load into any database, Studio connection, changes to sign-in, SSO, accounts, permissions or the scheduled synchronization, shared preview links.

## Technical details
- New folders: `src/lib/healthcare/contract/` (types, validator, assembler), `src/lib/healthcare/demo/` (`institutional/`, `synthetic/`, `data/` ignored), `src/lib/healthcare/calc/`, `src/lib/healthcare/advisor-demo/`, `healthcare/candidate/supabase/functions/healthcare-advisor/`, `scripts/healthcare/`.
- Dataset files are loaded with an optional glob import so the app builds and shows the "not loaded" state when they are absent; tests needing them skip.
- `HealthcareDataProvider` supplies assembled Contract 2 periods only. The pilot reader (`data.ts`) stays in the code for production but is not called in this draft; the boundary test asserts the V3 data path makes no network or backend call.
- No new package, no change to `package.json`, build settings, `src/App.tsx`, shared screen parts or theme; charts reuse what the Healthcare tabs already use.
- No database script is recorded, so acceptance could not carry one to main.

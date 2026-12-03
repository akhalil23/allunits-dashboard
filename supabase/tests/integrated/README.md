# Integrated candidate suite (permanent regression)

Everything needed is in the repository: test definitions, synthetic fixtures, expected results, scripts.
Nothing is read from `/tmp` or from a production backup; the pre-Step-A code comes from git (`622729d`).
It never connects to production: local PostgreSQL, a real local sign-in service, local data APIs and
local backends that block every outbound request.

    bash supabase/tests/integrated/run.sh /mnt/documents/sp-hub-2.0/<folder>/evidence

- `setup.sh` builds five stacks: `legacy` (before Phase 1), `current` (as deployed), `candidate`
  (credential safeguards + scripts 10, 11, 12 + cut-over functions) and the two mixed deployment states.
- `expected/function_matrix.json` is the Phase 1 matrix (14 requests x 21 identities = 294 cases).
- `expected/deviations.json` lists every answer allowed to differ from today. Anything else fails.
- `integrated_test.ts` is the suite; `browser.sh` + `browser_check.py` drive the staging screens against
  the candidate stack through `vite.isolated.config.ts` (harness server only).
- `accounts.sql`, `fixtures.sql` are synthetic. The published month is produced by the pipeline's own functions.

After changing a backend function that has a cut-over copy, run `python3 security/phase2/cutover/derive.py`
(setup refuses to start otherwise). `supabase/tests/authorization/setup.sh` is the Phase 1 original and
needs a production backup; this suite replaces it for regression.

## Final integrated candidate (3 Dec 2026)

- `storage.sh` (sourced by `setup.sh`) builds the platform's open-source storage server at a pinned release and runs it
  on two more stacks, `st_current` and `st_candidate`, each with its own database copy, sign-in service, data API and
  backend. The project's report-file rules are put back unchanged on the service's own tables.
- `final_test.ts`: running versions equal the source on disk (F01), report files through the real storage service
  (F02-F06: private bucket, per-identity downloads equal to today, writes, signed links, expiry, revocation), concurrent
  administration (F07), session continuity (F08), rollback before and after several grants per account (F09, F10), timings (F11).
- `app.sh` assembles the release-candidate app in `/tmp/integrated/app` (project + credential safeguards + Phase 2
  candidate + generated copies, minus `security/phase2/candidate/REMOVED.txt`) and runs its tests, a production build
  scanned for preview code, or serves it against `st_candidate` (`vite.candidate.config.ts`).
- `candidate_browser_check.py` drives that app: the app's own sign-in page, every existing dashboard address, the
  gateway, the Access Management Center and several grants per person.
- `../run-all.sh <folder>` runs this suite and every other one from a clean start.

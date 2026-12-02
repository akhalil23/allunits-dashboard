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

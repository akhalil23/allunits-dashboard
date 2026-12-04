# SP Hub 2.0 — frozen release candidate (second freeze)

Frozen on 3 December 2026 (owner instruction, 16:22 UTC). Nothing here is deployed. Replaces the freeze of `d484cb3`,
which stays archived in Files (`sp-hub-2.0/frozen-candidate`).

| Item | Value |
|---|---|
| Frozen commit | `e8135136912a41065be47184b346730d112a0e86` |
| Tree | `fd1148177df5e80738ad4b5b1e7d2bf31122a474` |
| Credential safeguards candidate | `security/phase1/candidate-credentials` tree `bb402a46bc6977386a6c2259684249ccbc7063fc` |
| Phase 2 database scripts (unchanged since d484cb3) | `security/phase2/candidate/database` tree `e41028407e383fd0fc7c10013abeebf3b408a693` |
| Phase 2 candidate and generated copies | `security/phase2` tree `a71a317482a521a8e0097710767e1d49509d6302` |
| Test runner, fixtures, expected results | `supabase/tests` tree `70bdf49677d5c752c4d38a6c20e34a3dafcba06e` |
| Gateway source and decision fixture (unchanged) | `src/staging` tree `66103d2255eca7044113c4797d5bcd014d8adff3` |
| Live app as the candidate's base (unchanged) | `src` tree `5a1a19d07455dd015495f07f3ccf46eb09557e69` |
| Full regression | run once at this exact commit, 0 uncommitted files, ALL SUITES PASSED; evidence in Files `sp-hub-2.0/frozen-candidate-2/evidence` |
| Archives (Files) | `sp-hub-2.0/frozen-candidate-2`: source, production build, evidence, change record, full diff, SHA256SUMS |

Changed relative to `d484cb3`: the credential safeguards' database script and rollback script, its two password
functions and shared helper, the credential test setup and tests, the two generated cut-over copies of those functions
(regenerated, generator untouched), and project notes. Phase 2 scripts, the gateway, Healthcare interface code, the live
app and all calculations are identical.

Check: `release/verify-freeze.sh`. Before the production cut-over the full regression is run again on this exact
commit. A frozen path changes only for a genuine defect; then run `supabase/tests/run-all.sh` and write a new record.

## Selective freeze (owner approval of 4 December 2026, 18:32 UTC)

`e813513` stays the immutable baseline and the release line: main remains identical to it in every frozen path, and the
credential safeguards and Phase 2 are released from it under their unchanged conditions. Healthcare Dashboard V3 is
developed only in a development draft, inside the Healthcare folders (rules: root `AGENTS.md` and
`src/lib/healthcare/AGENTS.md`). Accepting that draft into main is a production step: explicit approval, protected-zone
check, no demonstration data, `derive_app.py` re-run, full regression on the exact result and a new record here.
Approved plan and policy: Files `sp-hub-2.0/healthcare-v3`.

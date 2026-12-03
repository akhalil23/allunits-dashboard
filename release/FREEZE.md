# SP Hub 2.0 — frozen release candidate

Frozen on 3 December 2026 (owner instruction, 16:10 UTC). Nothing here is deployed.

| Item | Value |
|---|---|
| Frozen commit | `d484cb33b0e7506bf2c871f21a0101c8ef3275b9` |
| Tree | `c9e9a7ce0b41d0bb8f36a6f86029a735d1bc2ad4` |
| Credential safeguards candidate | `security/phase1/candidate-credentials` tree `028eca11d17d214154bcad1ff38268efd849a38a` |
| Phase 2 database scripts | `security/phase2/candidate/database` tree `e41028407e383fd0fc7c10013abeebf3b408a693` |
| Phase 2 candidate and generated copies | `security/phase2` tree `fcfcc081034a8d94f2d3a646f6e1a5b1ecf53adf` |
| Test runner, fixtures, expected results | `supabase/tests` tree `b71399a3bd5770380c35abf50fcc6563507665ce` |
| Gateway source and decision fixture | `src/staging` tree `66103d2255eca7044113c4797d5bcd014d8adff3` |
| Live app as the candidate's base | `src` tree `5a1a19d07455dd015495f07f3ccf46eb09557e69` |
| Archives (Files) | `sp-hub-2.0/frozen-candidate`: source, production build, evidence, SHA256SUMS |
| Full regression evidence | `sp-hub-2.0/release-candidate/evidence`, run at commit `dc9de18` |

Difference between the fully tested commit `dc9de18` and the frozen commit: report links in the candidate app last
five minutes instead of one hour (`derive_app.py`, generated `hooks/use-reports.ts`, one new test), one summary line
in `final_test.ts`, and notes. Checked at the frozen commit: candidate app tests 69/69, type check 0 errors,
production build clean of preview code. The service suites were not re-run; the link lifetime is a value the app passes
to the storage service, whose expiry behaviour the suites already cover.

Check: `release/verify-freeze.sh`. A frozen path changes only for a genuine defect; then run
`supabase/tests/run-all.sh` and write a new freeze record.

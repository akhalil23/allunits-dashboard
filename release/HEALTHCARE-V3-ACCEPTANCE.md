# Healthcare Dashboard V3 — acceptance record (supplement to FREEZE.md)

Written on 6 December 2026 (owner instruction, 08:09 UTC) to prepare the Healthcare V3 draft for acceptance into main.
Nothing here is deployed: acceptance, the live data load and publication each still need separate explicit approval.

`e8135136912a41065be47184b346730d112a0e86` stays the immutable historical baseline. `FREEZE.md` and
`verify-freeze.sh` are unchanged and remain the record of that baseline; the credential safeguards and Phase 2 are
still released from it under their unchanged conditions. After acceptance, `verify-freeze.sh` lists exactly the paths
below as differences from the baseline; the check that applies to main from then on is
`scripts/healthcare/verify-protected.sh`.

## What differs from the baseline, and nothing else

| Authorized change | Paths | Owner decision |
|---|---|---|
| Healthcare Dashboard V3 (replaces V2 at the existing address), Reporting Studio link, removal of the earlier sample | `src/components/healthcare/`, `src/lib/healthcare/`, `src/pages/HealthcareDashboard.tsx`, `src/hooks/use-healthcare-advisor.ts` | 4 and 5 Dec 2026 |
| Analysis page no longer embeds the earlier sample (one protected file) | `src/pages/HealthcareAnalysisReport.tsx`, sha256 `f1dc5d3b57762dd1faa1a005c5d0a4ca6cf1efc57749057ff8e56b43f89e6fa4` | 5 Dec 2026 |
| Secure dataset table, one additive database change | `drizzle/migrations/0004_healthcare_v3_secure_dataset_delivery.sql` sha256 `b94464a626f0cf20c121b468058ad0a2732ad8927168dcea7f41e7e1455e938f`; `drizzle/migrations/meta/0004_snapshot.json` sha256 `59907559634afa1a310472954f0f5f4f810d196846163c0d4472a3b85853c47a`; `drizzle/migrations/meta/_journal.json` sha256 `bdadc7789a7576851d8ed41b35621f08ba96c3cc92db3cf4a62cf10c5f4fac05` (one entry appended, entries 0000–0003 unchanged) | 6 Dec 2026 |
| Generated description of the new table for the application (written by the platform after the table was created; 37 added lines, all inside the `hc_v3_dataset_files` entry, no line removed or changed; type descriptions only, no behaviour) | `src/integrations/supabase/types.ts`, sha256 `64dad90f9a0d0730842aeff418db2f5240cb4d59a3be9a0aecb90b33ac0b9a1c` (platform commit `836085d`) | 6 Dec 2026, 08:26 UTC |
| Unapplied candidates, development and release tooling, notes | `healthcare/candidate/`, `scripts/healthcare/`, `roadmap.md`, `AGENTS.md` files, `.lovable/`, this file | 4–6 Dec 2026 |

The recorded table script equals the approved candidate `healthcare/candidate/database/01_hc_v3_dataset_delivery.sql`
(sha256 `0b815bbad2e615c966b904ad1e1c3199672bc1db3a1a2003aaaeda39f214bc2a`) except for its final line break. It creates
`hc_v3_dataset_files`, its unique index, its privileges and one read rule, and touches no existing table, function,
rule, snapshot object or schedule.

Identical to the baseline (git trees): `supabase` `a11543c5a66fc050b458c8185bb02f450f2e7fa1`, `security`
`b577c7a08eed3039b64be93563331b4719bca14e`, `public` `682f1ade9a3b8197c1b8479d2bde43c4eeef449a`, `src/staging` (apart from its
`AGENTS.md` notes), packages
and build settings, and everything in `src` outside the Healthcare paths above. No backend function, sign-in code,
University dashboard, monthly synchronization, credential safeguard or Phase 2 file is changed.

## Tested candidate and what changed after it

| Item | Value |
|---|---|
| Tested release candidate | `4dcf1a232aa5cdd33feca77458e7ada30f9ad41a`, tree `ed54fe379fcf2e6ce2189fc81ca505f489d04cf1` |
| Full regression | run once on that commit, ALL SUITES PASSED; Files `sp-hub-2.0/healthcare-v3/final-release-2026-12-05` |
| Application source since then | identical: `src` tree `a1bb7981dd4fed0fc5a8dc8f1c48ca3678d9d4f3` at both `4dcf1a2` and `df0672d`; afterwards only `AGENTS.md` notes changed under `src` |
| Changed since then | the three migration files above, `scripts/healthcare/delivery/verify-recorded-table.sql`, `scripts/healthcare/verify-protected.sh`, notes, `release/` |

No regression suite reads the new migration (the snapshot suite applies only `0001`; the integrated suite excludes
`drizzle/`), so the regression evidence of `4dcf1a2` stands for this candidate (owner instruction of 6 Dec 2026: reuse it).

## Conditions of the selective freeze

- Protected-zone check: `scripts/healthcare/verify-protected.sh` passes; its only exceptions are the analysis page and
  the three migration files, each pinned by checksum.
- Demonstration and institutional data: no data file is tracked. The scenario generator stays as development tooling
  (owner decision of 5 Dec 2026) and is not part of the published files.
- `derive_app.py`: re-run inside the full regression of `4dcf1a2`; application source is identical since.
- Acceptance applies exactly one database change (`0004`): the live backend has applied `0000`–`0003` with the same
  checksums as the files on main, and `hc_v3_dataset_files` does not exist there (read-only check of 6 Dec 2026).
- After acceptance: run `scripts/healthcare/delivery/verify-recorded-table.sql` against the live table (empty, read
  rule, no write privilege for application users), then the data load and publication on their own approvals.

Evidence: Files `sp-hub-2.0/healthcare-v3/acceptance-2026-12-06`.

## Addendum — 6 December 2026, after acceptance

Acceptance applied migration 0004 once (history checksum equals the recorded script). The two stakeholder delivery files were loaded live under the label `healthcare-v3-2026-12-05` with checksums equal to Files (`sp-hub-2.0/healthcare-v3/production-load-2026-12-06`). The owner approved the generated type description above as a further pinned exception and authorized publication through the existing address, conditional on the protected-zone check and `scripts/healthcare/delivery/run.sh` passing.

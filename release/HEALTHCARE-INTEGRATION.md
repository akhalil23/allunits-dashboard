# Healthcare automated integration — SP Hub production record

Owner authorization: 8 Dec 2026, 16:40 UTC ("SP Hub production deployment package, subject to sequential verification"). The baseline record `release/FREEZE.md` (`e813513`) is unchanged; this file lists the only protected paths that differ because of this authorization. Each is pinned by checksum in `scripts/healthcare/verify-protected.sh`.

## What was applied to the one live backend (8 Dec 2026)

| Step | Change | Source that was tested |
|---|---|---|
| 1 | Migration `0005_hc_official_publications` — three additive Healthcare tables, three read rules, immutability triggers, the atomic receiving procedure and the operator-only activation procedure | `healthcare/candidate/database/02_hc_official_publications.sql` (identical apart from the header comment and transaction statements, which the migration tool supplies) |
| 2 | Migration `0006_hc_official_privileges` — removes platform default privileges the approved script did not name (TRUNCATE, REFERENCES, TRIGGER; SELECT for visitors) and re-grants read-only access | Found by the post-apply check; mirror in `healthcare/candidate/database/03_hc_official_privileges.sql` |
| 3 | Function `healthcare-receiver` with user-token verification off for this function only (`supabase/config.toml`); every request must carry a valid Standard Webhooks signature, and a request carrying a user token is refused | `healthcare/candidate/supabase/functions/healthcare-receiver/` (index differs in its first comment line only; `_shared/logic.ts` byte-identical to the generated copy) |
| 4 | Secrets `HS_PUBLICATION_ENVIRONMENT=production` and `HS_HUB_SIGNING_SECRET` (entered by the owner in the secure form; never shown) | — |

Live structure: 24 → 27 tables, 49 → 52 rules, 6 → 8 triggers, 28 → 31 functions; nothing existing changed. Accounts 110, roles 110, active demonstration files 2 and monthly publications 9 are the same before and after.

## State left by this record

- Official mode is **off** (`hc_integration_settings.official_mode_active = false`); the demonstration dataset stays active and is what every Healthcare account sees.
- No publication and no receipt exists. Nothing was sent to the live receiver with a valid signature from this project.
- Switching official mode on is a separate owner authorization: `hc_set_official_mode(true, key, checksum, reason)` naming an accepted production publication.

## Protected paths that differ (and nothing else)

`drizzle/migrations/0005_hc_official_publications.sql`, `drizzle/migrations/meta/0005_snapshot.json`, `drizzle/migrations/0006_hc_official_privileges.sql`, `drizzle/migrations/meta/0006_snapshot.json`, `drizzle/migrations/meta/_journal.json` (two entries appended), `src/integrations/supabase/types.ts` (platform-generated description of the new tables and procedures), `supabase/config.toml` (one function block), `supabase/functions/healthcare-receiver/index.ts`, `supabase/functions/healthcare-receiver/_shared/logic.ts`.

## One further difference, not part of the integration

`src/integrations/supabase/previewAuthStorage.ts` — a platform-generated sign-in helper used only on preview addresses. The platform rewrote one line of it on 8 Dec 2026 (commit `138ae98`: one character class in the pattern that recognises a preview address). No project work touched it, it cannot be edited by hand, and it has no effect on the published addresses. Pinned by checksum; accepted by the owner on 8 Dec 2026, 16:46 UTC.

## Rollback

Before any publication is accepted: remove the `healthcare-receiver` function and its two secrets, then run `healthcare/candidate/database/02_rollback.sql` (it refuses once a publication exists). Afterwards: keep history, switch official mode off or correct forward. The application reads the demonstration dataset whenever official mode is off, so the published site needs no rollback for that.

## Carry forward

The credential safeguards and Phase 2 candidates predate these objects. Before either is deployed: keep Healthcare read access and the administrator's receipt permission on the three tables, give `healthcare-receiver` its place in the function inventory as the one signature-authenticated machine endpoint, regenerate the cut-over copies and re-run the full regression (same gate as `release/SP-HUB-HOME.md`).

## Addendum, 13 December 2026

- 09:47 UTC: the Reporting Studio delivered `2026-Q3#v1`; the live receiver accepted it. 09:52 UTC: the owner authorized official mode, switched on with `hc_set_official_mode` for that publication. The demonstration files stay stored and inactive in presentation only.
- 10:11 UTC, owner decision: the dashboard follows reporting progress live, so a quarter may be published while it is still open, automatically each time an update is submitted in the Studio. Changes on this side, all limited to the period-state rule (`open` or `closed`; a quarter that has not opened is still refused):
  - Migration `0007_hc_official_open_periods` replaces `hc_receive_official_publication` with one condition changed (source: `healthcare/candidate/database/04_hc_official_open_periods.sql`). No table, data, rule or privilege changed; visitors and signed-in users still cannot call it.
  - Function `healthcare-receiver` redeployed with the regenerated `_shared/logic.ts` (same one-rule change in the shared validator).
  - Dashboard: the same validator in the reader, an "In progress" mark on an open quarter, and the Guide wording. Not published by this record.
- Verified in isolation before applying: receiver fixtures 15/15, isolated database suite 24/24 (open accepted, not-opened refused), delivery and contract tests 67 passed. Live afterwards: official mode on, `2026-Q3 v1` current, 2 demonstration files, 110 accounts and roles, unsigned request refused.
- Order that matters: the published dashboard must carry the relaxed validator before the Studio sends an open quarter; an older published build refuses official data it considers invalid and shows no figures.
- Rollback: re-create the function from script 02 and redeploy the previous receiver; publications already accepted stay (history is immutable), so correct forward with a closed-quarter version.
- Platform-generated preview sign-in helper (`src/integrations/supabase/previewAuthStorage.ts`): rewritten again by the platform on 13 Dec 2026 (commit `852dbba`, two lines: a stronger random request id and a check that a reply comes from the parent window). No project work touched it. Accepted by the owner on 13 Dec 2026 (10:20 UTC); pinned at its new checksum.

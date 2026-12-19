# SP Hub home page — supplementary release record

Owner approval of 6 December 2026 (10:15 UTC): a central SP Hub home page with University and Healthcare workspace
entry points, limited to frontend navigation and routing. No database, backend function, sign-in, credential or
Phase 2 file changed; `security/`, `supabase/` and `src/staging/` are identical to `e813513`. Not published by this
record: publication needs a separate explicit authorization and the pre-publication run in
`src/lib/healthcare/AGENTS.md`.

## What changed outside the Healthcare folders (each pinned by checksum in `scripts/healthcare/verify-protected.sh`)

| Path | Change |
|---|---|
| `src/lib/route-access.ts` | `/hub` opens for every recognised, active account; `/` sends the administrator to `/hub`; every other landing and every other page rule unchanged |
| `src/App.tsx` | one route, `/hub`, behind the existing page guard |
| `src/pages/AdminPanel.tsx` | one menu entry back to the Hub home page |
| `src/pages/Hub.tsx`, `src/components/hub/HubParts.tsx`, `src/lib/hub-destinations.ts` | new: the page, its presentation (the Phase 2 gateway's look, without its access engine) and its list of destinations |
| `src/test/route-access.test.ts`, `src/test/hub-destinations.test.ts` | the administrator's landing expectation updated; Hub access and destination tests added |

Inside the Healthcare folders: a Hub entry and breadcrumb in the Healthcare menu and header, and the boundary test
allows the Hub to read the Reporting Studio address from `studio-link.ts`.

## Rules this page follows

- It lists a page only when the page guard would open it for the account; it holds no data and no rule of its own.
- The Reporting Studio is an outside address opened in a new window with nothing passed to it. Showing it says
  nothing about access to the Studio, which keeps its own sign-in and remains directly reachable.
- Ids, addresses and the `/hub` address are the Phase 2 gateway's. At the Phase 2 cut-over the gateway replaces this
  page at the same address and these three new files are removed.

## MANDATORY GATE before the credential safeguards deployment and before the Phase 2 cut-over

Owner decision of 6 December 2026 (10:39 UTC): neither deployment may start until `/hub` routing compatibility is
carried forward as below, the full regression has passed on the exact result and a new freeze record is written.
The candidates are not modified or deployed by this record.

1. Credential safeguards: `security/phase1/candidate-credentials/src/App.tsx` and `src/pages/AdminPanel.tsx` replace
   the live files and do not contain the `/hub` route or the menu entry. Deployed as they are, the administrator's
   landing at `/hub` would show "page not found". Before that deployment the two candidate files take these few
   lines, followed by the full regression and a new freeze record.
2. Phase 2: the candidate sends the administrator to the Admin Panel and mounts its own `/hub/*`; `derive_app.py`
   must drop this page's route when it adds the gateway's, and the cut-over copies are regenerated (already pending
   since the Healthcare V3 menu changed).

## Checks on 6 December 2026

Application tests (all), targeted navigation and access tests, browser check with stand-in accounts and no backend
(administrator, Healthcare, unit, board, pillar, visitor, phone), published-files scan, protected-zone check.
Evidence: Files `sp-hub-2.0/hub-home-2026-12-06`.

## Final decisions confirmed by the owner (6 December 2026, 10:39 UTC)

Administrators land on the SP Hub home page; single-purpose users keep their direct dashboard routing; the
Healthcare workspace gives access to Dashboard V3 and the Reporting Studio; cross-application links open in a new
window; the Reporting Studio's return navigation was implemented separately in that project. Publication authorized
on condition that `scripts/healthcare/delivery/run.sh` passes.

## Healthcare Hub landing correction (owner request, 8 December 2026, 17:28 UTC)

Healthcare accounts, including SPH (Healthcare executive), now start at `/hub?workspace=healthcare`, titled
Healthcare Hub, with Dashboard V3 and Reporting Studio choices. Healthcare-only accounts also see this workspace
when opening `/hub`. Other account landings, direct `/healthcare` bookmarks and all page permissions are unchanged.
The dashboard's Hub link returns to this workspace; its direct Studio link is retained. No new route, authentication,
backend, data-source, credential or Phase 2 change; no publication authorized by this correction.
The frozen overlays remain unchanged; their pre-cut-over compatibility gate must retain this Healthcare landing
as well as the existing single `/hub` route. Targeted route/destination tests and signed-in navigation are checked
for this correction; the full release/delivery gate remains mandatory before a separately authorized publication.

## Healthcare Hub appearance (owner request, 13 December 2026)

The Healthcare-focused home uses a white background, LAU-green heading and dashboard accent, a contrasting
Reporting Studio accent, and two prominent destination cards. Styles are scoped to the Healthcare Hub only;
University workspaces, access, navigation, authentication and data delivery are unchanged. The Hub page's new
checksum is pinned in the protected-zone check. Publication remains separately authorized.

## Restricted LAU SAML pilot (owner approval, 17 December 2026; continuation 18 December)

The owner authorizes a frontend-only exception for the dedicated SP Hub SSO entry and publication after targeted
checks and the existing Healthcare delivery release gate. Four exact files are pinned in verify-protected.sh:
src/pages/Login.tsx, src/components/auth/SsoPilot.tsx, src/lib/sso-pilot.ts and src/test/sso-pilot.test.ts.
The entry reuses the registered LAU provider and opens only for the separate SP Hub temporary token (fingerprint
only in application code), until 15 January 2027. The confirmation reads the signed-in identity, never a fixed email.
This presentation gate grants no access. Password authentication, roles, accounts, data and all backend settings
remain unchanged. No provisioning guard is applied and no signup setting is relaxed. A separately reviewed
provisioning guard must be applied and verified before global signup relaxation or first-time SSO provisioning.
Elie's test stays on hold pending his Reporting Studio authentication result and the owner's authorization.
Credential safeguards, Phase 2 copies, the January checkpoint and the immutable freeze record remain untouched.

The unapplied Studio-derived guard is staged at security/phase1/candidate-sign-in/database/sp_hub_sso_guard.sql.
It uses the registered SP Hub provider, a private expiring allowlist and single-use five-minute tickets; it grants
no roles. Administrator ticket adapters are not complete: all three live createUser branches and their credential
copy must issue and clean tickets before require_admin_ticket is enabled and before any signup relaxation.
Its compatibility with real first-time SAML provisioning remains a backend activation gate, not a publication claim.

### Account-creation guard applied (owner authorization, 18 December 2026, 09:45 UTC)

The owner authorized finalizing the pilot without waiting for the Reporting Studio result: deploy and verify the
guard and allowlist, keep "Disable sign-up" ON throughout, and return a GO/NO-GO for him to switch it OFF.
This supersedes the two paragraphs above where they say the guard is unapplied and the ticket adapters incomplete.
Applied: migration 0008 (byte-identical to security/phase1/candidate-sign-in/database/sp_hub_sso_guard.sql) with
require_admin_ticket on; allowlist of exactly elias.bouantoun@lau.edu.lb through provider
7c6b5d00-3420-4ce8-929c-2bc22e860e46 until 15 January 2027. admin-reset-password (live, credential copy and the
regenerated Phase 2 cut-over copy) issues and clears a single-use ticket around each of its three createUser calls
and tolerates only a missing ticket table. No account was migrated, no role granted, no sign-in setting changed.
Verification: supabase/tests/credentials/sso_guard.sh (real isolated sign-in service, sign-up switched ON) passed
2 + 14 + 9 checks, evidence in Files sp-hub-2.0/saml-2026-12-17/guard; live read-only checks confirmed the trigger,
private tables, 110 unchanged accounts, password sign-in, refused public registration and the LAU handshake.
Not run: the full regression (supabase/tests/run-all.sh) and a live administrator account creation.
Rollback: switch sign-up off first, then drop the trigger; the function tolerates the tables being absent.

### Return address and pilot sign-out correction (owner instruction, 18 December 2026, after the first LAU IT test)

The first institutional test passed LAU authentication and came back to the obsolete address `gsr-dashboard.lau`
with `signup_disabled`: the sign-in service's Site URL still held the old address (errors return there, not to the
address the sign-in started from) and sign-up was switched off. Frontend-only correction in the four pilot files
(src/pages/Login.tsx, src/components/auth/SsoPilot.tsx, src/lib/sso-pilot.ts, src/test/sso-pilot.test.ts): a sign-in
that returns without completing is explained on /login in fixed wording (address text is never printed), the pilot
entry is restored for the tab that started it (the remembered code is re-checked), and the pilot sign-out shows
progress, reports a failure while staying signed in, and states that the LAU session is not ended by it.
The Site URL is changed by the owner to https://sp-dashboard.lau-ih.com/login in the sign-in settings. No backend,
guard, allowlist, account or permission change. Native SAML single logout is not attempted (awaiting LAU IT).

### Institutional logout redirect (owner instruction, 19 December 2026)

Frontend-only change in src/components/auth/SsoPilot.tsx, src/lib/sso-pilot.ts and src/test/sso-pilot.test.ts: after the
SP Hub sign-out succeeds on the server and the device is confirmed to hold no session, an account signed in through
the LAU provider is sent to https://iam.lau.edu.lb/pkmslogout?filename=logout_planning.html (LAU's own logout page;
nothing is passed to it). A failed sign-out, or a session that cannot be confirmed cleared, shows an error and does not
redirect. A password account is never redirected. The sign-in service's Site URL and redirect allow-list were read on
19 Dec and no longer hold `gsr-dashboard.lau`. No backend, guard, allowlist, account or permission change.

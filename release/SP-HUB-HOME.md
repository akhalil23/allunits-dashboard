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

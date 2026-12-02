# SP Hub 2.0 — Phase 1: Security hardening (development and isolated verification only)

## Outcome

A tested, ready-to-deploy set of access restrictions closing S1–S6 and S9, with evidence and a deployment recommendation. Nothing reaches production in this phase: no live function, database object, account, schedule or published page changes until you authorize deployment.

Out of scope: Phase 2 access tables, the gateway, Healthcare V3 or ingestion, cross-project interfaces, domains, SSO, dashboard calculations, the Reporting Studio, the snapshot pipeline.

## What the checks for this plan confirmed

- Legitimate use of University data: all-unit and budget data are requested only by the Command Center and Pillar Champions screens; single-unit data only by unit dashboards and Evolution Lab; the freshness label by all University screens. Unit dashboards do not request all-unit or budget data.
- The single-unit check is skipped when the caller has no unit assigned, so non-unit roles (including Healthcare) can request any unit today.
- The two source fetchers, the legacy sign-in function and the four seeding functions have no caller in the app.
- Nine database helper functions can be called without signing in, including the username-to-sign-in-address lookup used by the login page.
- Sign-in addresses follow two internal patterns (109 accounts) plus one real e-mail address.
- New finding, read-only count: 64 of 110 accounts still have a password equal to their username (all 26 unit accounts, 37 of 80 Board accounts, the Pillar Champion account). 71 Board accounts have never signed in. No account was signed into or changed.

## Current-role authorization matrix (to be enforced server-side)

| Resource | admin | university viewer | board | pillar champion | unit user | healthcare roles | not signed in |
|---|---|---|---|---|---|---|---|
| Single-unit data | any | no | no | no | own unit only | no | no |
| All-unit data, budget | yes | yes | yes | yes | no | no | no |
| Freshness label | yes | yes | yes | yes | yes | no | no |
| Unit AI insights | yes | no | no | no | yes | no | no |
| Executive advisor | yes | yes | yes | no | no | no | no |
| Executive summaries | yes | yes | yes | yes | no | no | no |
| Healthcare data and advisor | yes (until Phase 2) | no | no | no | no | yes | no |
| Reports, saved sessions, tracker | unchanged existing rules, re-verified | | | | | | |
| Admin operations, sync, monitor | yes | no | no | no | no | no | no |
| Source fetchers | internal only | | | | | | |

The build starts by confirming each "no" against the screens each role can open; any cell that would remove something a role legitimately uses today is reported to you instead of applied.

## Work items

1. **University data reader (S1).** Apply the matrix to every request type; a missing, inactive or unrecognised role is refused. Same rules in monthly and live mode. No change to what is returned to permitted roles.
2. **AI and summary services (S2).** Role checks per matrix. Browser-supplied content treated as untrusted: size limits, shape checks, only user and assistant messages accepted. Healthcare advisor keeps its existing check and gets the same input limits. No server-side data grounding (deferred to V3).
3. **Source fetchers.** Internal calls only; the signed-in-user path is removed.
4. **Database helpers (S3).** No access without signing in; signed-in users can ask only about themselves, admins and backend services about anyone. Policies that use the helpers keep working; the three profile rules are scoped to signed-in users.
5. **Sign-in without account disclosure (S3).** Username and password are checked by one backend sign-in step that returns the same message for an unknown username and a wrong password; the public lookup is then closed. Same login screen, same usernames, same passwords. This is not SSO and not token sharing.
6. **Page guard (S4).** Explicit allow-list per page; missing, invalid, inactive or unrecognised role, or a failed role lookup, shows "access not configured" or signs out. No default role.
7. **Legacy endpoints (S5, S6).** Legacy sign-in function and the four seeding functions removed, including the names and passwords embedded in their source; their stored credentials listed for removal at deployment.
8. **Session token reuse (S9).** Reproduce in a test; if reproduced, a refresh request always obtains a new token.
9. **Fixed-password accounts (assessment only).** Per-role report of affected accounts and rotation options (forced change at next sign-in, staged reset by group, Board handled separately). No reset in Phase 1.

## Isolated environment

Extends the existing local test setup used for the snapshot remediation; never connected to production.

```text
local database (schema rebuilt from the project's database changes, checked against a read-only structure export of production)
 + local data API
 + local stand-in for the sign-in service (test accounts only)
 + backend functions run locally, with Google Sheets and the AI service replaced by stubs
 + app pages run against this local stack
```

Synthetic accounts for all 8 roles plus inactive, role-less, unknown-role and unit-less cases. The December 2026 publication is loaded from a checksummed read-only export for before/after comparison. No production account data is copied.

Limit: the real sign-in service's own throttling cannot be reproduced locally; it is checked in a controlled step at deployment.

## Tests and evidence

- Every role × every resource in the matrix, allowed and refused, by direct backend request.
- Not-signed-in requests to every function, helper, table and report file.
- Cross-workspace (Healthcare→University, University→Healthcare) and cross-unit requests.
- Missing, invalid, inactive, unknown role; expired and rejected tokens; sign-in, sign-out, password change continuity.
- Retired endpoints unreachable; no remaining references.
- Full snapshot reliability suite, unchanged.
- University figures and publication identity before and after: must be identical for December 2026.
- Healthcare: same Goal 3 figures before and after for permitted roles.
- Page-guard tests and browser checks per role.

## Staging, backup and rollback

- Candidate changes are kept in a staging folder that mirrors the real file locations, with the database change as an unapplied script; the test setup overlays them onto a temporary copy. Saving them does not alter the live functions, database or published pages.
- Before any later deployment: checksummed export to Files of access rules, helper definitions, permissions and the role table (no passwords).
- Proposed deployment order (for your later authorization): backend role checks → new sign-in step → publish pages → after a grace period for open browser tabs, close the public lookup → remove legacy functions.
- Rollback never reopens a gap: role checks are compatible with the current pages, so pages can be rolled back while the restrictions stay; only the lookup closure has a reversible fallback, time-limited.

## Deliverables

Authorization matrix as verified, list of affected files and database objects, test results, before/after figures, fixed-password assessment, remaining risks, deployment runbook, and a deploy / do-not-deploy recommendation.

## Decisions I will bring back, not take

- Any matrix cell that conflicts with real current use.
- Backend sign-in step versus keeping the public lookup with reduced output, if isolated testing shows a continuity risk.
- Credential rotation for the 64 username-password accounts and the shared Pillar Champion account.
- Removal of the legacy stored credentials.
- Production deployment and its timing relative to the 1 January run.

## Technical details

- `get-snapshot`: role allow-list per `kind`; unit check becomes `role === 'unit_user' && unit === requested`; role and active status read once server-side.
- `ai-insights`, `executive-advisor`, `fetch-executive-summaries`, `healthcare-advisor`: shared small authorization helper under `supabase/functions/_shared`; payload byte caps; message role filter.
- `fetch-gsr-data`, `fetch-budget-data`: accept only the internal service header.
- Database script: revoke `anon` execute on `has_role`, `get_user_role`, `get_user_unit`, `get_user_is_active`, `hc_can_read`, `hc_can_write` and the two trigger functions; self-or-admin-or-service check inside the `get_user_*` helpers and `has_role`; `profiles` policies `TO authenticated`; `get_auth_email_by_username` execute revoked in a second, separately deployable script. No table, column or snapshot object changes.
- New `sign-in` function: service-side lookup, password grant, uniform error; `Login.tsx` calls it and sets the session.
- `ProtectedRoute.tsx`, `use-user-role.ts`: deny by default, no fallback role, lookup errors surfaced.
- `auth-session.ts`: `refresh: true` always calls `refreshSession()`.
- Removed: `dashboard-login`, `seed-board-members`, `seed-named-board-members`, `seed-pillar-champion`, `seed-healthcare-user`, their `config.toml` entries.
- Tests: new `supabase/tests/authorization/` suite beside the snapshot suite; unit tests in `src/test`.
- `AGENTS.md`: rules for the server-side role matrix and the staging-until-authorized convention.

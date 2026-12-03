# Final release decisions: credential rollback guard, password-setting check, Healthcare requirements

Your decisions are recorded. The frozen candidate `d484cb3` is untouched. Reading it against your two credential
conditions found two genuine issues; both need a small, targeted correction before the safeguards are deployed.

## What I confirmed by reading the frozen candidate

| Your condition | Finding |
|---|---|
| Safeguards independently deployable | Confirmed. They depend on nothing from Phase 2; Phase 2 depends on them. |
| "Require current password" must not interfere with administrator resets or mandatory changes | By design it does not: both go through the backend, which sets the password with service authority; the mandatory change checks the current password itself. But the isolated tests never ran with this setting switched on, so it is not proven. |
| Same setting, today's live screen | Issue 1. Today's "change password" screen sends no current password. If the setting is switched on before the new app is live (the documented order), or left on after an app rollback, that screen is refused. |
| Rollback must not restore access to a credential-locked account | Issue 2. The current rollback script removes the lock check for everyone. The existing test shows it: an account waiting for its mandatory change reads data again after rollback. An expired temporary password would also stop expiring, and a session ended by an administrator would work again until its token ends (up to one hour). |
| Rollback must not undermine completed rotations | Passwords are not touched, so rotated passwords stay. The password rules stay too, provided the sign-in settings are not rolled back. |

## Proposed corrections (credential safeguards only)

1. **Guarded rollback.** The rollback script refuses, and changes nothing, while any account is locked: a mandatory
   change pending, a temporary password unexpired or expired-unused, or sessions ended within the last token lifetime.
   The message lists counts only. Same principle as the Phase 2 rollback.
2. **Safe retreat while accounts are locked.** The app and backend functions can go back; the database lock stays.
   Locked accounts remain locked and are resolved forward (owner sets the password, or an administrator issues a new
   temporary one after the forward fix). Recorded as the only permitted partial rollback, and tested in that mixed state.
3. **Setting order.** "Require current password" is switched on last, after the new app is live and checked, and
   switched off first in any rollback. Length, character types and the leaked-password check stay first, and are never
   rolled back.
4. **Proof with the setting on.** The isolated sign-in service runs with the setting on for the candidate, with checks
   that an administrator reset, a mandatory change and an ordinary change all still work, and that a direct change
   without the current password is refused. If the local service version cannot express the setting, this is checked
   on deployment day with the temporary test account instead, and said so.
5. **Tests.** Replace the present rollback test with: refused while locked; locked account still locked after an app
   and function rollback; allowed only when nobody is locked; rotated accounts unchanged throughout.

These touch frozen paths (the credential rollback script, its tests and the checklist), so they produce a new frozen
version. Nothing else changes. No Phase 2 file, gateway file or Healthcare file is edited.

## Regression and re-freeze

- Run the complete regression (`run-all.sh`) once on the corrected version and freeze it with a new record, archive
  and checksums. The record states exactly what differs from `d484cb3`, which is kept in Files.
- Before the production cut-over, run the complete regression again on the exact frozen release, as a release gate.

## Healthcare integration requirements document

One concise document in Files, in two parts.

**Confirmed architecture (your decisions H1–H9)**
- Stable identifiers for goals, actions, steps and optional tracks; action-level KPIs; versioned KPI definitions.
- Authorized, immutable, versioned publications; controlled corrections.
- The Reporting Studio owns authoritative reporting values. Healthcare V3 may calculate approved aggregations,
  coverage, comparisons and derived indicators from published data, each defined once, never duplicating a Studio formula.
- KPI semantics: direction, unit, baseline, target period, aggregation rule, missing-data handling.
- Budget: planned, allocated and utilized where authoritative; anything unsupported is shown as unavailable, never zero.
- One-way, authenticated, versioned published-period interface with publication identity, schema version, integrity
  validation, completeness checks, idempotency and atomic acceptance.
- Existing Healthcare viewer permissions; goal-specific access disabled.
- Goal 3 pilot preserved until V3 acceptance, then archived without deletion.
- Deployed database and authorization verification inside the Studio before any real data.

**Requiring Healthcare stakeholder approval**
- The calculation methodology itself, and the list of analyses V3 is allowed to derive.
- Per-KPI values of the semantics above; who approves a new KPI definition version.
- Track structure; whether a step may move between actions.
- Publishing authority and correction procedure; publication calendar.
- Authoritative sources for allocated and utilized amounts; fiscal-year definition.
- Technical owner of the Studio side of the interface and of the shared secret.
- Evidence and sign-off for the Studio verification (H9); V3 acceptance criteria and the archive decision for the pilot.

It also lists what the present provisional interface lacks against these decisions (tracks, action-level KPIs, KPI
definition versions, baselines, allocated and utilized amounts, an "unavailable" state, integrity and idempotency
fields) as requirements for the next interface version. No interface code is changed now.

## Not done under this plan

No production deployment, account change, sign-in setting change, SSO activation or real Healthcare data. The
1 January synchronization remains the checkpoint for Phase 2 production migration. The gateway review and the
credential deployment arrangements stay with you.

## Technical details

- `security/phase1/candidate-credentials/database/04_rollback.sql`: add a guard block that raises when
  `account_credentials` holds a row with `must_change_password`, or `sessions_valid_after` newer than now minus the
  token lifetime; keep `has_role` gate and the session-snapshot policy otherwise untouched.
- `supabase/tests/credentials/setup.sh`: candidate sign-in service started with the require-current-password setting;
  `cred_test.ts`: test 19 replaced by the four cases above, new case for the setting.
- Project rule "do not add Healthcare calculations" to the provisional feed is reworded to H3: only approved derived
  analyses, after the methodology is approved; the feed stays synthetic-only.
- Deployment checklist and runbook: setting order and partial-rollback rule; reissued in the readiness document.
- New freeze: `release/FREEZE.md`, `verify-freeze.sh`, archives under `sp-hub-2.0/frozen-candidate-2`.

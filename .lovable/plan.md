# SP Hub 2.0 — hold the frozen release and prepare the credential deployment gate

## Position

- Implementation is frozen at `e813513`. Checked now: every frozen folder is identical to that version, and nothing is uncommitted.
- Preserved in Files and left untouched: both frozen versions (`d484cb3`, `e813513`) with source, production files, evidence, checksums and change record; all earlier runbooks, reports and the pre-deployment backup.
- No development or regression cycle until the production release gate, unless a genuine defect appears.
- Nothing in production, no account, password, SSO or Healthcare data is touched by this plan.

## What I could and could not verify today (read-only)

| Item | Result |
|---|---|
| Public sign-up | Off |
| Sign-in methods | Email and password only |
| SSO | Not active |
| Token lifetime | Not readable without signing in to production |
| Minimum length, character rules | Not readable from here |
| Leaked-password protection | Not readable from here |
| Require current password | Not readable from here |

The last four are visible only on your settings screen (More → Users → Auth settings → Email) or through a real sign-in, which is not authorized yet.

## One document to prepare (no code, no frozen path)

Finding: the rollback check exists in the frozen scripts and in the final report, but the three earlier procedures in Files (credential rotation runbook, credential deployment readiness, release readiness checklist) still show the earlier order, "app, functions, database script", without the check. Someone following them could restore earlier functions while an account is locked.

I will write one "Credential Safeguards Deployment and Recovery Procedure" in Files that supersedes the order in those three. They stay preserved, unchanged; the new one names them as superseded.

Contents:

1. Pre-deployment verification (gate, before anything is changed)
   - Token lifetime: read from a real token of the temporary test account at the start of the window, compared with the settings screen. Recorded in the evidence.
   - Sign-in settings: you confirm minimum length, character types, leaked-password protection and require-current-password as shown on the settings screen; I record the values before and after.
   - Leaked-password protection: one live check with the temporary test account after it is switched on (a known leaked password must be refused), since this could not be exercised in isolation.
   - Stop rule: if the measured lifetime differs from the setting, or any value cannot be confirmed, the deployment does not start.
2. Deployment sequence: backup and fingerprint → sign-in rules → database script → functions → app → live checks → require-current-password last.
3. Recovery sequence, with the rollback check as mandatory step 0
   - Run the check. If it refuses, stop: no function, app or script is restored; correct forward (re-issue a temporary password, owner sets a new one).
   - Only if it passes: require-current-password off → app → functions → database rollback script.
   - A sign-off line for step 0 (who ran it, time, counts returned) before any function is restored.
   - The same step 0 is written into the Phase 2 recovery section, because those functions carry the same lock.
4. What stays independent: the safeguards deploy without Phase 2, and do not wait for 1 January.
5. Residual limit, stated plainly: the platform itself does not prevent restoring earlier functions; the procedure and the sign-off do. Data, report files and sessions stay closed even if the step is skipped.

The document gets a checksum and joins the "SP Hub 2.0 frozen release candidate 2" collection.

## Unchanged checkpoints

- 1 January synchronization remains the checkpoint for Phase 2.
- The complete regression is run again on exactly `e813513` before the Phase 2 cut-over.
- Healthcare requirements document stands as the architectural reference; methodologies and publication rules remain pending stakeholders.

## Waiting on you

- Authorization and date for the credential safeguards, and a temporary test account for the window.
- The four settings values from your settings screen (or permission to read them during the window).
- Second Platform administrator, SP Office lists, visual acceptance of the gateway, Healthcare Reporting Studio readiness.

## Technical details

- Check of the frozen state: `release/verify-freeze.sh` returned "identical to the frozen candidate e813513…".
- Step 0 is `credential_rollback_begin()` (database owner only); `04_rollback.sql` already refuses without it. The guard also records the longest lifetime seen on real tokens after deployment, so the pre-deployment reading is a cross-check, not the only source.
- The new procedure is a Files document only; `security/`, `supabase/tests/`, `src/` and `release/` are not edited, so no re-freeze is needed.

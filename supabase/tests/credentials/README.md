# Credential safeguard tests (isolated)

`run.sh` rebuilds a local environment from nothing and runs `cred_test.ts`:

- local PostgreSQL (port 55532) with the production structure export, the Step A script and synthetic accounts;
- a real sign-in service (`nixpkgs#gotrue-supabase`), once with default password rules ("before") and once with the proposed rules ("after");
- data APIs and local backends through `../authorization/gateway.ts` with `GW_AUTH` set, so the real sign-in service answers `/auth/v1`;
- "after" is a copy of "before" plus `security/phase1/candidate-credentials/database/04_credential_safeguards.sql`, with the candidate functions laid over a temporary copy of the project.

Nothing here connects to production; outbound requests from the backends are stubbed or blocked and the suite asserts none was attempted. Evidence is written to `/tmp/cred/evidence/`; copy it to Files before the sandbox restarts.

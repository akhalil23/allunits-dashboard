# Monthly snapshot pipeline — failure simulations

These tests exercise the real orchestrator (`supabase/functions/monthly-refresh/orchestrator.ts`),
the real reader (`supabase/functions/get-snapshot/publication.ts`) and the real database
migration against an isolated local PostgreSQL + PostgREST. They never touch the live database.

Needs: `postgres` 17, `postgrest` (`nix shell nixpkgs#postgrest`), `deno`.

1. Start a local PostgreSQL on `127.0.0.1:55432` (trust auth, superuser `postgres`).
2. Create database `scn`, then apply in order: `baseline.sql`, insert the `monthly_refresh_state`
   singleton row, the snapshot hardening migration from `drizzle/migrations/`, `test_helpers.sql`.
3. For tests 20–21, restore a copy of the five `monthly_*` tables into `prodcopy` (baseline only)
   and `migtest` (baseline + migration).
4. Start PostgREST for `scn`, `prodcopy`, `migtest` on ports 55433, 55434, 55435 with the JWT secret in `harness.ts`.
   Remove every production `PG*` variable from its environment first.
5. `DENO_NO_PACKAGE_JSON=1 deno test -A pipeline_test.ts` (again with production `PG*` variables removed).

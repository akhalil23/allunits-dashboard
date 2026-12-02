# Monthly snapshot pipeline — failure simulations

These tests exercise the real orchestrator (`supabase/functions/monthly-refresh/orchestrator.ts`),
the real reader (`supabase/functions/get-snapshot/publication.ts`) and the real database
migration against an isolated local PostgreSQL + PostgREST. They never touch the live database.

Needs `postgres` 17, `nix` (for PostgREST) and `deno`.

    ./run.sh <dir with CSV exports of the five monthly_* tables> [migration.sql]

`setup.sh` builds three local databases: `scn` (synthetic scenarios), `prodcopy` (production copy
as found on 2 Dec 2026, before the migration) and `migtest` (the same copy after it).

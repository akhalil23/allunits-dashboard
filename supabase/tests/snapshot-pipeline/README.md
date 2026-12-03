# Monthly snapshot pipeline — failure simulations

These tests exercise the real orchestrator (`supabase/functions/monthly-refresh/orchestrator.ts`),
the real reader (`supabase/functions/get-snapshot/publication.ts`) and the real database
migration against an isolated local PostgreSQL + PostgREST. They never touch the live database.

Needs `postgres` 17, `nix` (for PostgREST) and `deno`.

    ./run.sh                      # permanent synthetic fixture (fixtures/export)
    ./run.sh <dir with CSV exports of the five monthly_* tables> [migration.sql]   # one-off run on another export

`setup.sh` builds three local databases: `scn` (synthetic scenarios), `prodcopy` (production copy
as found on 2 Dec 2026, before the migration) and `migtest` (the same copy after it).

`fixtures/export` is synthetic content in the exact structure of the tables found on 2 Dec 2026 (built once by
`fixtures/make_fixture.py`). The original checksummed backup stays in Files; `fixtures/verify_backup.sh` proves it
is intact, that the fixture has its structure, and that none of its payloads is in the fixture.

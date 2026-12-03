#!/bin/bash
# Builds the isolated test environment from nothing (local PostgreSQL + PostgREST, never production).
# usage: setup.sh [dir with CSV exports of the monthly_* tables] [migration.sql]
# Databases: scn (synthetic), prodcopy (production copy as it was BEFORE the migration), migtest (same copy AFTER it).
set -e
. "$(cd "$(dirname "$0")" && pwd)/../lib/ports.sh"; reserve_test_ports
T=$(cd "$(dirname "$0")" && pwd); W=/tmp/isotest; D=/tmp/isopg
# Default: the permanent synthetic fixture in the repository (same structure as the tables found on 2 Dec 2026,
# invented content). The original backup stays in Files and is only used by fixtures/verify_backup.sh, or when its
# unpacked folder is passed here explicitly for a one-off comparison run.
EXPORT=${1:-$T/fixtures/export}; MIG=${2:-/dev-server/drizzle/migrations/0001_harden_monthly_snapshots.sql}
[ -f "$EXPORT/monthly_snapshot_publications.csv" ] || { echo "no export in $EXPORT"; exit 1; }
mkdir -p $W $D; chown -R 1000:1000 $D
AS="setpriv --reuid=1000 --regid=1000 --clear-groups env HOME=/home/lovable"
printf '#!/bin/bash\nexec setpriv --reuid=1000 --regid=1000 --clear-groups env HOME=/home/lovable "$@"\n' > $D/run.sh; chmod +x $D/run.sh
PGOPTS="-p 55432 -k $D -c listen_addresses=127.0.0.1 -c fsync=off"
if [ ! -d $D/data ]; then $AS initdb -D $D/data -U postgres -A trust >/dev/null; fi
$AS pg_ctl -D $D/data status >/dev/null 2>&1 || $AS pg_ctl -D $D/data -o "$PGOPTS" -l $D/log -w start >/dev/null
P() { env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
# Stop only this suite's own data APIs, by port (other suites run their own).
for p in 55433 55434 55435; do fuser -k -n tcp $p >/dev/null 2>&1 || true; done; for p in 55433 55434 55435; do for i in $(seq 1 100); do fuser -n tcp $p >/dev/null 2>&1 || break; sleep 0.1; done; done
for d in scn prodcopy migtest prodcopy_tpl; do P -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" 2>/dev/null; done
P -d postgres -c "CREATE DATABASE scn" -c "CREATE DATABASE prodcopy_tpl"
P -d scn -f $T/baseline.sql -c "INSERT INTO public.monthly_refresh_state (id) VALUES ('singleton')"
P -d scn -1 -f "$MIG"; P -d scn -f $T/test_helpers.sql
# Production copy, rebuilt to the state found on 2 Dec 2026 before any change (original columns only).
P -d prodcopy_tpl -f $T/baseline.sql
P -d prodcopy_tpl -c "CREATE SCHEMA imp"
for t in monthly_snapshot_publications monthly_unit_snapshots monthly_budget_snapshots monthly_refresh_attempts monthly_refresh_state; do
  cols=$(head -1 $EXPORT/$t.csv | sed 's/,/ text, /g; s/$/ text/')
  P -d prodcopy_tpl -c "CREATE TABLE imp.$t ($cols)" -c "\copy imp.$t FROM '$EXPORT/$t.csv' WITH (FORMAT csv, HEADER true)"
done
P -d prodcopy_tpl <<'SQL'
INSERT INTO public.monthly_snapshot_publications (id, month, published_at, total_units, succeeded_units, budget_included, notes, created_at)
  SELECT id::uuid, month, published_at::timestamptz, total_units::int, succeeded_units::int, budget_included::boolean, notes, created_at::timestamptz
  FROM imp.monthly_snapshot_publications WHERE created_at::timestamptz < '2026-12-02';
INSERT INTO public.monthly_unit_snapshots SELECT id::uuid, publication_id::uuid, month, unit_id, view_type, payload::jsonb, observed_at::timestamptz FROM imp.monthly_unit_snapshots;
INSERT INTO public.monthly_budget_snapshots SELECT id::uuid, publication_id::uuid, month, payload::jsonb, observed_at::timestamptz FROM imp.monthly_budget_snapshots;
INSERT INTO public.monthly_refresh_attempts (id, month, attempt_number, started_at, completed_at, status, duration_ms, error_message, units_succeeded, units_failed, budget_status, details, triggered_by)
  SELECT id::uuid, month, attempt_number::int, started_at::timestamptz, completed_at::timestamptz, status, duration_ms::int, error_message, units_succeeded::int, units_failed::int, budget_status, details::jsonb, triggered_by
  FROM imp.monthly_refresh_attempts WHERE started_at::timestamptz < '2026-12-02';
UPDATE public.monthly_refresh_attempts SET status = 'in_progress', completed_at = NULL, duration_ms = NULL, error_message = NULL, units_succeeded = 0, budget_status = NULL, details = '{}'
  WHERE id = '5d8dbb2a-e4cc-4388-9cd6-43b1cfcce5e7';
INSERT INTO public.monthly_refresh_state (id, current_status, active_month, active_publication_id, last_success_at, last_attempt_at, attempts_this_month)
  VALUES ('singleton', 'in_progress', '2026-11', '52d8dac5-c833-4f50-ae24-9185be6be33b', '2026-11-01 02:00:35.968+00', '2026-12-01 02:00:04.22+00', 1);
DROP SCHEMA imp CASCADE;
SQL
P -d prodcopy_tpl -Atc "SELECT unit_id||'|'||month||'|'||md5(payload::text) FROM monthly_unit_snapshots" > $W/prodcopy_unit_md5.txt
P -d prodcopy_tpl -Atc "SELECT month||'|'||md5(payload::text) FROM monthly_budget_snapshots" > $W/prodcopy_budget_md5.txt
P -d postgres -c "CREATE DATABASE prodcopy TEMPLATE prodcopy_tpl" -c "CREATE DATABASE migtest TEMPLATE prodcopy_tpl"
P -d migtest -1 -f "$MIG"; P -d migtest -f $T/test_helpers.sql
echo "isolated-test-secret-isolated-test-secret-0123456789" > $W/jwt_secret
for pair in scn:55433 prodcopy:55434 migtest:55435; do
  db=${pair%%:*}; port=${pair##*:}
  nohup env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE -u SUPABASE_DB_URL \
    PGRST_DB_URI="postgres://postgres@127.0.0.1:55432/$db?sslmode=disable" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
    PGRST_JWT_SECRET="$(cat $W/jwt_secret)" PGRST_SERVER_PORT=$port PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_POOL=10 \
    nix shell nixpkgs#postgrest -c postgrest > $W/api_$db.log 2>&1 &
done
for port in 55433 55434 55435; do for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/)" = 200 ] && break; sleep 0.5; done; done
require_up "data API scn" http://127.0.0.1:55433/ "data API prodcopy" http://127.0.0.1:55434/ "data API migtest" http://127.0.0.1:55435/
echo "isolated environment ready"

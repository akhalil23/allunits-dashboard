#!/bin/bash
# Builds the isolated Phase 2 access databases on the local PostgreSQL of the credential environment.
#   access_before = production structure + Step A + credential safeguards (what Phase 2 is laid over)
#   access_after  = access_before + scripts 10 and 11 + backfill
#   access_rb     = access_after, used to test the rollback script
# Never connects to production. Run ../credentials/setup.sh first when its environment is not up.
set -e
. "$(cd "$(dirname "$0")" && pwd)/../lib/ports.sh"; reserve_test_ports
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); C=$ROOT/security/phase2/candidate/database
CRED=$ROOT/security/phase1/candidate-credentials/database/04_credential_safeguards.sql
CLEAN="env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE"
P() { $CLEAN psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P -d postgres -Atc "select 1 from pg_database where datname='cred_before'" | grep -q 1 || bash $ROOT/supabase/tests/credentials/setup.sh
# Stops whatever listens on these local ports and waits until they are free (a recorded process id is not
# reliable: the detached service is a child of the recorded one).
free_ports() { for p in "$@"; do fuser -k -n tcp $p >/dev/null 2>&1 || true; done; for p in "$@"; do for i in $(seq 1 100); do fuser -n tcp $p >/dev/null 2>&1 || break; sleep 0.1; done; done; }
free_ports 55545 55555
for d in access_before access_after access_rb; do P -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)"; done
P -d postgres -c "CREATE DATABASE access_before"
$CLEAN pg_dump -h 127.0.0.1 -p 55532 -U postgres cred_before | P -d access_before >/dev/null
P -d access_before -1 -f $CRED
# Synthetic unit registry (the unit codes of the app's unit list) and a second synthetic Healthcare goal.
P -d access_before <<SQL
SET session_replication_role = replica;
INSERT INTO public.snapshot_unit_registry (unit_id) SELECT unnest(string_to_array('$(grep -oE "id: '[A-Za-z_]+'" $ROOT/src/lib/unit-config.ts | grep -oE "'[A-Za-z_]+'" | tr -d "'" | sort -u | paste -sd,)', ',')) ON CONFLICT DO NOTHING;
INSERT INTO public.snapshot_unit_registry (unit_id) VALUES ('GSR'), ('SON') ON CONFLICT DO NOTHING;
SQL
P -d postgres -c "CREATE DATABASE access_after TEMPLATE access_before"
P -d access_after -1 -f $C/10_entitlements.sql -f $C/11_catalogue_and_backfill.sql
P -d access_after -Atc "select public.access_backfill_from_legacy()"
P -d postgres -c "CREATE DATABASE access_rb TEMPLATE access_after"
# Local backend for the staged access functions: the project functions with the credential and Phase 2
# candidates laid over a temporary copy (real files untouched), on the access_after database.
W=/tmp/access; A=$ROOT/supabase/tests/authorization; mkdir -p $W
: > $W/pids
SECRET=$(cat /tmp/cred/jwt_secret)
O=$W/overlay; rm -rf $O; mkdir -p $O/supabase
cp -r $ROOT/supabase/functions $O/supabase/functions
cp -r $ROOT/security/phase1/candidate-credentials/supabase/functions/. $O/supabase/functions/
cp -r $ROOT/security/phase2/candidate/supabase/functions/. $O/supabase/functions/
{
$CLEAN PGRST_ACCESS=1 PGRST_DB_URI="postgres://authenticator@127.0.0.1:55532/access_after?sslmode=disable" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
  PGRST_JWT_SECRET="$SECRET" PGRST_SERVER_PORT=55545 PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_POOL=10 \
  setsid nohup nix shell nixpkgs#postgrest -c postgrest > $W/api.log 2>&1 < /dev/null &
echo $! >> $W/pids
(cd $A && $CLEAN DENO_NO_PACKAGE_JSON=1 GW_NAME=access GW_FUNCTIONS=$O/supabase/functions GW_API=http://127.0.0.1:55545 GW_PORT=55555 \
  GW_JWT_SECRET="$SECRET" GW_GOOGLE_KEY=/tmp/cred/google_key.pem GW_MODE=monthly \
  setsid nohup deno run -A --import-map=$A/import_map.json $A/gateway.ts access-gateway > $W/gw.log 2>&1 < /dev/null &
echo $! >> $W/pids)
} >/dev/null 2>&1 </dev/null
for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:55545/)" = 200 ] && break; sleep 0.5; done
for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:55555/health)" = 200 ] && break; sleep 0.5; done
require_up "data API access" http://127.0.0.1:55545/ "backend access" http://127.0.0.1:55555/health
echo "isolated access databases ready"

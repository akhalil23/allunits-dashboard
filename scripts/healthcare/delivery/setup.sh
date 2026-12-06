#!/usr/bin/env bash
# Isolated stack for the Healthcare V3 dataset delivery. Never connects to production.
#   hc_delivery      = production structure + Step A (what is deployed today) + the delivery candidate + the dataset
#   hc_delivery_cred = the same over the credential safeguards (script 04)
#   hc_delivery_p2   = the same over the Phase 2 access scripts 10 and 11
# plus a data API and the test gateway (sign-in stand-in, no outbound requests) for hc_delivery.
# Needs the credential environment's local PostgreSQL (supabase/tests/credentials/setup.sh builds it).
set -euo pipefail
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); A=$ROOT/supabase/tests/authorization
. "$ROOT/supabase/tests/lib/ports.sh"; reserve_test_ports
CLEAN="env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE"
P() { $CLEAN psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
for d in cred_before cred_after access_after; do
  P -d postgres -Atc "select 1 from pg_database where datname='$d'" | grep -q 1 || { echo "missing local database $d: run supabase/tests/credentials/setup.sh and supabase/tests/access/setup.sh first"; exit 1; }
done
free_ports() { for p in "$@"; do fuser -k -n tcp $p >/dev/null 2>&1 || true; done; for p in "$@"; do for i in $(seq 1 100); do fuser -n tcp $p >/dev/null 2>&1 || break; sleep 0.1; done; done; }
API_PORT=55596; GW_PORT=55597; W=/tmp/hc-delivery; mkdir -p $W
free_ports $API_PORT $GW_PORT
SQL=$ROOT/healthcare/candidate/database/01_hc_v3_dataset_delivery.sql
DATA=${1:-/mnt/documents/sp-hub-2.0/healthcare-v3/delivery-dataset}
"$T/make-upload-sql.sh" "isolated-test" "$DATA" > $W/upload.sql
for pair in hc_delivery:cred_before hc_delivery_cred:cred_after hc_delivery_p2:access_after; do
  d=${pair%%:*}; t=${pair##*:}
  P -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" -c "CREATE DATABASE $d TEMPLATE $t"
  P -d $d -1 -f "$SQL"
  P -d $d -f $W/upload.sql
done
rm -f $W/upload.sql
SECRET=$(cat /tmp/cred/jwt_secret)
{
$CLEAN PGRST_DB_URI="postgres://authenticator@127.0.0.1:55532/hc_delivery?sslmode=disable" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
  PGRST_JWT_SECRET="$SECRET" PGRST_SERVER_PORT=$API_PORT PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_POOL=10 \
  setsid nohup nix shell nixpkgs#postgrest -c postgrest > $W/api.log 2>&1 < /dev/null &
(cd $A && $CLEAN DENO_NO_PACKAGE_JSON=1 GW_NAME=hc-delivery GW_FUNCTIONS=$ROOT/supabase/functions GW_API=http://127.0.0.1:$API_PORT GW_PORT=$GW_PORT \
  GW_JWT_SECRET="$SECRET" GW_GOOGLE_KEY=/tmp/cred/google_key.pem GW_MODE=monthly \
  setsid nohup deno run -A --import-map=$A/import_map.json $A/gateway.ts hc-delivery-gateway > $W/gw.log 2>&1 < /dev/null &)
} >/dev/null 2>&1 </dev/null
set +e
require_up "data API" http://127.0.0.1:$API_PORT/ gateway http://127.0.0.1:$GW_PORT/health
[ $? -eq 0 ] || exit 1
echo "isolated delivery stack ready: gateway http://127.0.0.1:$GW_PORT (databases hc_delivery, hc_delivery_cred, hc_delivery_p2)"

#!/bin/bash
# Builds the isolated authorization environment from nothing: local PostgreSQL, data APIs and local backends:
# "before" = current code and database, "core" = access hardening only, "after" = access hardening + backend sign-in step.
# Never connects to production. usage: setup.sh [backup dir with data/*.csv] [hc json]
set -e
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); CAND=$ROOT/security/phase1/candidate; SIGN=$ROOT/security/phase1/candidate-sign-in
BK=${1:-/tmp/authz/backup}; HC=${2:-/tmp/authz/hc.json}; W=/tmp/authz; D=/tmp/isopg
mkdir -p $W $D; chown -R 1000:1000 $D
AS="setpriv --reuid=1000 --regid=1000 --clear-groups env HOME=/home/lovable"
[ -d $D/data ] || $AS initdb -D $D/data -U postgres -A trust >/dev/null
$AS pg_ctl -D $D/data status >/dev/null 2>&1 || $AS pg_ctl -D $D/data -o "-p 55432 -k $D -c listen_addresses=127.0.0.1 -c fsync=off" -l $D/log -w start >/dev/null
P() { env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
pkill -f "authz-gateway" 2>/dev/null || true; pkill -f "PGRST_AUTHZ" 2>/dev/null || true
for pid in $(cat $W/pids 2>/dev/null); do kill $pid 2>/dev/null || true; done; : > $W/pids; sleep 1
for d in authz_before authz_core authz_after authz_tpl; do P -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" 2>/dev/null; done
P -d postgres -c "CREATE DATABASE authz_tpl"
P -d authz_tpl -f $T/base.sql -f $T/prod_structure.sql -f $T/seed.sql
# Published history exactly as backed up after the December publication (checksummed copy).
(cd $BK && sha256sum -c --quiet SHA256SUMS.txt)
P -d authz_tpl -c "SET session_replication_role = replica" \
  -c "\copy public.snapshot_unit_registry FROM '$BK/data/snapshot_unit_registry.csv' WITH (FORMAT csv, HEADER true)" \
  -c "\copy public.monthly_snapshot_publications ($(head -1 $BK/data/monthly_snapshot_publications.csv)) FROM '$BK/data/monthly_snapshot_publications.csv' WITH (FORMAT csv, HEADER true)" \
  -c "\copy public.monthly_unit_snapshots ($(head -1 $BK/data/monthly_unit_snapshots.csv)) FROM '$BK/data/monthly_unit_snapshots.csv' WITH (FORMAT csv, HEADER true)" \
  -c "\copy public.monthly_budget_snapshots ($(head -1 $BK/data/monthly_budget_snapshots.csv)) FROM '$BK/data/monthly_budget_snapshots.csv' WITH (FORMAT csv, HEADER true)" \
  -c "\copy public.monthly_refresh_attempts ($(head -1 $BK/data/monthly_refresh_attempts.csv)) FROM '$BK/data/monthly_refresh_attempts.csv' WITH (FORMAT csv, HEADER true)" \
  -c "\copy public.monthly_refresh_state ($(head -1 $BK/data/monthly_refresh_state.csv)) FROM '$BK/data/monthly_refresh_state.csv' WITH (FORMAT csv, HEADER true)"
# Healthcare pilot records (read-only export), loaded in dependency order.
P -d authz_tpl -v hc="$(cat $HC)" <<'SQL'
SET session_replication_role = replica;
SELECT set_config('zz.hc', :'hc', false) \gset
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['hc_import_batches','hc_periods','hc_config','hc_goals','hc_actions','hc_action_steps','hc_kpis','hc_quarterly_updates','hc_budget_years','hc_validation_issues'] LOOP
    EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, coalesce(current_setting(''zz.hc'')::jsonb -> %L, ''[]''::jsonb))', t, t, t);
  END LOOP; END $$;
SQL
P -d postgres -c "CREATE DATABASE authz_before TEMPLATE authz_tpl" -c "CREATE DATABASE authz_core TEMPLATE authz_tpl" -c "CREATE DATABASE authz_after TEMPLATE authz_tpl"
P -d authz_core -1 -f $CAND/database/01_restrict_role_helpers.sql
P -d authz_after -1 -f $CAND/database/01_restrict_role_helpers.sql -f $SIGN/database/02_sign_in_throttle.sql -f $SIGN/database/03_close_public_username_lookup.sql
[ -f $W/jwt_secret ] || head -c 48 /dev/urandom | base64 | tr -d '\n=+/' > $W/jwt_secret
[ -f $W/google_key.pem ] || openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out $W/google_key.pem 2>/dev/null
api() { # db port
  env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE PGRST_AUTHZ=1 \
    PGRST_DB_URI="postgres://authenticator@127.0.0.1:55432/$1?sslmode=disable" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
    PGRST_JWT_SECRET="$(cat $W/jwt_secret)" PGRST_SERVER_PORT=$2 PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_POOL=10 \
    setsid nohup nix shell nixpkgs#postgrest -c postgrest > $W/api_$1.log 2>&1 < /dev/null &
  echo $! >> $W/pids
}
{ api authz_before 55441; api authz_after 55442; api authz_core 55444; } >/dev/null 2>&1 </dev/null
gw() { # name functions-dir api-port port mode
  (cd $T && env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT DENO_NO_PACKAGE_JSON=1 \
    GW_NAME=$1 GW_FUNCTIONS=$2 GW_API=http://127.0.0.1:$3 GW_PORT=$4 GW_JWT_SECRET="$(cat $W/jwt_secret)" GW_GOOGLE_KEY=$W/google_key.pem GW_MODE=$5 \
    setsid nohup deno run -A --import-map=$T/import_map.json $T/gateway.ts authz-gateway > $W/gw_$1.log 2>&1 < /dev/null &
  echo $! >> $W/pids)
}
{
gw before $ROOT/supabase/functions 55441 55451 monthly
gw after $W/overlay_full/supabase/functions 55442 55452 monthly
gw after_live $W/overlay_full/supabase/functions 55442 55453 live
gw core $W/overlay_core/supabase/functions 55444 55454 monthly
# mixed states met during a staged deployment
gw mix_new_functions_old_database $W/overlay_core/supabase/functions 55441 55455 monthly
gw mix_old_functions_new_database $ROOT/supabase/functions 55444 55456 monthly
} >/dev/null 2>&1 </dev/null
for port in 55441 55442 55444; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/)" = 200 ] && break; sleep 0.5; done; done
for port in 55451 55452 55453 55454 55455 55456; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/health)" = 200 ] && break; sleep 0.5; done; done
echo "isolated authorization environment ready"

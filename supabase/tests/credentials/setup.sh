#!/bin/bash
# Builds the isolated credential-safeguard environment from nothing: local PostgreSQL, a REAL
# sign-in service (same open-source service the platform runs), data APIs and local backends.
#   before = the project as deployed (Step A)         after = credential safeguards laid over it
# Never connects to production; the backends block every outbound request except stubs.
set -e
. "$(cd "$(dirname "$0")" && pwd)/../lib/ports.sh"; reserve_test_ports
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); A=$ROOT/supabase/tests/authorization
STEPA=$ROOT/security/phase1/candidate/database/01_restrict_role_helpers.sql; CRED=$ROOT/security/phase1/candidate-credentials
W=/tmp/cred; D=/tmp/credpg; mkdir -p $W $D; chown -R 1000:1000 $D
AS="setpriv --reuid=1000 --regid=1000 --clear-groups env HOME=/home/lovable"
CLEAN="env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE"
[ -d $D/data ] || $AS initdb -D $D/data -U postgres -A trust >/dev/null
$AS pg_ctl -D $D/data status >/dev/null 2>&1 || $AS pg_ctl -D $D/data -o "-p 55532 -k $D -c listen_addresses=127.0.0.1 -c fsync=off" -l $D/log -w start >/dev/null
P() { $CLEAN psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
# Stops whatever listens on these local ports and waits until they are free (a recorded process id is not
# reliable: the detached service is a child of the recorded one).
free_ports() { for p in "$@"; do fuser -k -n tcp $p >/dev/null 2>&1 || true; done; for p in "$@"; do for i in $(seq 1 100); do fuser -n tcp $p >/dev/null 2>&1 || break; sleep 0.1; done; done; }
free_ports 55541 55542 55551 55552 55553 55554 55561 55562 55545 55555; : > $W/pids
[ -f $W/jwt_secret ] || head -c 48 /dev/urandom | base64 | tr -d '\n=+/' > $W/jwt_secret
[ -f $W/google_key.pem ] || openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out $W/google_key.pem 2>/dev/null
[ -x "$(cat $W/authbin 2>/dev/null)" ] || nix shell nixpkgs#gotrue-supabase -c sh -c 'command -v auth' > $W/authbin
AUTHBIN=$(cat $W/authbin); SECRET=$(cat $W/jwt_secret)
authenv() { # db port
  echo "$CLEAN GOTRUE_DB_DRIVER=postgres DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:55532/$1?sslmode=disable GOTRUE_DB_NAMESPACE=auth
    GOTRUE_JWT_SECRET=$SECRET GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role
    GOTRUE_SITE_URL=http://127.0.0.1 API_EXTERNAL_URL=http://127.0.0.1:$2 GOTRUE_API_HOST=127.0.0.1 PORT=$2 GOTRUE_DISABLE_SIGNUP=true
    GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_RATE_LIMIT_HEADER=X-Forwarded-For GOTRUE_LOG_LEVEL=warn"
}
P -d postgres -c "DROP DATABASE IF EXISTS cred_after WITH (FORCE)" -c "DROP DATABASE IF EXISTS cred_before WITH (FORCE)" 2>/dev/null
P -d postgres -c "CREATE DATABASE cred_before"
P -d cred_before -f $T/base_auth.sql
(cd $W && $(authenv cred_before 55560) timeout 120 $AUTHBIN migrate > $W/migrate.log 2>&1)
P -d cred_before -f $A/prod_structure.sql -f $A/seed.sql -1 -f $STEPA
P -d cred_before -f $T/cred_seed.sql
# "after" starts as an exact copy of "before" (same rows, same identifiers), then receives the candidate script.
P -d postgres -c "CREATE DATABASE cred_after TEMPLATE cred_before"
P -d cred_after -1 -f $CRED/database/04_credential_safeguards.sql
P -d cred_after -f $T/after_helpers.sql
# Overlay: a temporary copy of the project with the credential candidate laid over it. Real files are not touched.
O=$W/overlay; rm -rf $O; mkdir -p $O
(cd $ROOT && tar cf - --exclude=node_modules --exclude=.git --exclude=dist --exclude=.oj-cache --exclude=security . ) | (cd $O && tar xf -)
(cd $CRED && tar cf - --exclude=database . ) | (cd $O && tar xf -); ln -s $ROOT/node_modules $O/node_modules
gotrue() { # db port extra-env...
  local d=$1 p=$2; shift 2
  (cd $W && $(authenv $d $p) "$@" setsid nohup $AUTHBIN serve > $W/auth_$p.log 2>&1 < /dev/null & echo $! >> $W/pids)
}
api() { # db port
  $CLEAN PGRST_CRED=1 PGRST_DB_URI="postgres://authenticator@127.0.0.1:55532/$1?sslmode=disable" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
    PGRST_JWT_SECRET="$SECRET" PGRST_SERVER_PORT=$2 PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_POOL=10 \
    setsid nohup nix shell nixpkgs#postgrest -c postgrest > $W/api_$1.log 2>&1 < /dev/null &
  echo $! >> $W/pids
}
gw() { # name functions-dir api-port auth-port port
  (cd $A && $CLEAN DENO_NO_PACKAGE_JSON=1 GW_NAME=$1 GW_FUNCTIONS=$2 GW_API=http://127.0.0.1:$3 GW_AUTH=http://127.0.0.1:$4 GW_PORT=$5 \
    GW_JWT_SECRET="$SECRET" GW_GOOGLE_KEY=$W/google_key.pem GW_MODE=monthly \
    setsid nohup deno run -A --import-map=$A/import_map.json $A/gateway.ts cred-gateway > $W/gw_$1.log 2>&1 < /dev/null &
  echo $! >> $W/pids)
}
{
gotrue cred_before 55561 env
# Native rules proposed for production: 12 characters, lower + upper + digit + symbol, and the current password required to change a password.
gotrue cred_after 55562 env GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD=true GOTRUE_PASSWORD_MIN_LENGTH=12 "GOTRUE_PASSWORD_REQUIRED_CHARACTERS=abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789:!@#\$%^&*()_+-=[]{};'|<>?,./\`~"
api cred_before 55541; api cred_after 55542
gw before $ROOT/supabase/functions 55541 55561 55551
gw after $O/supabase/functions 55542 55562 55552
gw mix_old_functions_new_database $ROOT/supabase/functions 55542 55562 55553
gw mix_new_functions_old_database $O/supabase/functions 55541 55561 55554
} >/dev/null 2>&1 </dev/null
for port in 55541 55542; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/)" = 200 ] && break; sleep 0.5; done; done
for port in 55561 55562; do for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/health)" = 200 ] && break; sleep 0.5; done; done
for port in 55551 55552 55553 55554; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/health)" = 200 ] && break; sleep 0.5; done; done
require_up "data API before" http://127.0.0.1:55541/ "data API after" http://127.0.0.1:55542/ "sign-in 1" http://127.0.0.1:55561/health "sign-in 2" http://127.0.0.1:55562/health "backend 1" http://127.0.0.1:55551/health "backend 2" http://127.0.0.1:55552/health "backend 3" http://127.0.0.1:55553/health "backend 4" http://127.0.0.1:55554/health
echo "isolated credential environment ready"

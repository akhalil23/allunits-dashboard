#!/bin/bash
# Builds the complete isolated environment for the integrated candidate from the repository alone:
# local PostgreSQL, a REAL sign-in service per database, data APIs and local backends.
# Nothing is read from /tmp or from a production backup; the pre-Step-A code comes from git history.
#   legacy    = code and rules before Phase 1 (commit 622729d)            documents the 108 gaps
#   current   = the project as deployed today (Step A)                     the protected baseline
#   shadow    = current + credential safeguards + scripts 10, 11, backfill grants exist, roles still decide
#   candidate = shadow + script 12 + cut-over functions                    capabilities decide
# Never connects to production; the backends block every outbound request except stubs.
set -e
. "$(cd "$(dirname "$0")" && pwd)/../lib/ports.sh"; reserve_test_ports
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); A=$ROOT/supabase/tests/authorization; CT=$ROOT/supabase/tests/credentials
STEPA=$ROOT/security/phase1/candidate/database/01_restrict_role_helpers.sql
CRED=$ROOT/security/phase1/candidate-credentials; P2=$ROOT/security/phase2/candidate; CUT=$ROOT/security/phase2/cutover
W=/tmp/integrated; D=/tmp/credpg; mkdir -p $W $D $W/evidence; chown -R 1000:1000 $D; date -u +%Y-%m-%dT%H:%M:%S.000Z > $W/setup_started
AS="setpriv --reuid=1000 --regid=1000 --clear-groups env HOME=/home/lovable"
CLEAN="env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE"
# A cut-over copy must still match the file it was derived from.
(cd $ROOT && sha256sum -c --quiet $CUT/BASE_SHA256.txt) || { echo "a backend function changed since the cut-over copies were derived: run security/phase2/cutover/derive.py"; exit 1; }
[ -d $D/data ] || $AS initdb -D $D/data -U postgres -A trust >/dev/null
$AS pg_ctl -D $D/data status >/dev/null 2>&1 || $AS pg_ctl -D $D/data -o "-p 55532 -k $D -c listen_addresses=127.0.0.1 -c fsync=off -c max_connections=300" -l $D/log -w start >/dev/null
P() { $CLEAN psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
# Stops whatever listens on these local ports and waits until they are free (a recorded process id is not
# reliable: the detached service is a child of the recorded one).
free_ports() { for p in "$@"; do fuser -k -n tcp $p >/dev/null 2>&1 || true; done; for p in "$@"; do for i in $(seq 1 100); do fuser -n tcp $p >/dev/null 2>&1 || break; sleep 0.1; done; done; }
# Also stops the credential and access stacks: they share the same local database server and its connection limit.
free_ports 55646 55647 55656 55657 55666 55667 55676 55677 55686 55687 55641 55642 55643 55644 55651 55652 55653 55654 55655 55661 55662 55663 55664 55541 55542 55545 55551 55552 55553 55554 55555 55561 55562 55580; : > $W/pids
[ -f $W/jwt_secret ] || head -c 48 /dev/urandom | base64 | tr -d '\n=+/' > $W/jwt_secret
[ -f $W/google_key.pem ] || openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out $W/google_key.pem 2>/dev/null
[ -x "$(cat $W/authbin 2>/dev/null)" ] || nix shell nixpkgs#gotrue-supabase -c sh -c 'command -v auth' > $W/authbin
AUTHBIN=$(cat $W/authbin); SECRET=$(cat $W/jwt_secret)
authenv() { # db port
  echo "$CLEAN GOTRUE_DB_DRIVER=postgres DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:55532/$1?sslmode=disable GOTRUE_DB_NAMESPACE=auth
    GOTRUE_JWT_SECRET=$SECRET GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role
    GOTRUE_SITE_URL=http://127.0.0.1 API_EXTERNAL_URL=http://127.0.0.1:$2 GOTRUE_API_HOST=127.0.0.1 PORT=$2 GOTRUE_DISABLE_SIGNUP=true
    GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_RATE_LIMIT_HEADER=X-Forwarded-For GOTRUE_RATE_LIMIT_TOKEN_REFRESH=100000 GOTRUE_LOG_LEVEL=warn"
}
for d in int_rb_multi int_rb_single int_st_candidate int_st_current int_rollback int_candidate int_shadow int_cred int_current int_legacy int_base; do P -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" 2>/dev/null; done
# Base: production structure (as exported before Step A), synthetic accounts, the sign-in service's own tables.
P -d postgres -c "CREATE DATABASE int_base"
P -d int_base -f $CT/base_auth.sql
(cd $W && $(authenv int_base 55660) timeout 120 $AUTHBIN migrate > $W/migrate.log 2>&1)
P -d int_base -f $A/prod_structure.sql -f $A/seed.sql -f $T/accounts.sql -f $CT/cred_seed.sql -f $T/fixtures.sql
P -d postgres -c "CREATE DATABASE int_legacy TEMPLATE int_base" -c "CREATE DATABASE int_current TEMPLATE int_base"
P -d int_current -1 -f $STEPA
P -d postgres -c "CREATE DATABASE int_cred TEMPLATE int_current"
P -d int_cred -1 -f $CRED/database/04_credential_safeguards.sql
P -d int_cred -f $CT/after_helpers.sql
P -d postgres -c "CREATE DATABASE int_shadow TEMPLATE int_cred"
P -d int_shadow -1 -f $P2/database/10_entitlements.sql -f $P2/database/11_catalogue_and_backfill.sql
P -d int_shadow -Atc "select public.access_backfill_from_legacy()" > $W/evidence/backfill.json
P -d int_shadow -Atc "select count(*) from public.access_shadow_report() r join public.access_grants g on g.user_id = r.user_id and g.revoked_at is null" > $W/evidence/shadow_differences_for_migrated_accounts.txt
P -d postgres -c "CREATE DATABASE int_candidate TEMPLATE int_shadow"
P -d int_candidate -1 -f $P2/database/12_enforce_capabilities.sql
P -d postgres -c "CREATE DATABASE int_rollback TEMPLATE int_candidate"
# Copies for the real file-storage service (storage.sh).
P -d postgres -c "CREATE DATABASE int_st_current TEMPLATE int_current" -c "CREATE DATABASE int_st_candidate TEMPLATE int_candidate"
# Copies for the rollback tests before and after several grants per account are switched on.
P -d postgres -c "CREATE DATABASE int_rb_single TEMPLATE int_candidate" -c "CREATE DATABASE int_rb_multi TEMPLATE int_candidate"
# Function sets. Real project files are never touched; overlays are temporary copies.
rm -rf $W/fn; mkdir -p $W/fn/legacy $W/fn/cred/supabase $W/fn/full/supabase
(cd $ROOT && git archive 622729d supabase/functions) | tar xf - -C $W/fn/legacy
cp -r $ROOT/supabase/functions $W/fn/cred/supabase/functions
cp -r $CRED/supabase/functions/. $W/fn/cred/supabase/functions/
cp -r $W/fn/cred/supabase/functions $W/fn/full/supabase/functions
cp -r $P2/supabase/functions/. $W/fn/full/supabase/functions/
cp -r $CUT/supabase/functions/. $W/fn/full/supabase/functions/
gotrue() { # db port extra-env...
  local d=$1 p=$2; shift 2
  (cd $W && $(authenv $d $p) "$@" setsid nohup $AUTHBIN serve > $W/auth_$p.log 2>&1 < /dev/null & echo $! >> $W/pids)
}
api() { # db port
  $CLEAN PGRST_INTEGRATED=1 PGRST_DB_URI="postgres://authenticator@127.0.0.1:55532/$1?sslmode=disable" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
    PGRST_JWT_SECRET="$SECRET" PGRST_SERVER_PORT=$2 PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_POOL=10 \
    setsid nohup nix shell nixpkgs#postgrest -c postgrest > $W/api_$1.log 2>&1 < /dev/null &
  echo $! >> $W/pids
}
gw() { # name functions-dir api-port auth-port port
  (cd $A && $CLEAN DENO_NO_PACKAGE_JSON=1 GW_NAME=$1 GW_FUNCTIONS=$2 GW_API=http://127.0.0.1:$3 GW_AUTH=http://127.0.0.1:$4 GW_PORT=$5 \
    GW_JWT_SECRET="$SECRET" GW_GOOGLE_KEY=$W/google_key.pem GW_MODE=monthly \
    setsid nohup deno run -A --import-map=$A/import_map.json $A/gateway.ts integrated-gateway > $W/gw_$1.log 2>&1 < /dev/null &
  echo $! >> $W/pids)
}
RULES='GOTRUE_PASSWORD_REQUIRED_CHARACTERS=abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789:!@#$%^&*()_+-=[]{};'"'"'|<>?,./`~'
{
gotrue int_legacy 55661 env; gotrue int_current 55662 env
gotrue int_shadow 55664 env GOTRUE_PASSWORD_MIN_LENGTH=12 "$RULES"
gotrue int_candidate 55663 env GOTRUE_PASSWORD_MIN_LENGTH=12 "$RULES"
api int_legacy 55641; api int_current 55642; api int_candidate 55643; api int_shadow 55644
gw legacy $W/fn/legacy/supabase/functions 55641 55661 55651
gw current $ROOT/supabase/functions 55642 55662 55652
gw candidate $W/fn/full/supabase/functions 55643 55663 55653
gw mix_new_functions_old_rules $W/fn/full/supabase/functions 55644 55664 55654
gw mix_old_functions_new_rules $W/fn/cred/supabase/functions 55643 55663 55655
} >/dev/null 2>&1 </dev/null
for port in 55641 55642 55643 55644; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/)" = 200 ] && break; sleep 0.5; done; done
for port in 55661 55662 55663 55664; do for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/health)" = 200 ] && break; sleep 0.5; done; done
for port in 55651 55652 55653 55654 55655; do for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/health)" = 200 ] && break; sleep 0.5; done; done
require_up "data API legacy" http://127.0.0.1:55641/ "data API current" http://127.0.0.1:55642/ "data API candidate" http://127.0.0.1:55643/ "data API shadow" http://127.0.0.1:55644/ "sign-in legacy" http://127.0.0.1:55661/health "sign-in current" http://127.0.0.1:55662/health "sign-in candidate" http://127.0.0.1:55663/health "sign-in shadow" http://127.0.0.1:55664/health "backend legacy" http://127.0.0.1:55651/health "backend current" http://127.0.0.1:55652/health "backend candidate" http://127.0.0.1:55653/health "backend mixed 1" http://127.0.0.1:55654/health "backend mixed 2" http://127.0.0.1:55655/health
. $T/storage.sh
echo "isolated integrated environment ready"

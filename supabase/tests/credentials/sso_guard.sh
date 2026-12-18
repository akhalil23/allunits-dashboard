#!/bin/bash
# Account-creation guard for the restricted LAU sign-in pilot, verified on the isolated credential stacks with a REAL
# sign-in service (one extra instance has public sign-up switched ON, the state the guard must withstand).
# Never touches the live backend. Usage: bash supabase/tests/credentials/sso_guard.sh [evidence folder]
set -eo pipefail
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); EV=${1:-/tmp/cred}; mkdir -p "$EV"
GUARD=$ROOT/security/phase1/candidate-sign-in/database/sp_hub_sso_guard.sql
bash $T/setup.sh > /tmp/cred_setup.log 2>&1 < /dev/null || { tail -20 /tmp/cred_setup.log; exit 1; }
tail -1 /tmp/cred_setup.log
CLEAN="env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE"
P() { $CLEAN psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
DT() { (cd $T && $CLEAN DENO_NO_PACKAGE_JSON=1 SSO_GUARD_PHASE=$1 SSO_GUARD_TABLES="$2" deno test -A --no-check sso_guard_test.ts 2>&1); }
echo "== 0 before the guard: administrator creation with the ticket-aware service"
DT before "" | tee "$EV/sso_guard_0_before.txt" | grep -E "^(ok|not ok|FAILED|error)|passed|failed" || true
echo "== 1 install: official Healthcare tables (before stack) and the guard (both stacks)"
for m in 0005_hc_official_publications 0006_hc_official_privileges 0007_hc_official_open_periods; do P -d cred_before -1 -f $ROOT/drizzle/migrations/$m.sql; done
P -d cred_before -c "INSERT INTO public.hc_official_publications(period_key,idempotency_key,version,checksum,environment,payload,raw_canonical_body,raw_sha256,published_at,is_current,is_superseded) VALUES('2026-Q3','2026-Q3#v1',1,repeat('a',64),'test','{}','{}',repeat('b',64),now(),true,false)" \
  -c "INSERT INTO public.hc_publication_receipts(idempotency_key,status) VALUES('2026-Q3#v1','accepted')"
for d in cred_before cred_after; do P -d $d -1 -f $GUARD; P -d $d -c "NOTIFY pgrst, 'reload schema'"; done
fuser -k -n tcp 55563 >/dev/null 2>&1 || true
(cd /tmp/cred && $CLEAN GOTRUE_DB_DRIVER=postgres "DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:55532/cred_before?sslmode=disable" GOTRUE_DB_NAMESPACE=auth \
  GOTRUE_JWT_SECRET=$(cat /tmp/cred/jwt_secret) GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role \
  GOTRUE_SITE_URL=http://127.0.0.1 API_EXTERNAL_URL=http://127.0.0.1:55563 GOTRUE_API_HOST=127.0.0.1 PORT=55563 GOTRUE_DISABLE_SIGNUP=false \
  GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_LOG_LEVEL=warn setsid nohup $(cat /tmp/cred/authbin) serve > /tmp/cred/auth_55563.log 2>&1 < /dev/null &)
for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:55563/health)" = 200 ] && break; sleep 0.5; done
echo "== 2 database rules (each case in a transaction that is rolled back)"
P -d cred_before -f $T/sso_guard_rules.sql 2>&1 | tee "$EV/sso_guard_2_rules.txt"
echo "== 3 real sign-in service, administrator service, permissionless account"
TABLES=$(P -d cred_before -At -c "select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname='public'")
DT guard "$TABLES" | tee "$EV/sso_guard_3_services.txt" | grep -E "^(ok|not ok|FAILED|error)|passed|failed|^  " || true
echo "== 4 accounts left behind"
P -d cred_before -At -c "select 'sso accounts: '||count(*) filter (where is_sso_user)||'; test leftovers: '||count(*) filter (where email like 'guard_%' or email like '%intruder%')||'; tickets: '||(select count(*) from public.sp_hub_provision_ticket) from auth.users" | tee "$EV/sso_guard_4_leftovers.txt"
grep -q "FAILED\|not ok" "$EV"/sso_guard_*.txt && { echo "SSO GUARD CHECKS FAILED"; exit 1; }
grep -q "0 failed" "$EV/sso_guard_3_services.txt" && grep -q "0 failed" "$EV/sso_guard_0_before.txt" && grep -q "rules: all passed" "$EV/sso_guard_2_rules.txt" && echo "SSO GUARD CHECKS PASSED" || { echo "SSO GUARD CHECKS FAILED"; exit 1; }

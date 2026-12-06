#!/usr/bin/env bash
# Healthcare V3 dataset delivery — compatibility checks on the isolated databases built by setup.sh:
#  C1 over the credential safeguards: a Healthcare account that must change its password receives nothing;
#  C2 over the Phase 2 access scripts (10, 11): the script applies cleanly and existing Healthcare roles still read;
#  C3 the script changes nothing that exists: only additions to the structure fingerprint of what is deployed;
#  C4 the rollback script returns the structure fingerprint exactly to what is deployed today.
set -uo pipefail
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd)
CLEAN="env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE"
Q() { $CLEAN psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
uid() { Q -d hc_delivery -c "select md5('authz-test-$1')::uuid"; }
rows_as() { # database account -> number of files visible through the data API role
  local u; u=$(uid "$2")
  Q -d "$1" <<SQL | tail -1
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"$u","role":"authenticated","session_id":"00000000-0000-0000-0000-000000000001"}', true) \g /dev/null
SELECT set_config('request.jwt.claim.sub', '$u', true) \g /dev/null
SET LOCAL ROLE authenticated;
SELECT count(*) FROM public.hc_v3_dataset_files;
ROLLBACK;
SQL
}
pass=0; fail=0
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "ok   $1"; else fail=$((fail+1)); echo "FAIL $1 (got '$2', expected '$3')"; fi; }

# C1 (the template carries credential states left by the credential suite; start each account from good standing)
E=$(uid t_hc_exec); AD=$(uid t_admin)
Q -d hc_delivery_cred -c "DELETE FROM public.account_credentials WHERE user_id IN ('$E', '$AD')"
ok "C1 safeguards: Healthcare executive in good standing reads 2 files" "$(rows_as hc_delivery_cred t_hc_exec)" 2
Q -d hc_delivery_cred -c "INSERT INTO public.account_credentials (user_id, must_change_password) VALUES ('$E', true), ('$AD', true)"
ok "C1 safeguards: the same account with a pending password change reads nothing" "$(rows_as hc_delivery_cred t_hc_exec)" 0
ok "C1 safeguards: an administrator with a pending password change reads nothing" "$(rows_as hc_delivery_cred t_admin)" 0
Q -d hc_delivery_cred -c "UPDATE public.account_credentials SET must_change_password = false, sessions_valid_after = now() WHERE user_id = '$E'"
ok "C1 safeguards: a session ended by an administrator reads nothing" "$(rows_as hc_delivery_cred t_hc_exec)" 0
Q -d hc_delivery_cred -c "DELETE FROM public.account_credentials WHERE user_id IN ('$E', '$AD')"
ok "C1 safeguards: University viewer reads nothing" "$(rows_as hc_delivery_cred t_viewer)" 0
# C2
ok "C2 Phase 2 scripts 10+11: Healthcare viewer reads 2 files" "$(rows_as hc_delivery_p2 t_hc_viewer)" 2
ok "C2 Phase 2 scripts 10+11: unit account reads nothing" "$(rows_as hc_delivery_p2 t_unit_gsr)" 0
# C3 / C4
FP=$ROOT/supabase/tests/authorization/fingerprint.sql; W=/tmp/hc-delivery
fp() { Q -d "$1" -f "$FP" > "$2"; }
Q -d postgres -c "DROP DATABASE IF EXISTS hc_delivery_rb WITH (FORCE)" -c "CREATE DATABASE hc_delivery_rb TEMPLATE cred_before"
fp hc_delivery_rb $W/fp_before.txt
Q -d hc_delivery_rb -1 -f "$ROOT/healthcare/candidate/database/01_hc_v3_dataset_delivery.sql"
fp hc_delivery_rb $W/fp_with.txt
Q -d hc_delivery_rb -1 -f "$ROOT/healthcare/candidate/database/01_rollback.sql"
fp hc_delivery_rb $W/fp_after_rollback.txt
ok "C3 fingerprint differs once the script is applied" "$(cmp -s $W/fp_before.txt $W/fp_with.txt && echo same || echo differs)" differs
# every existing object keeps its definition: nothing but hc_v3_dataset_files appears in a detailed comparison
DETAIL="select 'p|'||tablename||'|'||policyname||'|'||cmd||'|'||coalesce(qual,'')||'|'||coalesce(with_check,'') from pg_policies where schemaname='public' union all select 'f|'||p.proname||'|'||md5(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' union all select 'c|'||table_name||'|'||column_name||'|'||data_type from information_schema.columns where table_schema='public' union all select 'g|'||table_name||'|'||grantee||'|'||privilege_type from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated','service_role','PUBLIC') order by 1"
Q -d cred_before -c "$DETAIL" > $W/detail_before.txt; Q -d hc_delivery -c "$DETAIL" > $W/detail_with.txt
ok "C3 nothing existing is removed or changed" "$(comm -23 $W/detail_before.txt $W/detail_with.txt | wc -l | tr -d ' ')" 0
ok "C3 every added line belongs to the new table" "$(comm -13 $W/detail_before.txt $W/detail_with.txt | grep -vc 'hc_v3_dataset_files')" 0
ok "C4 rollback returns the structure fingerprint to what is deployed" "$(cmp -s $W/fp_before.txt $W/fp_after_rollback.txt && echo same || echo differs)" same
Q -d postgres -c "DROP DATABASE IF EXISTS hc_delivery_rb WITH (FORCE)"
echo; echo "$pass passed, $fail failed"; [ "$fail" -eq 0 ]

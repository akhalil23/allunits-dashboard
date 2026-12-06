#!/usr/bin/env bash
# Targeted additive compatibility only; no frozen source or live backend changed.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); W=/tmp/hc-integration-compat; mkdir -p "$W"
P() { env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
rows() { P -d "$1" <<SQL | tail -1
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"$2","role":"authenticated","session_id":"00000000-0000-0000-0000-000000000001"}',true);
SELECT set_config('request.jwt.claim.sub', '$2',true);
SET LOCAL ROLE authenticated;
SELECT count(*) FROM public.hc_integration_settings;
ROLLBACK;
SQL
}
for template in cred_after access_after; do
  d=hc_receiver_compat_$template
  P -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" -c "CREATE DATABASE $d"
  env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE pg_dump -h 127.0.0.1 -p 55532 -U postgres --no-owner "$template" | P -d "$d" >/dev/null
  P -d "$d" -f "$ROOT/healthcare/candidate/database/01_hc_v3_dataset_delivery.sql"
  P -d "$d" -f "$ROOT/supabase/tests/authorization/fingerprint.sql" > "$W/$template.before"
  P -d "$d" -f "$ROOT/healthcare/candidate/database/02_hc_official_publications.sql"
  exec_id=$(P -d "$d" -c "select md5('authz-test-t_hc_exec')::uuid")
  unit_id=$(P -d "$d" -c "select md5('authz-test-t_unit_gsr')::uuid")
  P -d "$d" -c "DELETE FROM public.account_credentials WHERE user_id='$exec_id'"
  [ "$(rows "$d" "$exec_id")" = 1 ] || { echo "FAIL $template Healthcare access"; exit 1; }
  [ "$(rows "$d" "$unit_id")" = 0 ] || { echo "FAIL $template unit isolation"; exit 1; }
  P -d "$d" -c "INSERT INTO public.account_credentials(user_id,must_change_password) VALUES('$exec_id',true)"
  [ "$(rows "$d" "$exec_id")" = 0 ] || { echo "FAIL $template credential lock"; exit 1; }
  P -d "$d" -c "DELETE FROM public.account_credentials WHERE user_id='$exec_id'"
  P -d "$d" -f "$ROOT/healthcare/candidate/database/02_rollback.sql"
  P -d "$d" -f "$ROOT/supabase/tests/authorization/fingerprint.sql" > "$W/$template.after"
  cmp "$W/$template.before" "$W/$template.after"
  echo "PASS $template: applies, Healthcare access, unit isolation, credential lock, exact pre-use rollback"
done

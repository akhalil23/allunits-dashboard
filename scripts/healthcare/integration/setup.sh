#!/usr/bin/env bash
# Only the synthetic local credential stack, never production or managed PG environment variables.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
P() { env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P -d postgres -c 'DROP DATABASE IF EXISTS hc_receiver_test WITH (FORCE)' -c 'CREATE DATABASE hc_receiver_test'
env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE pg_dump -h 127.0.0.1 -p 55532 -U postgres --no-owner cred_before | P -d hc_receiver_test
P -d hc_receiver_test -f "$ROOT/healthcare/candidate/database/01_hc_v3_dataset_delivery.sql"
P -d hc_receiver_test -f "$ROOT/healthcare/candidate/database/02_hc_official_publications.sql"
P -d hc_receiver_test -1 -f "$ROOT/healthcare/candidate/database/04_hc_official_open_periods.sql"
# Test-environment switch exists only in this local, disposable database.
P -d hc_receiver_test -c "UPDATE public.hc_integration_settings SET value='test' WHERE key='receiver_environment'"
echo 'Isolated receiver database ready (test environment, activation off)'

#!/bin/bash
# Rebuilds the isolated environment and runs every simulation once. usage: run.sh [export dir] [migration.sql]
cd "$(dirname "$0")"
./setup.sh "$@" >/tmp/isotest_setup.log 2>&1 || { tail -20 /tmp/isotest_setup.log; exit 1; }
env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE DENO_NO_PACKAGE_JSON=1 deno test -A pipeline_test.ts > /tmp/isotest/last_run.log 2>&1
code=$?
sed 's/\x1b\[[0-9;]*m//g' /tmp/isotest/last_run.log | grep -E "measured|outcome|passed|FAILED|\.\.\. ok"
exit $code

#!/bin/bash
# Rebuilds the isolated access databases and runs the Phase 2 access suite. Never touches production.
set -eo pipefail
T=$(cd "$(dirname "$0")" && pwd); mkdir -p /tmp/access/evidence
bash $T/setup.sh > /tmp/access/setup.log 2>&1 < /dev/null || { tail -20 /tmp/access/setup.log; exit 1; }
cd $T && env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT DENO_NO_PACKAGE_JSON=1 deno test -A --no-check access_test.ts 2>&1 | tee /tmp/access/evidence/access_suite_output.txt

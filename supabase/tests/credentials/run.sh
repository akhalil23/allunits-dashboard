#!/bin/bash
# Rebuilds the isolated environment and runs the credential-safeguard suite. Never touches production.
set -eo pipefail
T=$(cd "$(dirname "$0")" && pwd)
bash $T/setup.sh > /tmp/cred_setup.log 2>&1 < /dev/null || { tail -20 /tmp/cred_setup.log; exit 1; }
tail -1 /tmp/cred_setup.log
cd $T && env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT DENO_NO_PACKAGE_JSON=1 deno test -A --no-check cred_test.ts 2>&1 | tee /tmp/cred/evidence_suite_output.txt

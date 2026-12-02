#!/bin/bash
# Rebuilds the isolated environment from the repository and runs the integrated suite. Never touches production.
# Evidence is written under /tmp/integrated/evidence and, when a folder is given, copied there with checksums:
#   run.sh /mnt/documents/sp-hub-2.0/<folder>/evidence
set -e
T=$(cd "$(dirname "$0")" && pwd); mkdir -p /tmp/integrated/evidence
bash $T/setup.sh > /tmp/integrated/setup.log 2>&1 < /dev/null || { grep -v NOTICE /tmp/integrated/setup.log | tail -20; exit 1; }
set +e
(cd $T && env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT DENO_NO_PACKAGE_JSON=1 deno test -A --no-check integrated_test.ts 2>&1 | tee /tmp/integrated/evidence/integrated_suite_output.txt; exit ${PIPESTATUS[0]})
rc=$?
if [ -n "$1" ]; then mkdir -p "$1" && cp /tmp/integrated/evidence/* "$1"/ && (cd "$1" && sha256sum * > SHA256SUMS.txt); fi
exit $rc

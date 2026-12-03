#!/bin/bash
# Runs EVERY suite of the SP Hub 2.0 candidate from a clean start, one after the other, and collects the evidence.
# Each suite rebuilds its own isolated environment (local PostgreSQL, real local sign-in and storage services,
# local backends); none connects to production. Usage: supabase/tests/run-all.sh /mnt/documents/sp-hub-2.0/<folder>/evidence
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../.." && pwd); OUT=${1:-/tmp/sp-hub-evidence}; rm -rf "$OUT"; mkdir -p "$OUT"
clean() { sed 's/\x1b\[[0-9;]*m//g'; }
declare -A RC
echo "commit $(cd $ROOT && git rev-parse --short HEAD) $(cd $ROOT && git status --porcelain | wc -l) uncommitted file(s) - $(date -u +%Y-%m-%dT%H:%M:%SZ)" | tee "$OUT/RUN.txt"
echo "== credential safeguards"; bash $T/credentials/run.sh > "$OUT/credential_suite_raw.txt" 2>&1; RC[credentials]=$?; clean < "$OUT/credential_suite_raw.txt" > "$OUT/credential_suite_output.txt"; rm "$OUT/credential_suite_raw.txt"; grep -E "^(ok|FAILED) \|" "$OUT/credential_suite_output.txt"
echo "== access engine"; bash $T/access/run.sh > "$OUT/access_suite_raw.txt" 2>&1; RC[access]=$?; clean < "$OUT/access_suite_raw.txt" > "$OUT/access_suite_output.txt"; rm "$OUT/access_suite_raw.txt"; grep -E "^(ok|FAILED) \|" "$OUT/access_suite_output.txt"
cmp -s /tmp/access/evidence/decision_matrix.json $ROOT/src/staging/__fixtures__/decision_matrix.json && echo "decision matrix: the app's fixture equals the database's export" | tee "$OUT/decision_matrix_check.txt" || { echo "decision matrix: DIFFERENT" | tee "$OUT/decision_matrix_check.txt"; RC[access]=1; }
echo "== snapshot reliability (permanent synthetic fixture)"; bash $T/snapshot-pipeline/run.sh > "$OUT/snapshot_suite_output.txt" 2>&1; RC[snapshot]=$?; tail -1 "$OUT/snapshot_suite_output.txt"
if [ -f /mnt/documents/snapshot-remediation-2026-12-02/snapshot_tables_backup_2026-12-02.zip ]; then
  bash $T/snapshot-pipeline/fixtures/verify_backup.sh > "$OUT/snapshot_backup_integrity.txt" 2>&1; RC[backup_integrity]=$?; cat "$OUT/snapshot_backup_integrity.txt"
fi
echo "== integrated candidate"; bash $T/integrated/run.sh "$OUT/integrated"; RC[integrated]=$?
echo "== project as it is today"; (cd $ROOT && bunx vitest run --maxWorkers=2 > "$OUT/project_app_raw.txt" 2>&1); RC[project_tests]=$?; clean < "$OUT/project_app_raw.txt" > "$OUT/project_app_tests.txt"; rm "$OUT/project_app_raw.txt"; grep -E "Tests " "$OUT/project_app_tests.txt"
bash $ROOT/scripts/verify-production-bundle.sh "$OUT/production_bundle_check.txt" > /dev/null 2>&1; RC[production_bundle]=$?; tail -1 "$OUT/production_bundle_check.txt"
rc=0; : > "$OUT/RESULT.txt"; for k in credentials access snapshot backup_integrity integrated project_tests production_bundle; do [ -n "${RC[$k]}" ] || continue; echo "$k exit code ${RC[$k]}" >> "$OUT/RESULT.txt"; [ "${RC[$k]}" = 0 ] || rc=1; done
# A suite that printed a failure counts as failed whatever its exit code says.
grep -lE "^FAILED \||RESULT: FAILED|SERVICE NOT RUNNING|\.\.\. FAILED|Tests .* failed" "$OUT"/*.txt "$OUT"/integrated/*.txt 2>/dev/null | grep -v RESULT.txt && rc=1
[ $rc = 0 ] && echo "ALL SUITES PASSED" >> "$OUT/RESULT.txt" || echo "A SUITE FAILED" >> "$OUT/RESULT.txt"; cat "$OUT/RESULT.txt"
(cd "$OUT" && find . -type f ! -name SHA256SUMS.txt | sort | xargs sha256sum > SHA256SUMS.txt)
exit $rc

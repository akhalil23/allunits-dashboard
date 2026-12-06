#!/usr/bin/env bash
# Healthcare V3 milestone check. Exit 0 only when all pass:
#   1 protected zone identical to the baseline            4 independent calculation agrees on every figure
#   2 dataset present and identical to Files              5 type check
#   3 every app test (dataset required; a skip of a       6 no institutional text in the test output or in
#     dataset check is a failure)                           temporary logs
cd "$(dirname "$0")/../.." || exit 2
fail=0; WORK=$(mktemp -d /tmp/hc-validate.XXXXXX); DATA=src/lib/healthcare/demo/data; FILES=/mnt/documents/sp-hub-2.0/healthcare-v3/dataset
echo "== 1 protected zone"; bash scripts/healthcare/verify-protected.sh || fail=1
echo "== 2 dataset files"; ls $DATA/institutional-structure.json $DATA/synthetic-scenario.json >/dev/null 2>&1 && ( cd $FILES 2>/dev/null && sha256sum -c SHA256SUMS.txt ) || { echo "FAIL: dataset not loaded or checksum mismatch"; fail=1; }
for f in institutional-structure.json synthetic-scenario.json; do cmp -s "$DATA/$f" "$FILES/$f" || { echo "FAIL: $f differs from Files"; fail=1; }; done
echo "== 3 app tests (dataset required)"
HC_REQUIRE_DATASET=1 HC_FIGURES_OUT="$WORK/app-figures.json" bunx vitest run --maxWorkers=2 > "$WORK/vitest.txt" 2>&1
grep -E "Test Files|Tests " "$WORK/vitest.txt"
grep -Eq "Tests +[0-9]+ passed" "$WORK/vitest.txt" || fail=1
grep -E "Test Files|Tests " "$WORK/vitest.txt" | grep -q "failed" && { echo "FAIL: a test failed"; fail=1; }
grep -E "^ +Tests " "$WORK/vitest.txt" | grep -Eq "[2-9] skipped|[0-9]{2,} skipped" && { echo "FAIL: more than the one 'dataset missing' guard was skipped"; fail=1; }
echo "== 4 independent calculation"
if [ -f "$WORK/app-figures.json" ]; then python3 scripts/healthcare/independent_check.py $DATA "$WORK/app-figures.json" "$WORK/independent-result.json" | tail -4; [ "${PIPESTATUS[0]}" = 0 ] || fail=1; else echo "FAIL: the application figures were not exported"; fail=1; fi
echo "== 5 type check"; if command -v oj >/dev/null; then oj typecheck -b --noEmit 2>&1 | tail -15; [ "${PIPESTATUS[0]}" = 0 ] || fail=1; else tsgo -b --noEmit 2>&1 | tail -15; [ "${PIPESTATUS[0]}" = 0 ] || fail=1; fi
echo "== 6 institutional text in test output and temporary logs"
python3 scripts/healthcare/scan-logs.py "$WORK/vitest.txt" $(ls -d /tmp/exec-logs /tmp/dev-server-logs /tmp/browser 2>/dev/null) || fail=1
[ -n "$HC_KEEP" ] && cp "$WORK/independent-result.json" "$HC_KEEP" 2>/dev/null
rm -rf "$WORK"
[ $fail = 0 ] && echo "HEALTHCARE V3 CHECKS PASSED" || { echo "HEALTHCARE V3 CHECKS FAILED"; exit 1; }

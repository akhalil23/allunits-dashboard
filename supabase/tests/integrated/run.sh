#!/bin/bash
# Rebuilds the isolated environment from the repository and runs the complete integrated suite. Never touches production.
#   1. integrated_test.ts          capabilities deciding (matrix, database rules, administration, data identity, rollback)
#   2. browser_check.py            staging screens against the isolated backend
#   3. final_test.ts               running versions, real storage service, concurrency, session continuity, rollback guard, timings
#   4. app.sh test / build         the assembled release-candidate app: unit tests, type check, production build scanned for preview code
#   5. candidate_browser_check.py  that app in a browser with real isolated sign-in
# Evidence is written under /tmp/integrated/evidence and, when a folder is given, copied there with checksums:
#   run.sh /mnt/documents/sp-hub-2.0/<folder>/evidence
T=$(cd "$(dirname "$0")" && pwd); EV=/tmp/integrated/evidence; rm -rf $EV; mkdir -p $EV
python3 $T/../../../security/phase2/cutover/derive.py > /dev/null && python3 $T/../../../security/phase2/cutover/derive_app.py > /dev/null
(cd $T/../../.. && git diff --quiet -- security/phase2/cutover) || echo "note: the generated copies differ from the last commit"
bash $T/setup.sh > /tmp/integrated/setup.log 2>&1 < /dev/null || { grep -v NOTICE /tmp/integrated/setup.log | tail -20; exit 1; }
DENO="env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT DENO_NO_PACKAGE_JSON=1 deno test -A --no-check"
declare -A RC
step() { echo "== $1"; }
show() { sed 's/\x1b\[[0-9;]*m//g' "$1" | grep -E "^(ok|FAILED) \||\.\.\. FAILED"; }
step "1 integrated suite"; (cd $T && $DENO integrated_test.ts > $EV/integrated_suite_output.txt 2>&1); RC[integrated]=$?; show $EV/integrated_suite_output.txt
step "2 staging screens in a browser"; bash $T/browser.sh $EV > /tmp/integrated/browser.log 2>&1; RC[browser]=$?; tail -3 $EV/browser_check_output.txt
step "3 final suite"; (cd $T && $DENO final_test.ts > $EV/final_suite_output.txt 2>&1); RC[final]=$?; show $EV/final_suite_output.txt
step "4 release-candidate app"; bash $T/app.sh test $EV > /tmp/integrated/app_test.log 2>&1; RC[app_tests]=$?; tail -6 /tmp/integrated/app_test.log | grep -E "Tests|type check"
bash $T/app.sh build $EV > /tmp/integrated/app_build.log 2>&1; RC[app_build]=$?; tail -1 $EV/candidate_bundle_check.txt
step "5 release-candidate app in a browser"; bash $T/app.sh serve > /dev/null 2>&1
python3 $T/candidate_browser_check.py $EV > $EV/candidate_browser_check_output.txt 2>&1; RC[candidate_browser]=$?; grep -c '^ok:' $EV/candidate_browser_check_output.txt | sed 's/$/ browser checks passed/'
fuser -k -n tcp 55581 >/dev/null 2>&1
rc=0; : > $EV/RESULT.txt; for k in integrated browser final app_tests app_build candidate_browser; do echo "$k exit code ${RC[$k]}" >> $EV/RESULT.txt; [ "${RC[$k]}" = 0 ] || rc=1; done; cat $EV/RESULT.txt
if [ -n "$1" ]; then mkdir -p "$1" && cp -r $EV/* "$1"/ && (cd "$1" && find . -type f ! -name SHA256SUMS.txt | sort | xargs sha256sum > SHA256SUMS.txt); fi
exit $rc

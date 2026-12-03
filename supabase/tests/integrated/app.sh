#!/bin/bash
# Assembles the Phase 2 release-candidate app in a temporary folder (the project itself is not touched):
# the project, the credential safeguards' app files, the Phase 2 candidate and the generated copies, with the
# files the candidate removes taken out. Then, depending on the argument:
#   app.sh test    unit tests and type check of the assembled tree
#   app.sh build   a production build of it, scanned for preview code (synthetic people, View as, simulation)
#   app.sh serve   serves it on 127.0.0.1:55581 against the isolated "st_candidate" stack (needs setup.sh)
set -e
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); O=/tmp/integrated/app; EV=${2:-/tmp/integrated/evidence}; mkdir -p "$EV"
CRED=$ROOT/security/phase1/candidate-credentials; P2=$ROOT/security/phase2/candidate; CUT=$ROOT/security/phase2/cutover
(cd $ROOT && sha256sum -c --quiet $CUT/APP_BASE_SHA256.txt) || { echo "an app file changed since the release copies were derived: run security/phase2/cutover/derive_app.py"; exit 1; }
rm -rf $O; mkdir -p $O
(cd $ROOT && tar cf - --exclude=node_modules --exclude=.git --exclude=dist --exclude=.oj-cache --exclude=./security --exclude=./supabase --exclude=./drizzle . ) | (cd $O && tar xf -)
cp -r $CRED/src/. $O/src/; cp -r $P2/src/. $O/src/; cp -r $CUT/src/. $O/src/
grep -v '^#' $P2/REMOVED.txt | while read -r f; do [ -n "$f" ] && rm -rf "$O/${f#security/phase1/candidate-credentials/}"; done
ln -s $ROOT/node_modules $O/node_modules
cp $T/vite.candidate.config.ts $O/vite.harness.config.ts
cd $O
case "${1:-test}" in
  test)
    set +e; bunx vitest run --maxWorkers=2 > "$EV/candidate_app_tests.txt" 2>&1; rc=$?; tail -8 "$EV/candidate_app_tests.txt"
    tsgo -p tsconfig.app.json --noEmit > "$EV/candidate_app_typecheck.txt" 2>&1; trc=$?
    echo "type check exit code: $trc ($(grep -c 'error TS' "$EV/candidate_app_typecheck.txt") errors)" | tee -a "$EV/candidate_app_typecheck.txt"
    [ $rc -eq 0 ] && [ $trc -eq 0 ] ;;
  build)
    bunx vite build --outDir $O/dist --emptyOutDir > $O/build.log 2>&1 || { tail -20 $O/build.log; exit 1; }
    MARKERS=$(grep -oE "name: '[^']+'" $ROOT/src/staging/synthetic.ts | sed "s/name: '//; s/'$//" | sort -u)
    MARKERS="$MARKERS
View as
Staging preview
Reset staging data
__isolated
Isolated test backend
Isolated sign-in
Healthcare V3
synthetic people
Migration from the single-role model
Synthetic goal
Champion A"
    R="$EV/candidate_bundle_check.txt"; fail=0
    echo "Release-candidate bundle check - $(date -u +%Y-%m-%dT%H:%M:%SZ) - commit $(cd $ROOT && git rev-parse --short HEAD)" > "$R"
    echo "files: $(find $O/dist -type f | wc -l), bytes: $(du -sb $O/dist | cut -f1)" >> "$R"
    while IFS= read -r m; do
      [ -z "$m" ] && continue
      n=$(grep -rlF -- "$m" $O/dist | wc -l); echo "$(printf '%-36s' "$m") files containing it: $n" >> "$R"; [ "$n" -eq 0 ] || fail=1
    done <<< "$MARKERS"
    n=$(find $O/dist -type f \( -iname '*staging*' -o -iname '*Isolated*' -o -iname '*HealthcareV3*' -o -iname '*simulation*' \) | wc -l)
    echo "$(printf '%-36s' 'preview file names')" "files: $n" >> "$R"; [ "$n" -eq 0 ] || fail=1
    for c in "get_auth_email_by_username" "access_my_entitlements" "Access Management Center"; do
      n=$(grep -rlF -- "$c" $O/dist | wc -l); echo "$(printf '%-36s' "control: $c")" "files containing it: $n" >> "$R"; [ "$n" -ge 1 ] || fail=1
    done
    [ $fail -eq 0 ] && echo "RESULT: clean - the release-candidate build holds the gateway and no preview code" >> "$R" || echo "RESULT: FAILED" >> "$R"
    cat "$R"
    exit $fail ;;
  serve)
    fuser -k -n tcp 55581 >/dev/null 2>&1 || true
    setsid nohup bunx vite --config vite.harness.config.ts > /tmp/integrated/vite_candidate.log 2>&1 < /dev/null &
    for i in $(seq 1 160); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:55581/login)" = 200 ] && break; sleep 0.5; done
    echo "release-candidate app on http://127.0.0.1:55581" ;;
esac

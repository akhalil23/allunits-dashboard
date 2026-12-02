#!/bin/bash
# Builds the app exactly as it is published (into a temporary folder) and proves that the published files
# contain nothing of the staging area: no synthetic person, no "View as", no permission simulation, no
# staging route and no isolated-backend code. Exit 0 = clean. Usage: scripts/verify-production-bundle.sh [evidence-file]
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd); OUT=$(mktemp -d /tmp/prod-bundle.XXXXXX); REPORT=${1:-$OUT/report.txt}
cd "$ROOT"
bunx vite build --outDir "$OUT/dist" --emptyOutDir > "$OUT/build.log" 2>&1 || { tail -20 "$OUT/build.log"; exit 1; }
# Markers taken from the staging sources themselves, so a renamed person or screen is still caught.
MARKERS=$(grep -oE "name: '[^']+'" src/staging/synthetic.ts | sed "s/name: '//; s/'$//" | sort -u)
MARKERS="$MARKERS
View as
Staging preview
Reset staging data
Access Management Center
__isolated
Isolated test backend
Isolated sign-in
access-admin
multiGrantEnabled
Healthcare V3
synthetic people"
fail=0
{
  echo "Production bundle check - $(date -u +%Y-%m-%dT%H:%M:%SZ) - commit $(git rev-parse --short HEAD)"
  echo "files: $(find "$OUT/dist" -type f | wc -l), bytes: $(du -sb "$OUT/dist" | cut -f1)"
  while IFS= read -r m; do
    [ -z "$m" ] && continue
    n=$(grep -rlF -- "$m" "$OUT/dist" | wc -l)
    echo "$(printf '%-28s' "$m") files containing it: $n"
    [ "$n" -eq 0 ] || fail=1
  done <<< "$MARKERS"
  n=$(find "$OUT/dist" -type f \( -iname '*staging*' -o -iname '*Isolated*' -o -iname '*AccessCenter*' -o -iname '*HealthcareV3*' \) | wc -l)
  echo "$(printf '%-28s' 'staging file names')" "files: $n"; [ "$n" -eq 0 ] || fail=1
  # Sanity: the check really reads the application code (a marker of the live app must be found).
  n=$(grep -rlF -- "get_auth_email_by_username" "$OUT/dist" | wc -l); echo "$(printf '%-28s' 'control: live sign-in code')" "files containing it: $n"; [ "$n" -ge 1 ] || fail=1
  [ $fail -eq 0 ] && echo "RESULT: clean - the published files contain no staging code" || echo "RESULT: FAILED"
} | tee "$REPORT"
rm -rf "$OUT/dist"
exit $fail

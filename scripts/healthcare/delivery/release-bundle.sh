#!/usr/bin/env bash
# Builds the Healthcare V3 release exactly as it would be published and proves that the published files contain
# no dataset content. Works on a copy in /tmp; the project tree is not changed.
#   A. files as they reach main (tracked files only; the git-ignored dataset folder is absent)
#   B. the same with the dataset files PRESENT, to prove a published build drops them even then
#   C. (with HC_GW set) build A pointed at the isolated test gateway, left in /tmp/hc-release/site for the browser check
# Usage: release-bundle.sh [evidence file]
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
ROOT=$(pwd); W=/tmp/hc-release; COPY=$W/tree; REPORT=${1:-$W/bundle-report.txt}; DATA=src/lib/healthcare/demo/data
rm -rf $W; mkdir -p "$COPY"
git ls-files -co --exclude-standard -z | tar --null -T - -cf - 2>/dev/null | tar -x -C "$COPY"
ln -s "$ROOT/node_modules" "$COPY/node_modules"
[ -z "$(ls "$COPY/$DATA" 2>/dev/null | grep -v '^\.gitignore$')" ] || { echo "FAIL: dataset files in the release tree"; exit 1; }
for v in $(compgen -e | grep -E '^(SUPABASE_|VITE_SUPABASE|PG|DATABASE_URL)'); do unset "$v"; done
# Markers taken from the dataset itself: every distinct text of 24+ characters in either file, and every person named in it.
python3 - "$ROOT/$DATA" > $W/markers.txt <<'PY'
import json, sys, os
out = set()
def walk(v, key=None):
    if isinstance(v, dict):
        for k, x in v.items(): walk(x, k)
    elif isinstance(v, list):
        for x in v: walk(x, key)
    elif isinstance(v, str):
        t = v.strip()
        if key in ('exportType', 'layerType') and ' ' not in t: return  # format identifiers of the code itself, not content
        if len(t) >= 24 or (key and any(w in key.lower() for w in ('champion', 'spoc', 'name', 'owner')) and len(t) >= 6): out.add(t)
for f in ('institutional-structure.json', 'synthetic-scenario.json'):
    walk(json.load(open(os.path.join(sys.argv[1], f), encoding='utf-8')))
print(json.dumps(sorted(out)))
PY
scan() { # dist label -> prints result line, returns 1 on any hit
  python3 - "$1" "$W/markers.txt" "$2" <<'PY'
import json, sys, os
dist, markers, label = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
blob = ''
for d, _, fs in os.walk(dist):
    for f in fs:
        try: blob += open(os.path.join(d, f), encoding='utf-8', errors='ignore').read()
        except OSError: pass
esc = lambda m: json.dumps(m, ensure_ascii=False)[1:-1]
hits = [m for m in markers if m in blob or esc(m) in blob or json.dumps(m)[1:-1] in blob]
print(f"{label}: {len(markers)} dataset texts searched in {len(blob):,} characters of published files; found: {len(hits)}")
for h in hits[:5]: print("   found:", h[:60])
print(f"{label}: control (delivery table name present): {'yes' if 'hc_v3_dataset_files' in blob else 'NO'}; Reporting Studio link present: {'yes' if 'sp-reporting-healthcare.lovable.app' in blob else 'NO'}")
sys.exit(1 if hits or 'hc_v3_dataset_files' not in blob else 0)
PY
}
# The earlier Healthcare sample file (sample-data.ts of the frozen baseline) was removed from the application on
# 5 Dec 2026: its texts and the people named in it are searched for as well, and none may be found.
[ ! -e src/lib/healthcare/sample-data.ts ] || { echo "FAIL: the earlier sample file is back in the application"; exit 1; }
SAMPLE_NOTE=$(git show e8135136912a41065be47184b346730d112a0e86:src/lib/healthcare/sample-data.ts | python3 "$ROOT/scripts/healthcare/delivery/sample-markers.py" $W/markers.txt "$ROOT/src/lib/unit-config.ts") || { echo "FAIL: sample markers"; exit 1; }
fail=0
{
  echo "$SAMPLE_NOTE"
  echo "Healthcare V3 release bundle check - $(date -u +%Y-%m-%dT%H:%M:%SZ) - commit $(git rev-parse --short HEAD)$([ -z "$(git status --porcelain)" ] || echo ' + uncommitted changes')"
  (cd "$COPY" && bunx vite build --outDir $W/distA --emptyOutDir > $W/buildA.log 2>&1) || { tail -5 $W/buildA.log; fail=1; }
  scan $W/distA "A release tree (dataset absent)" || fail=1
  cp "$ROOT/$DATA"/*.json "$COPY/$DATA/"
  (cd "$COPY" && bunx vite build --outDir $W/distB --emptyOutDir > $W/buildB.log 2>&1) || { tail -5 $W/buildB.log; fail=1; }
  scan $W/distB "B dataset files present at build time" || fail=1
  rm -f "$COPY/$DATA"/*.json
  echo "sizes: A $(du -sb $W/distA | cut -f1) bytes, B $(du -sb $W/distB | cut -f1) bytes"
  if [ -n "${HC_GW:-}" ]; then
    ANON=$(curl -s "$HC_GW/test/keys" | python3 -c 'import json,sys; print(json.load(sys.stdin)["anon"])')
    (cd "$COPY" && VITE_SUPABASE_URL="$HC_GW" VITE_SUPABASE_PUBLISHABLE_KEY="$ANON" VITE_SUPABASE_PROJECT_ID=isolated bunx vite build --outDir $W/site --emptyOutDir > $W/buildC.log 2>&1) || { tail -5 $W/buildC.log; fail=1; }
    grep -rlq "$(sed -n 's/^VITE_SUPABASE_URL="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' "$ROOT/.env" | sed 's#https://##')" $W/site && { echo "C: FAIL - the live backend address is in the isolated build"; fail=1; } || echo "C: isolated build ready; the live backend address is not in it"
  fi
  [ $fail -eq 0 ] && echo "RESULT: clean - the published files contain no dataset content" || echo "RESULT: FAILED"
} | tee "$REPORT"
rm -rf $W/distA $W/distB
grep -q '^RESULT: clean' "$REPORT"

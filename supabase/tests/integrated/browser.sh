#!/bin/bash
# Starts the harness server (app + isolated mode + /__isolated forwarded to the local candidate stack),
# runs the browser check and stops the server. Needs setup.sh to have run. Usage: browser.sh [evidence-folder]
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); EV=${1:-/tmp/integrated/evidence}; mkdir -p "$EV"
fuser -k -n tcp 55580 >/dev/null 2>&1; cd "$ROOT"
bunx vite --config supabase/tests/integrated/vite.isolated.config.ts > /tmp/integrated/vite.log 2>&1 < /dev/null &
for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:55580/staging)" = 200 ] && break; sleep 0.5; done
python3 "$T/browser_check.py" "$EV" > "$EV/browser_check_output.txt" 2>&1; rc=$?; cat "$EV/browser_check_output.txt"
fuser -k -n tcp 55580 >/dev/null 2>&1
exit $rc

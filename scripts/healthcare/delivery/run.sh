#!/usr/bin/env bash
# Healthcare V3 release checks, isolated (no production service is contacted):
#   1 access matrix through the application's reader   2 compatibility with the credential safeguards, Phase 2 and rollback
#   3 published files contain no dataset content       4 browser check of the published-style build
# Usage: run.sh <evidence folder under /mnt/documents>
set -uo pipefail
T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../../.." && pwd); OUT=${1:?evidence folder}; mkdir -p "$OUT"; cd "$ROOT"
GW=http://127.0.0.1:55597; rc=0
bash "$T/setup.sh" > "$OUT/0_setup.txt" 2>&1 < /dev/null || { cat "$OUT/0_setup.txt"; exit 1; }
env -u SUPABASE_URL -u SUPABASE_SERVICE_ROLE_KEY -u SUPABASE_PUBLISHABLE_KEY HC_GW=$GW bun run "$T/check.ts" > "$OUT/1_access_matrix.txt" 2>&1 || rc=1; tail -1 "$OUT/1_access_matrix.txt"
bash "$T/compat.sh" 2>&1 | grep -v NOTICE > "$OUT/2_compatibility.txt" || rc=1; tail -1 "$OUT/2_compatibility.txt"
HC_GW=$GW bash "$T/release-bundle.sh" "$OUT/3_published_files.txt" > /dev/null 2>&1 || rc=1; tail -1 "$OUT/3_published_files.txt"
SVC=$(curl -s $GW/test/keys | python3 -c 'import json,sys; print(json.load(sys.stdin)["service"])')
for u in t_hc_exec t_unit_gsr; do
  id=$(python3 -c "import hashlib;h=hashlib.md5(b'authz-test-$u').hexdigest();print(f'{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:]}')")
  curl -s -o /dev/null -X POST $GW/rest/v1/rpc/zz_test_set_password -H "apikey: $SVC" -H "Authorization: Bearer $SVC" -H 'Content-Type: application/json' -d "{\"p_user\":\"$id\",\"p_password\":\"Pw-$u-1!\"}"
done
fuser -k -n tcp 55598 >/dev/null 2>&1
( cd /tmp/hc-release/tree && setsid nohup bunx vite preview --outDir /tmp/hc-release/site --port 55598 --strictPort --host 127.0.0.1 > /tmp/hc-release/preview.log 2>&1 < /dev/null & )
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:55598/ && break; sleep 0.5; done
timeout 240 python3 "$T/browser.py" "$OUT" 2>&1 | grep -v PLAYWRIGHT > "$OUT/4_browser.txt" || rc=1; tail -1 "$OUT/4_browser.txt"
fuser -k -n tcp 55598 55596 55597 >/dev/null 2>&1
echo "source: commit $(git rev-parse --short HEAD)$([ -z "$(git status --porcelain)" ] || echo ' + uncommitted changes'); result: $([ $rc -eq 0 ] && echo PASS || echo FAIL)" | tee "$OUT/RESULT.txt"
exit $rc

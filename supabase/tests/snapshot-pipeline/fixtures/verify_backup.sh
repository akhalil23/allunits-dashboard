#!/bin/bash
# Integrity comparison with the ORIGINAL backup (kept separately in Files, never needed by the suite itself):
# 1. the backup's own checksums still hold; 2. the synthetic fixture has exactly the backup's structure
# (same publications, months, states, unit rows, budget rows, runs); 3. no payload of the backup is in the fixture.
# Usage: fixtures/verify_backup.sh [backup.zip]
set -e
F=$(cd "$(dirname "$0")" && pwd); ZIP=${1:-/mnt/documents/snapshot-remediation-2026-12-02/snapshot_tables_backup_2026-12-02.zip}
W=$(mktemp -d /tmp/snapverify.XXXXXX); unzip -qo "$ZIP" -d $W
(cd $W && sha256sum -c --quiet SHA256SUMS.txt) && echo "backup checksums: intact ($(sha256sum "$ZIP" | cut -c1-16)…)"
python3 - "$W/data" "$F" <<'PY'
import csv, hashlib, json, pathlib, sys
csv.field_size_limit(10**9)
def load(d, name): return list(csv.DictReader(open(pathlib.Path(d) / f"{name}.csv")))
def structure(d):
    pubs, units, budgets, attempts = (load(d, n) for n in ("monthly_snapshot_publications", "monthly_unit_snapshots", "monthly_budget_snapshots", "monthly_refresh_attempts"))
    return {"publications": sorted([p["id"], p["month"], p["status"], p["total_units"], p["succeeded_units"], p["budget_included"], p["created_at"]] for p in pubs),
            "unit_rows": sorted([u["publication_id"], u["month"], u["unit_id"], u["view_type"]] for u in units),
            "budget_rows": sorted([b["publication_id"], b["month"]] for b in budgets),
            "attempts": sorted([a["id"], a["month"], a["attempt_number"], a["status"], a["started_at"], a["triggered_by"]] for a in attempts)}, units, budgets
h = lambda s: hashlib.sha256(json.dumps(s, sort_keys=True).encode()).hexdigest()
backup, bu, bb = structure(sys.argv[1]); fixture, fu, fb = structure(sys.argv[2] + "/export")
recorded = json.load(open(sys.argv[2] + "/STRUCTURE.json"))["sha256"]
assert h(backup) == h(fixture) == recorded, "the fixture's structure differs from the backup"
print(f"structure: identical ({ {k: len(v) for k, v in backup.items()} })")
md5 = lambda rows: {hashlib.md5(r["payload"].encode()).hexdigest() for r in rows}
assert not (md5(bu) & md5(fu)) and not (md5(bb) & md5(fb)), "a backup payload is present in the fixture"
print(f"content: none of the backup's {len(bu) + len(bb)} payloads is in the fixture")
PY
rm -rf $W

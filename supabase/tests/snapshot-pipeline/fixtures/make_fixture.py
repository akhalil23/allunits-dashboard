#!/usr/bin/env python3
"""Builds the permanent, synthetic fixture of the snapshot reliability suite (fixtures/export/*.csv).

The fixture has the STRUCTURE of the monthly snapshot tables as they were found on 2 Dec 2026 (which months
exist, which are complete, which unit codes each month holds, the stalled run) and NONE of the content: every
unit and budget payload is invented, error texts and run details are replaced. Record identifiers, months,
timestamps and unit codes are operational metadata and are kept so the tests' expectations stay the same.

Run only to regenerate the fixture from the checksummed backup kept in Files:
    python3 fixtures/make_fixture.py /path/to/backup/data
The suite itself never needs the backup. fixtures/STRUCTURE.json is what verify_backup.sh compares with it.
"""
import csv, hashlib, json, pathlib, sys, uuid
csv.field_size_limit(10**9)
SRC = pathlib.Path(sys.argv[1]); OUT = pathlib.Path(__file__).parent / "export"; OUT.mkdir(exist_ok=True)
NS = uuid.UUID("5b6f1a52-0000-4000-8000-73796e746865")
rows = lambda name: list(csv.DictReader(open(SRC / f"{name}.csv")))
def write(name, fields, data):
    with open(OUT / f"{name}.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields); w.writeheader(); w.writerows(data)

pubs = rows("monthly_snapshot_publications")
for p in pubs:
    p["notes"] = "Synthetic fixture" if p["notes"] else ""
    p["validation_details"] = json.dumps({"note": "synthetic fixture"}) if p["validation_details"] else ""
    p["invalidation_reason"] = "Synthetic fixture: invalidated" if p["invalidation_reason"] else ""
write("monthly_snapshot_publications", list(pubs[0].keys()), pubs)

units = []
for r in rows("monthly_unit_snapshots"):
    n = int(hashlib.sha256(f"{r['unit_id']}|{r['month']}".encode()).hexdigest()[:4], 16)
    items = [{"id": f"{r['unit_id']}-{i + 1}", "pillar": ["I", "II", "III", "IV", "V"][i % 5], "goal": f"Synthetic goal {i % 3 + 1}", "action": f"Synthetic action {i + 1}",
              "status": ["Not Started", "In Progress", "Completed - On Target", "Completed - Below Target"][(n + i) % 4], "progress": (n + 17 * i) % 101, "synthetic": True} for i in range(6 + n % 5)]
    payload = {"data": items, "observedAt": r["observed_at"].replace(" ", "T").replace("+00", "Z"), "dataQuality": {"synthetic": True}, "sheetLastModified": None, "sheetLastModifiedBy": None}
    units.append({"id": str(uuid.uuid5(NS, f"unit|{r['publication_id']}|{r['unit_id']}")), "publication_id": r["publication_id"], "month": r["month"], "unit_id": r["unit_id"],
                  "view_type": r["view_type"], "payload": json.dumps(payload, separators=(",", ":")), "observed_at": r["observed_at"]})
units.sort(key=lambda u: (u["month"], u["unit_id"]))
write("monthly_unit_snapshots", ["id", "publication_id", "month", "unit_id", "view_type", "payload", "observed_at"], units)

budgets = []
for r in rows("monthly_budget_snapshots"):
    k = int(hashlib.sha256(r["month"].encode()).hexdigest()[:3], 16)
    pillars = {p: {"allocation": 1000 + k + i, "spent": 100 + i, "unspent": 50, "committed": 150 + i, "available": 850 + k, "year4": 500, "year5": 500 + k + i} for i, p in enumerate(["I", "II", "III", "IV", "V"])}
    payload = {"pillars": pillars, "observedAt": r["observed_at"].replace(" ", "T").replace("+00", "Z"), "validationErrors": [],
               "actionStepBudgets": [{"pillar": p, "step": f"Synthetic step {i + 1}", "allocation": 100 + i, "spent": 10 + i} for i, p in enumerate(["I", "II", "III", "IV", "V"] * 2)]}
    budgets.append({"id": str(uuid.uuid5(NS, f"budget|{r['publication_id']}")), "publication_id": r["publication_id"], "month": r["month"], "payload": json.dumps(payload, separators=(",", ":")), "observed_at": r["observed_at"]})
budgets.sort(key=lambda b: b["month"])
write("monthly_budget_snapshots", ["id", "publication_id", "month", "payload", "observed_at"], budgets)

attempts = rows("monthly_refresh_attempts")
for a in attempts:
    a["error_message"] = "Synthetic fixture: the run failed" if a["error_message"] else ""
    a["details"] = "{}"; a["lease_token_hash"] = ""
write("monthly_refresh_attempts", list(attempts[0].keys()), attempts)
state = rows("monthly_refresh_state")
for s in state: s["last_error"] = "Synthetic fixture" if s["last_error"] else ""; s["lease_token"] = ""
write("monthly_refresh_state", list(state[0].keys()), state)
write("snapshot_unit_registry", ["unit_id", "is_active", "added_at"], rows("snapshot_unit_registry"))

def structure(pubs, units, budgets, attempts):
    return {"publications": sorted([p["id"], p["month"], p["status"], p["total_units"], p["succeeded_units"], p["budget_included"], p["created_at"]] for p in pubs),
            "unit_rows": sorted([u["publication_id"], u["month"], u["unit_id"], u["view_type"]] for u in units),
            "budget_rows": sorted([b["publication_id"], b["month"]] for b in budgets),
            "attempts": sorted([a["id"], a["month"], a["attempt_number"], a["status"], a["started_at"], a["triggered_by"]] for a in attempts)}
s = structure(pubs, units, budgets, attempts)
(pathlib.Path(__file__).parent / "STRUCTURE.json").write_text(json.dumps({"sha256": hashlib.sha256(json.dumps(s, sort_keys=True).encode()).hexdigest(),
    "counts": {k: len(v) for k, v in s.items()}}, indent=2) + "\n")
print({k: len(v) for k, v in s.items()})

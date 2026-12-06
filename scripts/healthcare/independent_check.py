#!/usr/bin/env python3
"""Healthcare V3 analytical validation: an independent calculation.

Rebuilds every figure straight from the two raw data files (no assembler, no calculation module, no shared code)
and compares it with the figures exported by the application (HC_FIGURES_OUT of validation/figures.test.ts).
Prints keys and numbers only: never a title, wording or name. Exit 0 = every figure identical.

usage: independent_check.py <data folder> <application figures json> [<result json>]
"""
import json, sys
from collections import Counter, defaultdict

data_dir, app_file = sys.argv[1], sys.argv[2]
out_file = sys.argv[3] if len(sys.argv) > 3 else None
S = json.load(open(f"{data_dir}/institutional-structure.json"))["data"]
Y = json.load(open(f"{data_dir}/synthetic-scenario.json"))
APP = json.load(open(app_file))

STATUSES = ["Not Started", "In Progress", "On Track", "At Risk", "Blocked", "Completed", "Deferred"]
quarters = [p["key"] for p in sorted(S["reportingPeriods"], key=lambda p: p["order"])]
qi = lambda k: int(k[:4]) * 4 + int(k[-1])
in_force = {}
for p in Y["publications"]:
    if p["periodKey"] not in in_force or p["version"] > in_force[p["periodKey"]]["version"]:
        in_force[p["periodKey"]] = p
EMPTY = {"version": 1, "itemUpdates": {}, "actionUpdates": {}, "indicatorResults": {}, "budgetExecution": {}}

def walk():
    for g in S["goals"]:
        for a in g["actions"]:
            for s in a["steps"]:
                yield g, a, s

def items():
    """Every Step and Track as a flat row."""
    for g, a, s in walk():
        yield dict(goal=g["code"], action=a["code"], kind="step", rec=s, parent=bool(s["tracks"]))
        for t in s["tracks"]:
            yield dict(goal=g["code"], action=a["code"], kind="track", rec=t, parent=False)

ALL = list(items())
worse = lambda st: st in ("At Risk", "Blocked")
rnd = lambda v: None if v is None else round(v * 1e6) / 1e6

def figures(q, pub, prev_pub):
    f = {}
    up = pub["itemUpdates"]; structured = q in in_force
    status = lambda i, u=up: u[i["rec"]["id"]]["status"] if i["rec"]["id"] in u else "Not Reported"
    leaf = [i for i in ALL if i["rec"]["obligation"]["leafModel"]]
    both = [i for i in ALL if i["rec"]["obligation"]["stepAndTrackModel"]]
    parents = [i for i in ALL if i["kind"] == "step" and i["parent"]]
    f["structured"] = 1 if structured else 0; f["version"] = pub["version"]
    f["sub.n"] = sum(i["rec"]["id"] in up for i in leaf); f["sub.total"] = len(leaf)
    f["sub156.n"] = sum(i["rec"]["id"] in up for i in both); f["sub156.total"] = len(both)
    f["parents.n"] = sum(i["rec"]["id"] in up for i in parents); f["parents.total"] = len(parents)
    actions = [a for g in S["goals"] for a in g["actions"]]
    f["spoc.n"] = sum(a["id"] in pub["actionUpdates"] for a in actions); f["spoc.total"] = len(actions)
    flag = lambda i, k: (i["rec"].get("namedReporter") or {}).get(q, {}).get(k)
    f["assign.yes"] = sum(flag(i, "primary") is True for i in leaf); f["assign.no"] = sum(flag(i, "primary") is False for i in leaf)
    f["assign.unknown"] = sum(flag(i, "primary") is None for i in leaf); f["backup.yes"] = sum(flag(i, "backup") is True for i in leaf)
    f["narrative.items"] = sum(q in i["rec"]["historicalNarrativeQuarters"] for i in ALL)
    dist = Counter(status(i) for i in leaf)
    for s in STATUSES + ["Not Reported"]: f[f"dist.{s}"] = dist.get(s, 0)
    f["dist.total"] = len(leaf)

    def progress(steps):
        vals = [up[s["id"]]["progressPct"] for s in steps if s["id"] in up and up[s["id"]]["progressPct"] is not None]
        return (sum(vals) / len(vals) if vals else None), len(vals), len(steps)
    assert all(s["progressSource"] == "direct" for _, _, s in walk()), "a derived Step would need the Track mean"
    steps_all = [s for _, _, s in walk()]
    m, c, t = progress(steps_all); f["progress.mean"], f["progress.counted"], f["progress.total"] = rnd(m), c, t

    blk = lambda i: up.get(i["rec"]["id"], {}).get("blocker")
    f["signals.atRisk"] = dist.get("At Risk", 0); f["signals.blocked"] = dist.get("Blocked", 0); f["signals.flags"] = sum(1 for i in leaf if blk(i))
    prev_up = prev_pub["itemUpdates"] if prev_pub is not None else None
    attention = 0
    for i in leaf:
        rid = i["rec"]["id"]; b = blk(i); hit = False
        if b and qi(q) - qi(b["raisedInPeriod"]) + 1 >= 2: hit = True
        if prev_up is not None:
            if rid not in up and rid not in prev_up: hit = True
            if rid in prev_up and worse(status(i)) and not worse(prev_up[rid]["status"]): hit = True
        attention += hit
    f["signals.attention"] = attention
    cats = defaultdict(lambda: [0, 0, 0])
    for i in leaf:
        b = blk(i)
        if b: cats[b["category"]][min(3, max(1, qi(q) - qi(b["raisedInPeriod"]) + 1)) - 1] += 1
    for c_, st in cats.items():
        f[f"blockers.{c_}.total"] = sum(st)
        for n in range(3): f[f"blockers.{c_}.q{n+1}"] = st[n]
    ms = Counter((up[i["rec"]["id"]]["milestonePeriod"] or "none") for i in leaf if i["rec"]["id"] in up and up[i["rec"]["id"]]["nextMilestone"])
    for k, v in ms.items(): f[f"milestones.{k}"] = v

    if prev_up is not None:
        ch = Counter(); pst = lambda i: prev_up[i["rec"]["id"]]["status"] if i["rec"]["id"] in prev_up else "Not Reported"
        for i in leaf:
            rid = i["rec"]["id"]; now, was = status(i), pst(i); nb = bool(blk(i)); pb = bool(prev_up.get(rid, {}).get("blocker"))
            ch["status"] += now != was
            ch["completed"] += now == "Completed" and was != "Completed"
            ch["newlyAtRiskOrBlocked"] += worse(now) and not worse(was) and rid in prev_up
            ch["blockersRaised"] += nb and not pb
            ch["blockersCleared"] += (not nb) and pb and rid in up
            ch["startedReporting"] += rid in up and rid not in prev_up
            ch["stoppedReporting"] += rid not in up and rid in prev_up
        for k in ["completed", "newlyAtRiskOrBlocked", "blockersRaised", "blockersCleared", "startedReporting", "stoppedReporting", "status"]: f[f"changed.{k}"] = int(ch[k])

    def klass(b):
        t_ = b["requirementType"]
        if t_ == "fixed_amount": return "genuine_zero" if b["amount"] == 0 else "fixed_positive"
        return {"estimated_range": "estimated_range", "no_budget": "no_budget_required"}.get(t_, "tbd")
    def budget(steps):
        r = dict(known=0, lines=0, cl=Counter(), cs=Counter(), year=defaultdict(lambda: [0, 0, 0]), rl=0, rmin=0, rmax=0, al=0, ap=0, aa=0, ul=0, ua=0, uu=0, over=0, zero=0)
        ex = pub["budgetExecution"]
        for s in steps:
            lines = list(s["budget"]) + [b for t_ in s["tracks"] for b in t_["budget"]]
            if not lines: r["cs"]["missing_line"] += 1; continue
            seen = set()
            for b in lines:
                c_ = klass(b); r["lines"] += 1; r["cl"][c_] += 1; seen.add(c_); y = r["year"][b["planYear"]]
                if c_ in ("fixed_positive", "genuine_zero"): r["known"] += b["amount"] or 0; y[0] += b["amount"] or 0; y[2] += 1
                elif c_ == "tbd": y[1] += 1
                if c_ == "estimated_range": r["rl"] += 1; r["rmin"] += b["amountMin"] or 0; r["rmax"] += b["amountMax"] or 0
                e = ex.get(b["id"]) or {}
                alloc = e.get("allocated", b["allocated"]) if e.get("allocated") is not None else b["allocated"]
                used = e.get("utilized", b["utilized"]) if e.get("utilized") is not None else b["utilized"]
                if c_ == "fixed_positive" and alloc is not None: r["al"] += 1; r["ap"] += b["amount"] or 0; r["aa"] += alloc
                if alloc is not None and used is not None:
                    if alloc == 0: r["zero"] += 1
                    else:
                        r["ul"] += 1; r["ua"] += alloc; r["uu"] += used; r["over"] += used > alloc
            for c_ in seen: r["cs"][c_] += 1
        return r
    b = budget(steps_all)
    f["budget.knownFixed"] = b["known"]; f["budget.lines"] = b["lines"]; f["budget.range.lines"] = b["rl"]; f["budget.range.min"] = b["rmin"]; f["budget.range.max"] = b["rmax"]
    for c_ in ["fixed_positive", "genuine_zero", "estimated_range", "tbd", "missing_line", "no_budget_required"]:
        f[f"budget.class.{c_}.lines"] = b["cl"].get(c_, 0); f[f"budget.class.{c_}.steps"] = b["cs"].get(c_, 0)
    for y in range(1, 6):
        f[f"budget.year{y}.knownFixed"] = b["year"][y][0]; f[f"budget.year{y}.tbdLines"] = b["year"][y][1]; f[f"budget.year{y}.fixedLines"] = b["year"][y][2]
    f["budget.alloc.lines"] = b["al"]; f["budget.alloc.planned"] = b["ap"]; f["budget.alloc.allocated"] = b["aa"]; f["budget.alloc.ratio"] = rnd(b["aa"] / b["ap"] * 100) if b["ap"] > 0 else None
    f["budget.util.lines"] = b["ul"]; f["budget.util.allocated"] = b["ua"]; f["budget.util.utilized"] = b["uu"]; f["budget.util.ratio"] = rnd(b["uu"] / b["ua"] * 100) if b["ua"] > 0 else None
    f["budget.util.overspent"] = int(b["over"]); f["budget.util.zeroAllocated"] = b["zero"]

    res = pub["indicatorResults"]; targets = Y.get("illustrativeTargets", {})
    def inds(goal=None):
        for g, a, s in walk():
            if goal is not None and g["code"] != goal: continue
            for i in s["indicators"]: yield "step", i
            for t_ in s["tracks"]:
                for i in t_["indicators"]: yield "track", i
        for g in S["goals"]:
            if goal is not None and g["code"] != goal: continue
            for a in g["actions"]:
                for i in a["indicators"]: yield "action", i
    rows = list(inds()); st = Counter(res[i["id"]]["state"] if i["id"] in res else "no_result" for _, i in rows)
    f["kpi.total"] = len(rows)
    for k in ["measured", "not_measured", "not_applicable", "no_result"]: f[f"kpi.state.{k}"] = st.get(k, 0)
    lv = Counter(l for l, _ in rows)
    for k in ["action", "step", "track"]: f[f"kpi.level.{k}"] = lv.get(k, 0)
    f["kpi.redefined"] = sum(len(i["versions"]) > 1 for _, i in rows); f["kpi.institutionalTargets"] = sum(i["targetValue"] is not None for _, i in rows); f["kpi.needsReview"] = sum(bool(i["needsReview"]) for _, i in rows)
    met = part = notmet = nov = 0
    for _, i in rows:
        t_ = targets.get(i["id"])
        if not t_: continue
        r = res.get(i["id"])
        if not r or r["state"] != "measured" or r["value"] is None: nov += 1
        elif (r["value"] >= t_["value"]) if t_["condition"] == "at_least" else (r["value"] <= t_["value"]): met += 1
        # partially met: at least four fifths of the way to the target (integer arithmetic, written independently)
        elif (5 * r["value"] >= 4 * t_["value"]) if t_["condition"] == "at_least" else (5 * t_["value"] >= 4 * r["value"]): part += 1
        else: notmet += 1
    f["ach.targets"] = met + part + notmet + nov; f["ach.met"] = met; f["ach.partial"] = part; f["ach.notMet"] = notmet; f["ach.noMeasuredValue"] = nov

    for g in S["goals"]:
        p = f"goal{g['code']}"; gs = [s for a in g["actions"] for s in a["steps"]]; gl = [i for i in leaf if i["goal"] == g["code"]]
        m, c, t = progress(gs); f[f"{p}.progress.mean"], f[f"{p}.progress.counted"], f[f"{p}.progress.total"] = rnd(m), c, t
        f[f"{p}.sub.n"] = sum(i["rec"]["id"] in up for i in gl); f[f"{p}.sub.total"] = len(gl)
        f[f"{p}.spoc.n"] = sum(a["id"] in pub["actionUpdates"] for a in g["actions"]); f[f"{p}.spoc.total"] = len(g["actions"])
        f[f"{p}.assign.yes"] = sum(flag(i, "primary") is True for i in gl)
        f[f"{p}.atRisk"] = sum(status(i) == "At Risk" for i in gl); f[f"{p}.blocked"] = sum(status(i) == "Blocked" for i in gl); f[f"{p}.flags"] = sum(1 for i in gl if blk(i))
        gb = budget(gs); f[f"{p}.knownFixed"] = gb["known"]; f[f"{p}.lines"] = gb["lines"]; f[f"{p}.missingLineSteps"] = gb["cs"].get("missing_line", 0)
        gr = list(inds(g["code"])); f[f"{p}.kpi.measured"] = sum(i["id"] in res and res[i["id"]]["state"] == "measured" for _, i in gr); f[f"{p}.kpi.total"] = len(gr)
        f[f"{p}.steps"] = len(gs); f[f"{p}.tracks"] = sum(len(s["tracks"]) for s in gs)
        for a in g["actions"]:
            q_ = f"action{a['code']}"; m, c, t = progress(a["steps"])
            f[f"{q_}.progress.mean"], f[f"{q_}.progress.counted"], f[f"{q_}.progress.total"] = rnd(m), c, t
            f[f"{q_}.spoc"] = pub["actionUpdates"].get(a["id"], {}).get("progressPct"); f[f"{q_}.knownFixed"] = budget(a["steps"])["known"]
    return f

mine = {}
for n, q in enumerate(quarters):
    prev_q = quarters[n - 1] if n else None
    mine[q] = figures(q, in_force.get(q, EMPTY), in_force.get(prev_q) if prev_q else None)

same = lambda a, b: (a is None and b is None) or (a is not None and b is not None and abs(a - b) < 1e-6)
checked = failed = 0; problems = []
for q in sorted(set(mine) | set(APP)):
    a, b = mine.get(q, {}), APP.get(q, {})
    for k in sorted(set(a) | set(b)):
        checked += 1
        if k not in a or k not in b or not same(a[k], b[k]):
            failed += 1; problems.append(f"{q} {k}: independent={a.get(k, 'absent')} application={b.get(k, 'absent')}")
    print(f"{q}: {len(set(a) | set(b))} figures compared")
print(f"figures compared: {checked}; different: {failed}")
for p in problems[:40]: print("  DIFFERENT", p)
if out_file:
    json.dump({"compared": checked, "different": failed, "problems": problems, "independent": mine}, open(out_file, "w"), indent=1)
sys.exit(1 if failed else 0)

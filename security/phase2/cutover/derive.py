#!/usr/bin/env python3
"""Derives the cut-over copies of the backend functions (NOT deployed).

Each copy is the function as it will be deployed before the cut-over (the live file, or the credential
safeguards' version where one exists) with only its access check changed from "which role?" to "which
capability?". BASE_SHA256.txt records the file each copy came from; the test setup refuses to run when a
source changed afterwards, so a copy can never silently drift from the live function. Re-run after any
change to a source file:  python3 security/phase2/cutover/derive.py
"""
import hashlib, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[3]
LIVE = ROOT / "supabase/functions"
CRED = ROOT / "security/phase1/candidate-credentials/supabase/functions"
OUT = ROOT / "security/phase2/cutover/supabase/functions"
ENT = 'import { can, holds, identify, requireCapability } from "../_shared/entitlements.ts";'
DENIED = "new Response(JSON.stringify({ error: 'Access denied' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })"

def source(name):
    p = CRED / name / "index.ts"
    return p if p.exists() else LIVE / name / "index.ts"

def swap(text, old, new, count=1, name=""):
    if text.count(old) != count:
        sys.exit(f"{name}: expected {count} occurrence(s) of {old!r}, found {text.count(old)} - the source changed; update derive.py")
    return text.replace(old, new)

EDITS = {
 "get-snapshot": [
  ('import { authorize, UNIVERSITY_ROLES, UNIVERSITY_WIDE_ROLES } from "../_shared/authz.ts";', ENT),
  ("""    const caller = await authorize(req, UNIVERSITY_ROLES);
    if (caller instanceof Response) return caller;
    const userRole = caller.role;
    const userUnit = caller.unitId;
""", f"""    const caller = await identify(req);
    if (caller instanceof Response) return caller;
    // Anyone who may see the University reporting period, at any scope.
    if (!(await holds(caller, 'university.period.read'))) return {DENIED};
"""),
  ("    if ((kind === 'all-units' || kind === 'budget') && !UNIVERSITY_WIDE_ROLES.includes(userRole)) {",
   "    if ((kind === 'all-units' && !(await can(caller, 'university.unit_data.read'))) || (kind === 'budget' && !(await can(caller, 'university.budget.read')))) {"),
  ("""    const mayReadUnit = (unitId: unknown) =>
      userRole === 'admin' || (userRole === 'unit_user' && !!userUnit && unitId === userUnit);""",
   """    const mayReadUnit = async (unitId: unknown) =>
      typeof unitId === 'string' && unitId.length > 0 && unitId.length <= 60 && await can(caller, 'university.unit_view.read', { type: 'unit', id: unitId });"""),
  ("      const isAdmin = userRole === 'admin';", "      const isAdmin = await can(caller, 'platform.sync.start');"),
  ("        if (isAdmin || userUnit === body.unitId) liveCache.delete(`unit:${body.unitId}`);", "        if (isAdmin || await mayReadUnit(body.unitId)) liveCache.delete(`unit:${body.unitId}`);"),
  ("        if (!mayReadUnit(requestedUnit)) {", "        if (!(await mayReadUnit(requestedUnit))) {", 1),
  ("      if (!mayReadUnit(requestedUnit)) {", "      if (!(await mayReadUnit(requestedUnit))) {", 1),
 ],
 "ai-insights": [
  ('import { authorize, readJsonBody, EXECUTIVE_ROLES } from "../_shared/authz.ts";', 'import { readJsonBody } from "../_shared/authz.ts";\n' + ENT),
  ("await authorize(req, EXECUTIVE_ROLES)", "await requireCapability(req, 'university.advisor.use')"),
 ],
 "executive-advisor": [
  ('import { authorize, readJsonBody, sanitizeChatMessages, EXECUTIVE_ROLES } from "../_shared/authz.ts";', 'import { readJsonBody, sanitizeChatMessages } from "../_shared/authz.ts";\n' + ENT),
  ("await authorize(req, EXECUTIVE_ROLES)", "await requireCapability(req, 'university.advisor.use')"),
 ],
 "fetch-executive-summaries": [
  ('import { authorize, UNIVERSITY_WIDE_ROLES } from "../_shared/authz.ts";', ENT),
  ("await authorize(req, UNIVERSITY_WIDE_ROLES)", "await requireCapability(req, 'university.summaries.read')"),
 ],
 "refresh-status": [
  ('import { authorize } from "../_shared/authz.ts";', ENT),
  ("await authorize(req, ['admin'])", "await requireCapability(req, 'platform.sync.monitor')"),
 ],
 "monthly-refresh": [
  ("""      const { data: isAdmin } = await userClient.rpc('has_role', {
        _user_id: userData.user.id, _role: 'admin',
      });""", """      const { data: isAdmin } = await userClient.rpc('access_can', {
        _user: userData.user.id, _capability: 'platform.sync.start',
      });"""),
 ],
 "healthcare-advisor": [
  ("""    const { data: canRead, error: roleErr } = await userClient.rpc("hc_can_read", {
      _user_id: userData.user.id,
    });""", """    const { data: canRead, error: roleErr } = await userClient.rpc("access_can", {
      _user: userData.user.id, _capability: "healthcare.advisor.use",
    });"""),
 ],
 "admin-reset-password": [
  ('import { authorize, corsHeaders, readJsonBody } from "../_shared/authz.ts";', 'import { corsHeaders, readJsonBody } from "../_shared/authz.ts";\n' + ENT),
  ('await authorize(req, ["admin"])', "await requireCapability(req, 'platform.accounts.manage')"),
 ],
 "change-password": [
  ('      service.from("user_roles").select("is_active").eq("user_id", user.id).limit(2),', '      service.rpc("access_account_usable", { _user: user.id }),'),
  ("if (!roles || roles.length !== 1 || roles[0].is_active !== true || !profile)", "if (roles !== true || !profile)"),
 ],
}

lines = []
for name, edits in EDITS.items():
    src = source(name); text = src.read_text()
    for e in edits:
        text = swap(text, e[0], e[1], e[2] if len(e) > 2 else 1, name)
    for leftover in ("authorize(", "EXECUTIVE_ROLES", "UNIVERSITY_WIDE_ROLES", "UNIVERSITY_ROLES") + (("userRole", "userUnit") if name == "get-snapshot" else ()):
        if leftover in text: sys.exit(f"{name}: {leftover} is still referenced after the edits")
    header = "// Phase 2 cut-over copy (NOT deployed): identical to its source except that the access check asks for a capability.\n// Generated by security/phase2/cutover/derive.py - do not edit by hand.\n"
    out = OUT / name / "index.ts"; out.parent.mkdir(parents=True, exist_ok=True); out.write_text(header + text)
    lines.append(f"{hashlib.sha256(src.read_bytes()).hexdigest()}  {src.relative_to(ROOT)}")
(ROOT / "security/phase2/cutover/BASE_SHA256.txt").write_text("\n".join(lines) + "\n")
print(f"derived {len(EDITS)} functions")

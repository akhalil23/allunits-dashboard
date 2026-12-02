// Credential-safeguard tests. Run only against the local isolated stacks built by setup.sh, with a
// REAL sign-in service:
//   before = the project as deployed (Step A), sign-in service with default password rules
//   after  = credential safeguards laid over it, sign-in service with the proposed password rules
//   mixOldFnNewDb / mixNewFnOldDb = states met while deploying or rolling back
import { assert, assertEquals, assertNotEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { passwordProblems, generateTemporaryPassword } from "../../../security/phase1/candidate-credentials/supabase/functions/_shared/password-policy.ts";

const STACK = { before: 55551, after: 55552, mixOldFnNewDb: 55553, mixNewFnOldDb: 55554 } as const;
type Stack = keyof typeof STACK;
const base = (s: Stack) => `http://127.0.0.1:${STACK[s]}`;
const OUT: string[] = [];
const rec = (...cols: (string | number | boolean | null)[]) => OUT.push(cols.join("|"));

const USERS: Record<string, { email: string; role: string | null }> = {
  t_admin: { email: "t_admin.person@example.org", role: "admin" },
  t_viewer: { email: "t_viewer@spdashboard.lau", role: "university_viewer" },
  t_board: { email: "t_board@sp-dashboard.internal", role: "board_member" },
  t_pillar: { email: "t_pillar@sp-dashboard.internal", role: "pillar_champion" },
  t_unit_gsr: { email: "t_unit_gsr@spdashboard.lau", role: "unit_user" },
  t_unit_son: { email: "t_unit_son@spdashboard.lau", role: "unit_user" },
  t_hc_admin: { email: "t_hc_admin@sp-dashboard.internal", role: "healthcare_admin" },
  t_hc_exec: { email: "t_hc_exec@sp-dashboard.internal", role: "healthcare_executive" },
  t_hc_viewer: { email: "t_hc_viewer@sp-dashboard.internal", role: "healthcare_viewer" },
  t_inactive: { email: "t_inactive@spdashboard.lau", role: "unit_user" },
  t_inactive_admin: { email: "t_inactive_admin@spdashboard.lau", role: "admin" },
  t_norole: { email: "t_norole@spdashboard.lau", role: null },
  t_nounit: { email: "t_nounit@spdashboard.lau", role: "unit_user" },
  t_tworoles: { email: "t_tworoles@spdashboard.lau", role: "unit_user" },
};
const NAMES = Object.keys(USERS);
// Three accounts reproduce the production weakness: the password is the username.
const PREDICTABLE = ["t_unit_son", "t_board", "t_pillar"];
const pw = (n: string) => (PREDICTABLE.includes(n) ? n : `Pw-${n}-1!`);

const keys: Record<string, { anon: string; service: string }> = {};
const ids: Record<string, string> = {};
type Sess = { access_token: string; refresh_token: string };

async function signIn(s: Stack, name: string, password = pw(name), extra: Record<string, string> = {}) {
  const r = await fetch(`${base(s)}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: keys[s].anon, ...extra },
    body: JSON.stringify({ email: USERS[name]?.email ?? name, password }),
  });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body, code: body?.error_code ?? body?.code ?? null };
}
async function session(s: Stack, name: string, password = pw(name)): Promise<Sess> {
  const g = await signIn(s, name, password);
  assertEquals(g.status, 200, `sign-in ${name} on ${s}: ${JSON.stringify(g.body).slice(0, 160)}`);
  ids[name] = g.body.user.id;
  return g.body;
}
async function prepare(s: Stack) {
  if (!keys[s]) keys[s] = await (await fetch(`${base(s)}/test/keys`)).json();
}
async function fn(s: Stack, name: string, token: string | null, body: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: keys[s].anon };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base(s)}/functions/v1/${name}`, { method: "POST", headers, body: JSON.stringify(body ?? {}) });
  const text = await r.text();
  let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { status: r.status, text, json };
}
async function rest(s: Stack, method: string, path: string, token: string | null, body?: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: keys[s].anon, Prefer: "return=representation" };
  headers.Authorization = `Bearer ${token ?? keys[s].anon}`;
  const r = await fetch(`${base(s)}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { status: r.status, json, text };
}
const svc = (s: Stack, fnName: string, args: unknown) => rest(s, "POST", `rpc/${fnName}`, keys[s].service, args);
async function directPassword(s: Stack, token: string, password: string) {
  const r = await fetch(`${base(s)}/auth/v1/user`, {
    method: "PUT", headers: { "Content-Type": "application/json", apikey: keys[s].anon, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ password }),
  });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, code: body?.error_code ?? null, body };
}
async function refresh(s: Stack, refresh_token: string) {
  const r = await fetch(`${base(s)}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: keys[s].anon }, body: JSON.stringify({ refresh_token }),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const denied = (status: number) => status === 401 || status === 403;
async function sha(text: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

// ── What a signed-in account can reach: backend functions and direct data requests ─────────────
const chat = { messages: [{ role: "user", content: "hello" }] };
const FN_PROBES: { id: string; fn: string; body: unknown; hashBody?: boolean }[] = [
  { id: "freshness label", fn: "get-snapshot", body: { kind: "publication" }, hashBody: true },
  { id: "unit GSR", fn: "get-snapshot", body: { kind: "unit", unitId: "GSR" }, hashBody: true },
  { id: "unit SON", fn: "get-snapshot", body: { kind: "unit", unitId: "SON" }, hashBody: true },
  { id: "all units", fn: "get-snapshot", body: { kind: "all-units" }, hashBody: true },
  { id: "budget", fn: "get-snapshot", body: { kind: "budget" }, hashBody: true },
  { id: "AI insights", fn: "ai-insights", body: { summary: { totalItems: 1 } } },
  { id: "executive advisor", fn: "executive-advisor", body: { ...chat, dashboardContext: { filters: {} } } },
  { id: "executive summaries", fn: "fetch-executive-summaries", body: {} },
  { id: "healthcare advisor", fn: "healthcare-advisor", body: { ...chat, healthcareContext: { scope: {} } } },
  { id: "source fetcher unit", fn: "fetch-gsr-data", body: { unitId: "GSR" } },
  { id: "source fetcher budget", fn: "fetch-budget-data", body: {} },
  { id: "sync status", fn: "refresh-status", body: {} },
  { id: "account administration", fn: "admin-reset-password", body: { action: "list_users" } },
];
// Tables behind a role rule. A locked account must get no row from any of them.
const ROLE_TABLES = ["reports", "strategic_snapshots", "user_session_snapshots", "contact_requests", "hc_goals", "hc_periods",
  "hc_actions", "hc_action_steps", "monthly_snapshot_publications", "monthly_unit_snapshots", "monthly_budget_snapshots",
  "monthly_refresh_state", "monthly_refresh_attempts", "snapshot_unit_registry", "internal_job_tokens"];
// Own-account rows: stay readable so the app can show the "set your password" screen.
const SELF_TABLES = ["profiles", "user_roles"];

async function reach(s: Stack, token: string | null) {
  const out: Record<string, string> = {};
  for (const p of FN_PROBES) {
    const r = await fn(s, p.fn, token, p.body);
    out[`fn:${p.id}`] = `${r.status}${p.hashBody ? ":" + await sha(r.text) : ""}`;
  }
  for (const t of [...ROLE_TABLES, ...SELF_TABLES]) {
    const r = await rest(s, "GET", `${t}?select=*`, token);
    out[`db:${t}`] = `${r.status}:${Array.isArray(r.json) ? r.json.length : "x"}:${await sha(r.text)}`;
  }
  return out;
}
const rowsOf = (v: string) => v.split(":")[1];
/** True when nothing behind a role rule is reachable. */
function lockedOut(r: Record<string, string>, label: string) {
  for (const [k, v] of Object.entries(r)) {
    if (k.startsWith("fn:")) assert(denied(Number(v.split(":")[0])), `${label}: ${k} answered ${v}`);
    else if (!SELF_TABLES.includes(k.slice(3))) assert(v.startsWith("401") || v.startsWith("403") || rowsOf(v) === "0", `${label}: ${k} returned rows (${v})`);
  }
}

const UNRELATED = ["hc_goals", "hc_periods", "hc_actions", "hc_action_steps", "hc_kpis", "hc_quarterly_updates", "hc_budget_years", "hc_config",
  "hc_import_batches", "hc_validation_issues", "monthly_snapshot_publications", "monthly_unit_snapshots", "monthly_budget_snapshots",
  "monthly_refresh_state", "monthly_refresh_attempts", "snapshot_unit_registry", "reports", "strategic_snapshots", "profiles", "user_roles", "contact_requests"];
async function tableHashes(s: Stack) {
  const out: Record<string, string> = {};
  for (const t of UNRELATED) out[t] = (await svc(s, "zz_table_md5", { p_table: t })).text;
  return out;
}
let unrelatedAtStart: Record<string, string> = {};

const STRONG = (n: string, i = 1) => `Cedar!Harbour-${i}7#${n.length}q`;

// ═════════════════════════════════════════════════════════════════════════════════════════════
Deno.test("00 environment: real sign-in service, both stacks answer, no outbound request", async () => {
  for (const s of Object.keys(STACK) as Stack[]) {
    await prepare(s);
    const h = await (await fetch(`${base(s)}/health`)).json();
    assertEquals(Object.keys(h.loadErrors).length, 0, `${s} load errors ${JSON.stringify(h.loadErrors)}`);
  }
  const settings = await (await fetch(`${base("after")}/auth/v1/settings`, { headers: { apikey: keys.after.anon } })).json();
  assertEquals(settings.disable_signup, true); assertEquals(settings.external.email, true);
  unrelatedAtStart = await tableHashes("after");
  assertEquals(unrelatedAtStart, await tableHashes("before"), "both databases start with identical unrelated data");
});

Deno.test("01 password rules (backend copy): weak passwords refused, generated passwords accepted", () => {
  const ctx = { username: "t_unit_son", displayName: "Nadia Haddad" };
  const refuse: [string, string][] = [
    ["t_unit_son", "equal to the username"], ["abc123", "short"], ["alllowercase12345!", "no uppercase"], ["ALLUPPERCASE12345!", "no lowercase"],
    ["NoDigitsAtAll!!xx", "no digit"], ["NoSymbol12345678", "no symbol"], ["T_Unit_Son!2026xx", "contains the username"],
    ["Nadia#2026-secret", "contains the name"], ["Password!2026-xyz", "common word"], ["Aaaa!1bbbbbbbbbb", "repeated character"],
    [" Cedar!Harbour-17 ", "surrounding spaces"], ["Aa1!" + "x".repeat(70), "longer than the hash keeps"],
  ];
  for (const [p, why] of refuse) { const pr = passwordProblems(p, ctx); rec("RULE", why, pr.length > 0 ? "refused" : "ACCEPTED"); assert(pr.length > 0, `${why} should be refused`); }
  assert(passwordProblems("Cedar!Harbour-17", { ...ctx, current: "Cedar!Harbour-17" }).length > 0, "same as current refused");
  assertEquals(passwordProblems("Cedar!Harbour-17", { ...ctx, current: "t_unit_son" }), []);
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) { const g = generateTemporaryPassword(); assertEquals(g.length, 20); assertEquals(passwordProblems(g, ctx), []); seen.add(g); }
  assertEquals(seen.size, 500, "generated passwords do not repeat");
});

Deno.test("02 native controls, as deployed today: the sign-in service accepts a weak password set directly (gap reproduced)", async () => {
  const s = await session("before", "t_norole");
  const weak = await directPassword("before", s.access_token, "abc123");
  rec("NATIVE", "before", "direct change to 'abc123'", weak.status);
  assertEquals(weak.status, 200, "gap: 6-character password accepted by default rules");
  const s2 = await session("before", "t_norole", "abc123");
  const same = await directPassword("before", s2.access_token, "t_norole");
  rec("NATIVE", "before", "direct change to the username", same.status);
  assertEquals(same.status, 200, "gap: password equal to the username accepted");
});

Deno.test("03 native controls, proposed: the sign-in service itself refuses weak passwords set directly", async () => {
  const s = await session("after", "t_norole");
  for (const p of ["abc123", "t_norole", "alllowercase12345", "NoSymbol12345678", "nouppercase-12345!", "SHORT-1a!"]) {
    const r = await directPassword("after", s.access_token, p);
    rec("NATIVE", "after", `direct change refused (${p.length} chars)`, r.status, r.code);
    assertEquals(r.status, 422, `'${p}' should be refused natively`); assertEquals(r.code, "weak_password");
  }
  const ok = await directPassword("after", s.access_token, STRONG("t_norole"));
  assertEquals(ok.status, 200);
  // Existing weak passwords keep working for sign-in: native rules apply only when a password is set.
  assertEquals((await signIn("after", "t_unit_son")).status, 200, "existing predictable password still signs in until rotated");
});

Deno.test("04 sign-up closed; unknown account and wrong password get the same answer from the sign-in service", async () => {
  for (const s of ["before", "after"] as Stack[]) {
    const su = await fetch(`${base(s)}/auth/v1/signup`, { method: "POST", headers: { "Content-Type": "application/json", apikey: keys[s].anon }, body: JSON.stringify({ email: "new.person@example.org", password: STRONG("x") }) });
    const sub = await su.json().catch(() => ({}));
    rec("NATIVE", s, "sign-up", su.status, sub.error_code ?? "");
    assert(su.status >= 400, "sign-up refused");
    const unknown = await signIn(s, "nobody@spdashboard.lau", "whatever-1A!");
    const wrong = await signIn(s, "t_admin", "whatever-1A!");
    rec("NATIVE", s, "unknown account vs wrong password", `${unknown.status}/${unknown.code}`, `${wrong.status}/${wrong.code}`);
    assertEquals([unknown.status, unknown.code, JSON.stringify(unknown.body)], [wrong.status, wrong.code, JSON.stringify(wrong.body)]);
    // Known open point (Step B, deferred): the public username lookup still tells whether a username exists.
    const known = await rest(s, "POST", "rpc/get_auth_email_by_username", null, { _username: "t_admin" });
    const none = await rest(s, "POST", "rpc/get_auth_email_by_username", null, { _username: "nobody" });
    rec("OPEN-POINT", s, "public username lookup distinguishes known from unknown", known.text !== none.text);
    assertNotEquals(known.text, none.text, "documented: username enumeration through the lookup remains until Step B");
  }
});

Deno.test("05 sign-in service on an administrator password change: sessions end, but an issued token still reads data directly today", async () => {
  const s = await session("before", "t_hc_viewer");
  assertEquals((await rest("before", "GET", "hc_goals?select=code", s.access_token)).json.length, 1);
  const upd = await fetch(`${base("before")}/auth/v1/admin/users/${ids.t_hc_viewer}`, {
    method: "PUT", headers: { "Content-Type": "application/json", apikey: keys.before.anon, Authorization: `Bearer ${keys.before.service}` },
    body: JSON.stringify({ password: STRONG("t_hc_viewer") }),
  });
  assertEquals(upd.status, 200);
  const sessions = (await svc("before", "zz_sessions", { p_user: ids.t_hc_viewer })).json;
  const ref = await refresh("before", s.refresh_token);
  const viaFunction = await fn("before", "healthcare-advisor", s.access_token, { ...chat, healthcareContext: { scope: {} } });
  const direct = await rest("before", "GET", "hc_goals?select=code", s.access_token);
  rec("NATIVE", "before", "after admin password change: sessions left", sessions);
  rec("NATIVE", "before", "after admin password change: refresh", ref.status);
  rec("NATIVE", "before", "after admin password change: backend function with old token", viaFunction.status);
  rec("GAP", "before", "after admin password change: direct data request with old token returns rows", direct.json?.length ?? direct.status);
  assertEquals(sessions, 0, "the sign-in service ends every session"); assert(ref.status >= 400, "old session cannot be renewed");
  assert(denied(viaFunction.status), "backend functions refuse the old token");
  assertEquals(direct.json.length, 1, "gap reproduced: the old token still reads data directly until it expires (up to 1 hour)");
});

let baseline: Record<string, Record<string, string>> = {};
Deno.test("10 accounts that were not rotated: access is identical before and after the safeguards", async () => {
  let checks = 0;
  for (const n of NAMES.filter((x) => x !== "t_norole" && x !== "t_hc_viewer")) {
    const b = await reach("before", (await session("before", n)).access_token);
    const a = await reach("after", (await session("after", n)).access_token);
    baseline[n] = a;
    for (const k of Object.keys(b)) {
      checks++;
      // The account list gains two credential columns in the candidate: compare its status only.
      const same = k === "fn:account administration" ? b[k].split(":")[0] === a[k].split(":")[0] : b[k] === a[k];
      rec("EQUIV", n, k, b[k], a[k], same ? "same" : "DIFFERENT");
      assert(same, `${n} ${k}: before ${b[k]} after ${a[k]}`);
    }
  }
  const anonB = await reach("before", null), anonA = await reach("after", null);
  assertEquals(anonA, anonB, "visitors: identical"); checks += Object.keys(anonA).length;
  rec("SUMMARY", "equivalence for untouched accounts", checks, 0);
});

Deno.test("11 only an administrator can issue a temporary password; a typed password is never accepted", async () => {
  const admin = await session("after", "t_admin");
  const target = ids.t_unit_gsr;
  for (const n of NAMES.filter((x) => x !== "t_admin" && x !== "t_norole" && x !== "t_hc_viewer")) {
    const t = (await session("after", n)).access_token;
    for (const body of [{ action: "reset_password", user_id: target }, { action: "reset_password", user_id: ids[n] }, { action: "revoke_sessions", user_id: target }, { action: "create_user", username: "x_new", role: "admin" }]) {
      const r = await fn("after", "admin-reset-password", t, body);
      rec("ADMIN-ONLY", n, body.action, r.status); assert(denied(r.status), `${n} ${body.action} → ${r.status}`);
    }
  }
  for (const t of [null, keys.after.anon, "garbage"]) assert(denied((await fn("after", "admin-reset-password", t, { action: "reset_password", user_id: target })).status));
  const typed = await fn("after", "admin-reset-password", admin.access_token, { action: "reset_password", user_id: target, password: "Typed-By-Admin-1!" });
  assertEquals(typed.status, 400, "typed password refused");
  const self = await fn("after", "admin-reset-password", admin.access_token, { action: "reset_password", user_id: ids.t_admin });
  assertEquals(self.status, 400, "an administrator cannot lock their own account this way");
  const bad = await fn("after", "admin-reset-password", admin.access_token, { action: "reset_password", user_id: "not-an-id" });
  assertEquals(bad.status, 400);
  const typedCreate = await fn("after", "admin-reset-password", admin.access_token, { action: "create_user", username: "x_typed", role: "university_viewer", password: "Typed-By-Admin-1!" });
  assertEquals(typedCreate.status, 400);
  assertEquals((await session("after", "t_unit_gsr")).access_token.length > 20, true, "the target account was not touched by the refused attempts");
  assertEquals((await svc("after", "credential_state", { _user_id: target, _session_id: null })).json, "ok");
});

async function rotationFlow(name: string) {
  const s: Stack = "after";
  const admin = await session(s, "t_admin");
  const old = await session(s, name);
  const before = baseline[name] ?? await reach(s, old.access_token);
  const r = await fn(s, "admin-reset-password", admin.access_token, { action: "reset_password", user_id: ids[name], reason: "rotation test" });
  assertEquals(r.status, 200, r.text);
  const temp: string = r.json.temporary_password;
  assert(temp.length >= 20 && passwordProblems(temp).length === 0, "temporary password is generated and strong");
  const days = (new Date(r.json.expires_at).getTime() - Date.now()) / 86_400_000;
  assert(days > 6.9 && days < 7.1, "temporary password is valid for 7 days");
  rec("ROTATE", name, "temporary password issued", r.status);

  // The old password and every earlier session stop working at once, including direct data requests.
  assert((await signIn(s, name)).status >= 400, "old password no longer signs in");
  assert((await refresh(s, old.refresh_token)).status >= 400, "old session cannot be renewed");
  lockedOut(await reach(s, old.access_token), `${name} old token`);
  rec("ROTATE", name, "old password, old session and old token refused everywhere", "ok");

  // Signing in with the temporary password opens nothing except the own account rows.
  const t = await session(s, name, temp);
  const withTemp = await reach(s, t.access_token);
  lockedOut(withTemp, `${name} temporary token`);
  for (const p of FN_PROBES) {
    const x = await fn(s, p.fn, t.access_token, p.body);
    if (!["healthcare-advisor", "fetch-gsr-data", "fetch-budget-data"].includes(p.fn) && x.status === 403 && x.json?.code) assertEquals(x.json.code, "password_change_required");
  }
  const own = await rest(s, "GET", "account_credentials?select=*", t.access_token);
  assertEquals(own.json.length, 1); assertEquals(own.json[0].must_change_password, true);
  const ins = await rest(s, "POST", "user_session_snapshots", t.access_token, { user_id: ids[name], academic_year: "2026-2027", term: "mid_year", reporting_cycle: "c", label: "x" });
  assert(ins.status >= 400, `locked account cannot write: ${ins.status}`);
  for (const [m, path, body] of [["PATCH", `account_credentials?user_id=eq.${ids[name]}`, { must_change_password: false }], ["DELETE", `account_credentials?user_id=eq.${ids[name]}`, undefined],
    ["POST", "account_credentials", { user_id: ids[name] }], ["POST", "rpc/credential_mark_changed", { _user_id: ids[name] }], ["POST", "rpc/credential_state", { _user_id: ids[name], _session_id: null }]] as [string, string, unknown][]) {
    const w = await rest(s, m, path, t.access_token, body);
    assert(w.status >= 400, `${name} cannot ${m} ${path}: ${w.status}`);
  }
  assertEquals((await rest(s, "GET", "account_credentials?select=*", t.access_token)).json[0].must_change_password, true);
  rec("ROTATE", name, "temporary sign-in opens no function and no data; own state cannot be edited", "ok");

  // Bypass attempt: set a password straight at the sign-in service, skipping the app.
  assertEquals((await directPassword(s, t.access_token, name)).status, 422, "weak direct change refused natively");
  const side = STRONG(name, 9);
  const direct = await directPassword(s, t.access_token, side);
  assertEquals(direct.status, 200);
  lockedOut(await reach(s, t.access_token), `${name} after direct change, same token`);
  const t2 = await session(s, name, side);
  lockedOut(await reach(s, t2.access_token), `${name} after direct change, fresh sign-in`);
  rec("ROTATE", name, "password set directly at the sign-in service does not unlock the account", "ok");

  // The change-password path: everything is checked on the server.
  const cp = (token: string | null, body: unknown) => fn(s, "change-password", token, body);
  assert(denied((await cp(null, { current_password: side, new_password: STRONG(name, 2) })).status));
  assert(denied((await cp(keys[s].anon, { current_password: side, new_password: STRONG(name, 2) })).status));
  assertEquals((await cp(t2.access_token, { new_password: STRONG(name, 2) })).status, 400);
  assertEquals((await cp(t2.access_token, { current_password: side, new_password: STRONG(name, 2), must_change_password: false })).status, 400, "unknown fields refused");
  for (const weak of ["abc123", name, "alllowercase12345!", "NoSymbol12345678", `${name.toUpperCase()}!2026xx`, "Password!2026-xyz", side]) {
    const w = await cp(t2.access_token, { current_password: side, new_password: weak });
    assertEquals(w.status, 400, `weak '${weak}' → ${w.status}`); assertEquals(w.json.code, "weak_password");
  }
  const wrong = await cp(t2.access_token, { current_password: "Not-The-Password-1!", new_password: STRONG(name, 2) });
  assertEquals(wrong.status, 400); assertEquals(wrong.json.code, "current_password_incorrect");
  lockedOut(await reach(s, t2.access_token), `${name} after refused changes`);
  const final = STRONG(name, 2);
  const done = await cp(t2.access_token, { current_password: side, new_password: final });
  assertEquals(done.status, 200, done.text);
  rec("ROTATE", name, "weak, wrong-current and malformed changes refused; valid change accepted", "ok");

  // After the change: earlier sessions are gone, the new password works, access is exactly what it was.
  lockedOut(await reach(s, t2.access_token), `${name} token from before the change`);
  assert((await signIn(s, name, side)).status >= 400); assert((await signIn(s, name, temp)).status >= 400);
  const fresh = await session(s, name, final);
  assertEquals((fresh as any).user.user_metadata.password_changed, true, "the own-password marker is set");
  const after = await reach(s, fresh.access_token);
  for (const k of Object.keys(before)) assertEquals(after[k], before[k], `${name} ${k} after rotation`);
  const state = await rest(s, "GET", `account_credentials?user_id=eq.${ids[name]}&select=*`, admin.access_token);
  assertEquals(state.json[0].must_change_password, false); assert(state.json[0].password_set_at);
  const ev = await rest(s, "GET", `credential_events?user_id=eq.${ids[name]}&select=event,actor_id&order=created_at`, admin.access_token);
  const events = ev.json.map((e: any) => e.event);
  assert(events.includes("temporary_password_issued") && events.includes("password_changed"), `log: ${events}`);
  assertEquals(ev.json.find((e: any) => e.event === "temporary_password_issued").actor_id, ids.t_admin);
  rec("ROTATE", name, "new password restores exactly the previous access; log complete", Object.keys(before).length);
}
for (const n of ["t_unit_son", "t_board", "t_pillar", "t_viewer", "t_hc_exec", "t_hc_admin"]) {
  Deno.test(`12 rotation end to end: ${n} (${USERS[n].role})`, () => rotationFlow(n));
}

Deno.test("13 an expired temporary password cannot be used to set a password; a new one must be issued", async () => {
  const s: Stack = "after"; const admin = await session(s, "t_admin");
  // t_hc_viewer's password was changed directly in the database of the "before" stack only; here it is untouched.
  const before = await reach(s, (await session(s, "t_hc_viewer")).access_token);
  const r = await fn(s, "admin-reset-password", admin.access_token, { action: "reset_password", user_id: ids.t_hc_viewer, valid_days: 1 });
  assertEquals(r.status, 200);
  await svc(s, "zz_expire_temporary", { p_user: ids.t_hc_viewer });
  const t = await session(s, "t_hc_viewer", r.json.temporary_password);
  lockedOut(await reach(s, t.access_token), "expired temporary");
  const cp = await fn(s, "change-password", t.access_token, { current_password: r.json.temporary_password, new_password: STRONG("t_hc_viewer", 3) });
  assertEquals(cp.status, 403); assertEquals(cp.json.code, "temporary_password_expired");
  const again = await fn(s, "admin-reset-password", admin.access_token, { action: "reset_password", user_id: ids.t_hc_viewer });
  assertEquals(again.status, 200);
  const t2 = await session(s, "t_hc_viewer", again.json.temporary_password);
  assertEquals((await fn(s, "change-password", t2.access_token, { current_password: again.json.temporary_password, new_password: STRONG("t_hc_viewer", 3) })).status, 200);
  const after = await reach(s, (await session(s, "t_hc_viewer", STRONG("t_hc_viewer", 3))).access_token);
  assertEquals(after, before);
  rec("EXPIRY", "expired temporary password refused, reissue works, access restored", "ok");
});

Deno.test("14 ending sessions without changing the password: every open session is refused, a new sign-in works", async () => {
  const s: Stack = "after"; const admin = await session(s, "t_admin");
  const a = await session(s, "t_unit_gsr"), b = await session(s, "t_unit_gsr");
  const before = await reach(s, a.access_token);
  assertEquals((await fn(s, "admin-reset-password", admin.access_token, { action: "revoke_sessions", user_id: ids.t_unit_gsr, reason: "test" })).status, 200);
  lockedOut(await reach(s, a.access_token), "revoked session a"); lockedOut(await reach(s, b.access_token), "revoked session b");
  const x = await fn(s, "get-snapshot", a.access_token, { kind: "publication" });
  assertEquals(x.status, 401); assertEquals(x.json.code, "session_revoked");
  // The sign-in service still renews the old session, but the renewed token belongs to the same session and stays refused.
  const ren = await refresh(s, b.refresh_token);
  rec("REVOKE", "old session renewal at the sign-in service", ren.status);
  if (ren.status === 200) lockedOut(await reach(s, ren.body.access_token), "renewed token of a revoked session");
  const fresh = await reach(s, (await session(s, "t_unit_gsr")).access_token);
  assertEquals(fresh, before);
  rec("REVOKE", "all open sessions refused, renewed token refused, new sign-in identical", "ok");
});

Deno.test("15 repeated wrong current passwords are throttled per account", async () => {
  const s: Stack = "after"; const t = await session(s, "t_nounit");
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) statuses.push((await fn(s, "change-password", t.access_token, { current_password: `Wrong-Guess-${i}!aB`, new_password: STRONG("t_nounit", 4) })).status);
  rec("THROTTLE", "change-password wrong-current statuses", statuses.join(","));
  assertEquals(statuses.slice(0, 5), [400, 400, 400, 400, 400]); assertEquals(statuses.slice(5), [429, 429]);
  const right = await fn(s, "change-password", t.access_token, { current_password: pw("t_nounit"), new_password: STRONG("t_nounit", 4) });
  assertEquals(right.status, 429, "even the right password waits out the window");
  assertEquals((await signIn(s, "t_nounit")).status, 200, "the account's password is unchanged");
});

Deno.test("16 credential records cannot be read or changed from a browser; privileged functions are closed", async () => {
  const s: Stack = "after";
  const who: [string, string | null][] = [["visitor", null], ["t_unit_gsr", (await session(s, "t_unit_gsr")).access_token], ["t_board", (await session(s, "t_board", STRONG("t_board", 2))).access_token],
    ["t_hc_admin", (await session(s, "t_hc_admin", STRONG("t_hc_admin", 2))).access_token], ["t_inactive_admin", (await session(s, "t_inactive_admin")).access_token], ["t_tworoles", (await session(s, "t_tworoles")).access_token]];
  const victim = ids.t_viewer;
  let checks = 0;
  for (const [label, token] of who) {
    const writes: [string, string, unknown][] = [
      ["POST", "account_credentials", { user_id: victim, must_change_password: true }], ["PATCH", `account_credentials?user_id=eq.${victim}`, { must_change_password: true }],
      ["DELETE", `account_credentials?user_id=eq.${victim}`, undefined], ["POST", "credential_events", { user_id: victim, event: "password_changed" }],
      ["PATCH", `credential_events?user_id=eq.${victim}`, { event: "sessions_revoked" }], ["DELETE", `credential_events?user_id=eq.${victim}`, undefined],
      ["POST", "rpc/credential_mark_rotated", { _user_id: victim, _actor_id: ids.t_admin, _expires_at: new Date(Date.now() + 86_400_000).toISOString(), _reason: "x" }],
      ["POST", "rpc/credential_mark_changed", { _user_id: victim }], ["POST", "rpc/credential_mark_sessions_revoked", { _user_id: victim, _actor_id: ids.t_admin, _reason: "x" }],
      ["POST", "rpc/credential_note_refused", { _user_id: victim, _why: "x" }], ["POST", "rpc/credential_recent_refusals", { _user_id: victim }],
      ["POST", "rpc/credential_state", { _user_id: victim, _session_id: null }], ["POST", "rpc/credential_hygiene_counts", {}],
    ];
    for (const [m, path, body] of writes) {
      const r = await rest(s, m, path, token, body); checks++;
      rec("CLOSED", label, `${m} ${path.split("?")[0]}`, r.status);
      assert(r.status >= 400 || (Array.isArray(r.json) && r.json.length === 0), `${label} ${m} ${path} → ${r.status} ${r.text.slice(0, 80)}`);
    }
    const seeStates = await rest(s, "GET", "account_credentials?select=user_id", token);
    const seeLog = await rest(s, "GET", "credential_events?select=id", token);
    assert(!Array.isArray(seeStates.json) || seeStates.json.every((x: any) => token && x.user_id !== victim), `${label} cannot read another account's state`);
    assert(!Array.isArray(seeLog.json) || seeLog.json.length === 0, `${label} cannot read the credential log`);
  }
  const state = await rest(s, "GET", `account_credentials?user_id=eq.${victim}&select=*`, keys[s].service);
  assertEquals(state.json[0].must_change_password, false, "the victim's state is unchanged");
  // Even with the service key, the state and the log can only change through the functions (no direct write privilege).
  assert((await rest(s, "PATCH", `account_credentials?user_id=eq.${victim}`, keys[s].service, { must_change_password: true })).status >= 400);
  assert((await rest(s, "DELETE", `credential_events?user_id=eq.${victim}`, keys[s].service)).status >= 400);
  // The functions themselves refuse a non-administrator actor and self-issue.
  assert((await svc(s, "credential_mark_rotated", { _user_id: victim, _actor_id: ids.t_unit_gsr, _expires_at: new Date(Date.now() + 86_400_000).toISOString(), _reason: "x" })).status >= 400);
  assert((await svc(s, "credential_mark_rotated", { _user_id: ids.t_admin, _actor_id: ids.t_admin, _expires_at: new Date(Date.now() + 86_400_000).toISOString(), _reason: "x" })).status >= 400);
  assert((await svc(s, "credential_mark_rotated", { _user_id: victim, _actor_id: ids.t_admin, _expires_at: new Date(Date.now() + 40 * 86_400_000).toISOString(), _reason: "x" })).status >= 400);
  rec("SUMMARY", "browser writes and privileged calls refused", checks, 0);
});

Deno.test("17 verification counts for administrators: no usernames, no password material", async () => {
  const s: Stack = "after"; const admin = await session(s, "t_admin");
  const r = await rest(s, "POST", "rpc/credential_hygiene_counts", admin.access_token, {});
  assertEquals(r.status, 200, r.text);
  rec("COUNTS", JSON.stringify(r.json));
  // The three predictable accounts were rotated above: none is left.
  for (const role of Object.keys(r.json)) assertEquals(r.json[role].password_equals_username, 0, `${role} still has a predictable password`);
  assert(!NAMES.some((n) => r.text.includes(n)) && !r.text.includes("$2a$") && !r.text.includes("@"), "no usernames, addresses or hashes in the answer");
  const b = await rest("before", "POST", "rpc/get_user_role", (await session("before", "t_admin")).access_token, { _user_id: ids.t_admin });
  assertEquals(b.status, 200);
});

Deno.test("18 deployment states: old functions with the new database lose no legitimate access; new functions need the new database", async () => {
  // Old functions + new database (state after the database step, before the functions step).
  for (const n of ["t_admin", "t_unit_gsr", "t_tworoles", "t_inactive"]) {
    const pwd = n === "t_unit_gsr" ? pw(n) : pw(n);
    const tok = (await session("mixOldFnNewDb", n, pwd)).access_token;
    const r = await reach("mixOldFnNewDb", tok);
    const ref = await reach("before", (await session("before", n)).access_token);
    for (const k of Object.keys(ref)) if (k !== "fn:account administration") assertEquals(r[k], ref[k], `mixed state ${n} ${k}`);
  }
  rec("MIXED", "old functions + new database: untouched accounts identical", "ok");
  // New functions + old database must not be reached: the role check cannot confirm the credential state and refuses.
  const tok = (await session("mixNewFnOldDb", "t_admin")).access_token;
  const r = await fn("mixNewFnOldDb", "get-snapshot", tok, { kind: "publication" });
  rec("MIXED", "new functions + old database: administrator freshness label", r.status);
  assertEquals(r.status, 403, "fails closed: this state is excluded by the deployment order (database first)");
});

Deno.test("19 rollback: removing the gate restores the Step A behaviour and keeps the credential history", async () => {
  const s: Stack = "after"; const admin = await session(s, "t_admin");
  const r = await fn(s, "admin-reset-password", admin.access_token, { action: "reset_password", user_id: ids.t_hc_exec });
  assertEquals(r.status, 200);
  const locked = await session(s, "t_hc_exec", r.json.temporary_password);
  lockedOut(await reach(s, locked.access_token), "locked before rollback");
  const eventsBefore = (await rest(s, "GET", "credential_events?select=id", keys[s].service)).json.length;
  const p = new Deno.Command("bash", { args: ["-c", `env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q -d cred_after -1 -f ${new URL("../../../security/phase1/candidate-credentials/database/04_rollback.sql", import.meta.url).pathname} && env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE psql -h 127.0.0.1 -p 55532 -U postgres -q -d cred_after -c "NOTIFY pgrst, 'reload schema'"`] });
  const out = await p.output(); assertEquals(out.code, 0, new TextDecoder().decode(out.stderr));
  // Database rolled back, functions still new (rollback order is app, functions, database; this is the last step).
  const direct = await rest(s, "GET", "hc_goals?select=code", locked.access_token);
  assertEquals(direct.json.length, 1, "after rollback the role rules answer as in Step A");
  assertEquals((await rest(s, "GET", "credential_events?select=id", keys[s].service)).json.length, eventsBefore, "credential history kept");
  assertEquals((await signIn(s, "t_hc_exec", r.json.temporary_password)).status, 200, "passwords are not touched by a rollback");
  rec("ROLLBACK", "gate removed, Step A behaviour, history kept", "ok");
  // Put the gate back so the suite can be re-run.
  const sqlFile = new URL("../../../security/phase1/candidate-credentials/database/04_credential_safeguards.sql", import.meta.url).pathname;
  const sql = await Deno.readTextFile(sqlFile);
  const hasRole = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.has_role"), sql.indexOf("-- 6."));
  const policy = sql.slice(sql.indexOf('CREATE POLICY "Credential gate for session snapshots"'), sql.indexOf('CREATE POLICY "Users can read own credential state"'));
  await Deno.writeTextFile("/tmp/cred/reapply_gate.sql", hasRole + policy);
  const back = new Deno.Command("bash", { args: ["-c", `env -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGPORT -u PGSSLMODE psql -h 127.0.0.1 -p 55532 -U postgres -v ON_ERROR_STOP=1 -q -d cred_after -1 -f /tmp/cred/reapply_gate.sql`] });
  assertEquals((await back.output()).code, 0);
});

Deno.test("20 unrelated data untouched: Healthcare, snapshot history, reports, roles and profiles are byte-identical", async () => {
  const end = await tableHashes("after");
  for (const t of UNRELATED) { rec("UNCHANGED", t, end[t] === unrelatedAtStart[t] ? "identical" : "CHANGED"); assertEquals(end[t], unrelatedAtStart[t], t); }
});

Deno.test("99 isolation: no backend made an outbound request that was not a stub; evidence written", async () => {
  for (const s of Object.keys(STACK) as Stack[]) {
    const h = await (await fetch(`${base(s)}/health`)).json();
    assertEquals(h.blocked, [], `${s} blocked outbound: ${h.blocked}`);
    rec("ISOLATION", s, "outbound hosts (stubbed)", Object.keys(h.outbound).join(",") || "none");
  }
  await Deno.mkdir("/tmp/cred/evidence", { recursive: true });
  await Deno.writeTextFile("/tmp/cred/evidence/credential_cases.psv", OUT.join("\n") + "\n");
});

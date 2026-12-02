// Integrated candidate tests: real isolated sign-in, capabilities deciding in the database rules, the
// backend functions, report files and access administration. Runs only against the local stacks built
// by setup.sh; every expected result comes from expected/*.json or from the project as deployed.
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { Client } from "https://deno.land/x/postgres@v0.19.3/mod.ts";

const STACK = { legacy: 55651, current: 55652, candidate: 55653, mix_new_functions_old_rules: 55654, mix_old_functions_new_rules: 55655 } as const;
type Stack = keyof typeof STACK;
const base = (s: Stack) => `http://127.0.0.1:${STACK[s]}`;
const HERE = new URL(".", import.meta.url).pathname;
const MATRIX = JSON.parse(await Deno.readTextFile(`${HERE}expected/function_matrix.json`));
const DEV = JSON.parse(await Deno.readTextFile(`${HERE}expected/deviations.json`));
const SECRET = await Deno.readTextFile("/tmp/integrated/jwt_secret");
const EV = "/tmp/integrated/evidence";
const OUT: string[] = [];
const rec = (...c: unknown[]) => OUT.push(c.join("|"));
const SUMMARY: Record<string, unknown> = {};

const EMAIL: Record<string, string> = {
  t_admin: "t_admin.person@example.org", t_viewer: "t_viewer@spdashboard.lau", t_board: "t_board@sp-dashboard.internal", t_pillar: "t_pillar@sp-dashboard.internal",
  t_unit_gsr: "t_unit_gsr@spdashboard.lau", t_unit_son: "t_unit_son@spdashboard.lau", t_hc_admin: "t_hc_admin@sp-dashboard.internal", t_hc_exec: "t_hc_exec@sp-dashboard.internal",
  t_hc_viewer: "t_hc_viewer@sp-dashboard.internal", t_inactive: "t_inactive@spdashboard.lau", t_inactive_admin: "t_inactive_admin@spdashboard.lau", t_norole: "t_norole@spdashboard.lau",
  t_nounit: "t_nounit@spdashboard.lau", t_tworoles: "t_tworoles@spdashboard.lau",
  t_fresh1: "t_fresh1@spdashboard.lau", t_fresh2: "t_fresh2@spdashboard.lau", t_fresh3: "t_fresh3@spdashboard.lau", t_fresh4: "t_fresh4@spdashboard.lau", t_fresh5: "t_fresh5@spdashboard.lau", t_bridge: "t_bridge@spdashboard.lau",
};
const WEAK = ["t_unit_son", "t_board", "t_pillar"];   // reproduce production: password equal to the username
const pw = (n: string) => (WEAK.includes(n) ? n : `Pw-${n}-1!`);
const ACCOUNTS: string[] = MATRIX.identities.accounts;
const SPECIAL: string[] = MATRIX.identities.refused_by_construction;
const EXTRA = ["t_fresh1", "t_fresh2", "t_fresh3", "t_fresh4", "t_fresh5", "t_bridge"];
const IRREGULAR = Object.keys(DEV.irregular_accounts);

const keys: Record<string, { anon: string; service: string }> = {};
const tokens: Record<string, Record<string, string | null>> = {};
const ids: Record<string, string> = {};
const enc = new TextEncoder();
const b64u = (b: Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signJwt(payload: Record<string, unknown>) {
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" })), body = b64u(enc.encode(JSON.stringify(payload)));
  return `${head}.${body}.${b64u(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${head}.${body}`))))}`;
}
let ipCounter = 0;
async function signIn(s: Stack, name: string, password = pw(name)) {
  const r = await fetch(`${base(s)}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: keys[s].anon, "X-Forwarded-For": `10.9.${(ipCounter >> 8) & 255}.${ipCounter++ & 255}` },
    body: JSON.stringify({ email: EMAIL[name] ?? name, password }),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function session(s: Stack, name: string, password = pw(name)) {
  const g = await signIn(s, name, password);
  assertEquals(g.status, 200, `sign-in ${name} on ${s}: ${JSON.stringify(g.body).slice(0, 160)}`);
  ids[name] = g.body.user.id;
  return g.body as { access_token: string; refresh_token: string; user: { id: string } };
}
async function prepare(s: Stack) {
  if (tokens[s]) return;
  keys[s] = await (await fetch(`${base(s)}/test/keys`)).json();
  const t: Record<string, string | null> = {};
  for (const n of [...ACCOUNTS, ...EXTRA]) t[n] = (await session(s, n)).access_token;
  t.no_credentials = null; t.public_key_only = keys[s].anon; t.garbage_token = "not-a-token";
  const good = t.t_admin!;
  t.wrong_signature = good.slice(0, good.lastIndexOf(".") + 1) + "AAAA" + good.slice(good.lastIndexOf(".") + 5);
  t.forged_unsigned = `${b64u(JSON.stringify({ alg: "none", typ: "JWT" }))}.${b64u(JSON.stringify({ sub: ids.t_admin, role: "authenticated", exp: 4102444800 }))}.`;
  const now = Math.floor(Date.now() / 1000);
  t.expired_token = await signJwt({ sub: ids.t_admin, email: EMAIL.t_admin, role: "authenticated", aud: "authenticated", session_id: crypto.randomUUID(), iat: now - 7200, exp: now - 3600 });
  const so = await session(s, "t_admin");
  await fetch(`${base(s)}/auth/v1/logout?scope=local`, { method: "POST", headers: { Authorization: `Bearer ${so.access_token}`, apikey: keys[s].anon } });
  t.signed_out_token = so.access_token;
  tokens[s] = t;
}
type Res = { status: number; text: string; json: any };
async function call(s: Stack, path: string, method: string, token: string | null, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const h: Record<string, string> = { "Content-Type": "application/json", apikey: keys[s].anon, ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base(s)}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { /* text */ }
  return { status: r.status, text, json };
}
const tok = (s: Stack, who: string | null) => (who === null ? null : who === "service" ? keys[s].service : who.includes(".") ? who : tokens[s][who] ?? null);
const fn = (s: Stack, name: string, who: string | null, body: unknown) => call(s, `/functions/v1/${name}`, "POST", tok(s, who), body ?? {});
const rest = (s: Stack, method: string, path: string, who: string | null, body?: unknown, prefer = "return=representation") =>
  call(s, `/rest/v1/${path}`, method, tok(s, who), body, { Prefer: prefer });
const rpc = (s: Stack, name: string, who: string | null, args: unknown = {}) => rest(s, "POST", `rpc/${name}`, who, args);
const admin = (who: string, body: Record<string, unknown>, s: Stack = "candidate") => fn(s, "access-admin", who, body);
const denied = (status: number) => status === 401 || status === 403;
const C: Stack = "candidate";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function sha(text: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)))).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const db = (database: string) => new Client({ hostname: "127.0.0.1", port: 55532, user: "postgres", database, tls: { enabled: false } });
async function q<T = Record<string, unknown>>(database: string, sql: string, args: unknown[] = []) {
  const c = db(database); await c.connect();
  try { return (await c.queryObject<T>(sql, args)).rows; } finally { await c.end(); }
}
const allowList = (c: any): string[] => (typeof c.allow === "string" ? MATRIX.groups[c.allow] : c.allow);

// ── 1. Environment ───────────────────────────────────────────────────────────
Deno.test("01 five isolated stacks answer, every function loaded, sign-in is the real service", async () => {
  for (const s of Object.keys(STACK) as Stack[]) {
    const h = await (await fetch(`${base(s)}/health`)).json();
    assertEquals(Object.keys(h.loadErrors).length, 0, `${s} load errors ${JSON.stringify(h.loadErrors)}`);
    await prepare(s);
    const settings = await call(s, "/auth/v1/settings", "GET", null);
    assertEquals(settings.status, 200); assertEquals(settings.json.disable_signup, true);
    rec("ENV", s, "functions", h.functions.length, "sign-in service", "real", "sign-up", "disabled");
  }
  assertEquals(MATRIX.cases.length * (ACCOUNTS.length + SPECIAL.length), 294);
});

// ── 2. The Phase 1 matrix, reconstructed ─────────────────────────────────────
async function runMatrix(s: Stack) {
  await prepare(s);
  const diffs: { case: string; identity: string; status: number; expected: string }[] = []; let checks = 0;
  const t0 = performance.now();
  for (const c of MATRIX.cases) {
    const allow = allowList(c);
    for (const who of [...ACCOUNTS, ...SPECIAL]) {
      const r = await fn(s, c.fn, who, c.body);
      const expectAllowed = allow.includes(who);
      const ok = expectAllowed ? (!denied(r.status) && (!c.ok200 || r.status === 200)) : denied(r.status);
      checks++;
      if (!ok) diffs.push({ case: c.id, identity: who, status: r.status, expected: expectAllowed ? "allow" : "refuse" });
      rec("FN", s, c.id, who, r.status, expectAllowed ? "allow" : "refuse", ok ? "as expected" : "DIFFERENT");
    }
  }
  const ms = Math.round(performance.now() - t0);
  rec("SUMMARY", s, "function matrix", "cases", checks, "different from expected", diffs.length, "ms", ms);
  SUMMARY[`matrix_${s}`] = { cases: checks, different: diffs.length, ms };
  return { checks, diffs };
}
Deno.test("02 matrix on the code before Phase 1 reproduces the reported gaps", async () => {
  const { checks, diffs } = await runMatrix("legacy");
  assertEquals(checks, 294);
  assert(diffs.length > 0 && diffs.every((d) => d.expected === "refuse"), "the old code only ever over-allows");
  SUMMARY.legacy_gaps = diffs.length;
  assertEquals(diffs.length, MATRIX.phase1_reference.gaps_before_step_a, "same number of gaps as recorded in Phase 1");
});
Deno.test("03 matrix on the project as deployed: 294 cases, none different", async () => {
  const { checks, diffs } = await runMatrix("current");
  assertEquals(checks, 294); assertEquals(diffs, []);
});
for (const s of ["candidate", "mix_new_functions_old_rules", "mix_old_functions_new_rules"] as Stack[]) {
  Deno.test(`04 matrix on ${s}: 294 cases, only the documented refusals differ`, async () => {
    const { checks, diffs } = await runMatrix(s);
    assertEquals(checks, 294);
    const allowed = (DEV.function_matrix[s] as any[]).map((d) => `${d.case}|${d.identity}|allow`).sort();
    assertEquals(diffs.map((d) => `${d.case}|${d.identity}|${d.expected}`).sort(), allowed);
    assert(diffs.every((d) => denied(d.status)), "a documented difference is always a refusal, never new access");
  });
}

// ── 3. Database rules: what each identity can read and change ─────────────────
const LEGACY_TABLES = ["contact_requests", "hc_action_steps", "hc_actions", "hc_budget_years", "hc_config", "hc_goals", "hc_import_batches", "hc_kpis", "hc_periods",
  "hc_quarterly_updates", "hc_validation_issues", "internal_job_tokens", "monthly_budget_snapshots", "monthly_refresh_attempts", "monthly_refresh_state",
  "monthly_snapshot_publications", "monthly_unit_snapshots", "profiles", "reports", "snapshot_unit_registry", "strategic_snapshots", "user_roles", "user_session_snapshots"];
async function count(s: Stack, table: string, who: string | null): Promise<number | "refused"> {
  const r = await call(s, `/rest/v1/${table}?select=*`, "HEAD", tok(s, who ?? "public_key_only"), undefined, { Prefer: "count=exact", Range: "0-0" });
  if (r.status >= 400) return "refused";
  const res = await fetch(`${base(s)}/rest/v1/${table}?select=*`, { method: "GET", headers: { apikey: keys[s].anon, Authorization: `Bearer ${tok(s, who ?? "public_key_only")}`, Prefer: "count=exact", Range: "0-0" } });
  const cr = res.headers.get("content-range") ?? ""; await res.body?.cancel();
  return Number(cr.split("/")[1]);
}
Deno.test("05 database: rows visible in every table to every identity are the same as today", async () => {
  await prepare("current"); await prepare(C);
  let cells = 0, fewer = 0;
  for (const table of LEGACY_TABLES) {
    for (const who of [...ACCOUNTS, ...EXTRA, null]) {
      const a = await count("current", table, who), b = await count(C, table, who);
      cells++;
      rec("ROWS", table, who ?? "visitor", "today", a, "candidate", b);
      if (who && IRREGULAR.includes(who)) {
        assert(b === "refused" || (a !== "refused" && b <= a), `${table} as ${who}: candidate shows more (${a} -> ${b})`);
        if (a !== b) fewer++;
      } else assertEquals(b, a, `${table} as ${who ?? "visitor"}`);
    }
  }
  SUMMARY.database_row_cells = cells; SUMMARY.database_row_cells_tightened_for_irregular_accounts = fewer;
  // Sanity: the comparison is not trivially "nothing visible to anyone".
  assert((await count(C, "reports", "t_viewer")) === 2 && (await count(C, "hc_goals", "t_hc_viewer")) === 2 && (await count(C, "monthly_unit_snapshots", "t_admin")) === 26);
  assertEquals(await count(C, "monthly_unit_snapshots", "t_viewer"), 0);
});

const WRITES: { id: string; who: string | null; run: (s: Stack) => Promise<Res>; ok: boolean; rows?: number }[] = [
  { id: "executive viewer captures a tracker snapshot", who: "t_viewer", ok: true, run: (s) => rest(s, "POST", "strategic_snapshots", "t_viewer", { captured_by: ids.t_viewer, reporting_cycle: "w", academic_year: "2026-2027", term: "mid_year" }) },
  { id: "pillar viewer cannot capture", who: "t_pillar", ok: false, run: (s) => rest(s, "POST", "strategic_snapshots", "t_pillar", { captured_by: ids.t_pillar, reporting_cycle: "w", academic_year: "2026-2027", term: "mid_year" }) },
  { id: "nobody captures in another person's name", who: "t_viewer", ok: false, run: (s) => rest(s, "POST", "strategic_snapshots", "t_viewer", { captured_by: ids.t_admin, reporting_cycle: "w", academic_year: "2026-2027", term: "mid_year" }) },
  { id: "unit account cannot give itself a role", who: "t_unit_gsr", ok: false, run: (s) => rest(s, "POST", "user_roles", "t_unit_gsr", { user_id: ids.t_unit_gsr, role: "admin" }) },
  { id: "unit account cannot change its role", who: "t_unit_gsr", ok: true, rows: 0, run: (s) => rest(s, "PATCH", `user_roles?user_id=eq.${ids.t_unit_gsr}`, "t_unit_gsr", { role: "admin" }) },
  { id: "administrator updates a contact request", who: "t_admin", ok: true, rows: 1, run: (s) => rest(s, "PATCH", "contact_requests?email=eq.test@example.org", "t_admin", { status: "pending" }) },
  { id: "executive viewer cannot update a contact request", who: "t_viewer", ok: true, rows: 0, run: (s) => rest(s, "PATCH", "contact_requests?email=eq.test@example.org", "t_viewer", { status: "pending" }) },
  { id: "visitor submits a contact request", who: null, ok: true, run: (s) => rest(s, "POST", "contact_requests", "public_key_only", { name: "Visitor", email: "visitor@example.org", message: "Synthetic" }, "return=minimal") },
  { id: "Healthcare administrator adds a setting", who: "t_hc_admin", ok: true, run: (s) => rest(s, "POST", "hc_config", "t_hc_admin", { key: "zz_integrated", value: { a: 1 } }) },
  { id: "Healthcare viewer cannot add a setting", who: "t_hc_viewer", ok: false, run: (s) => rest(s, "POST", "hc_config", "t_hc_viewer", { key: "zz_integrated_2", value: {} }) },
  { id: "executive viewer cannot touch Healthcare settings", who: "t_viewer", ok: true, rows: 0, run: (s) => rest(s, "DELETE", "hc_config?key=eq.zz_integrated", "t_viewer") },
  { id: "Healthcare administrator removes the setting", who: "t_hc_admin", ok: true, rows: 1, run: (s) => rest(s, "DELETE", "hc_config?key=eq.zz_integrated", "t_hc_admin") },
  { id: "Board member keeps an own saved session", who: "t_board", ok: true, run: (s) => rest(s, "POST", "user_session_snapshots", "t_board", { user_id: ids.t_board, label: "zz", academic_year: "2026-2027", term: "mid_year", reporting_cycle: "c" }) },
  { id: "Board member cannot save in another person's name", who: "t_board", ok: false, run: (s) => rest(s, "POST", "user_session_snapshots", "t_board", { user_id: ids.t_viewer, label: "zz", academic_year: "2026-2027", term: "mid_year", reporting_cycle: "c" }) },
  { id: "Board member deletes the own saved session", who: "t_board", ok: true, rows: 1, run: (s) => rest(s, "DELETE", "user_session_snapshots?label=eq.zz", "t_board") },
  { id: "administrator adds a report", who: "t_admin", ok: true, run: (s) => rest(s, "POST", "reports", "t_admin", { reporting_period: "mid_year", scope: "per_pillar", report_type: "full", pillar: "PII", title: "zz report", file_path: "pillar/zz.pdf", uploaded_by: ids.t_admin, academic_year: "2026-2027" }) },
  { id: "executive viewer cannot add a report", who: "t_viewer", ok: false, run: (s) => rest(s, "POST", "reports", "t_viewer", { reporting_period: "mid_year", scope: "per_pillar", report_type: "full", pillar: "PIII", title: "zz no", file_path: "pillar/no.pdf", uploaded_by: ids.t_viewer, academic_year: "2026-2027" }) },
  { id: "administrator stores the report file", who: "t_admin", ok: true, run: (s) => rpc(s, "zz_put_report_file", "t_admin", { p_name: "pillar/zz.pdf" }) },
  { id: "executive viewer cannot store a report file", who: "t_viewer", ok: false, run: (s) => rpc(s, "zz_put_report_file", "t_viewer", { p_name: "pillar/viewer.pdf" }) },
  { id: "unit account cannot delete a report file", who: "t_unit_gsr", ok: true, rows: 0, run: (s) => rpc(s, "zz_drop_report_file", "t_unit_gsr", { p_name: "pillar/zz.pdf" }) },
  { id: "administrator deletes the report file", who: "t_admin", ok: true, rows: 1, run: (s) => rpc(s, "zz_drop_report_file", "t_admin", { p_name: "pillar/zz.pdf" }) },
  { id: "administrator deletes the report", who: "t_admin", ok: true, rows: 1, run: (s) => rest(s, "DELETE", "reports?title=eq.zz%20report", "t_admin") },
  { id: "administrator cannot write a published snapshot", who: "t_admin", ok: false, run: (s) => rest(s, "POST", "monthly_unit_snapshots", "t_admin", { publication_id: crypto.randomUUID(), month: "2026-12", unit_id: "GSR", view_type: "x", payload: {} }) },
];
const rowsOf = (r: Res) => (typeof r.json === "number" ? r.json : Array.isArray(r.json) ? r.json.length : r.status === 204 ? 0 : -1);
Deno.test("06 database: writes that must work keep working, writes that must fail keep failing", async () => {
  for (const s of ["current", C] as Stack[]) {
    for (const w of WRITES) {
      const r = await w.run(s);
      const ok = r.status < 300;
      rec("WRITE", s, w.id, r.status, w.rows === undefined ? "" : rowsOf(r));
      assertEquals(ok, w.ok, `${s}: ${w.id} → ${r.status} ${r.text.slice(0, 140)}`);
      if (w.rows !== undefined) assertEquals(rowsOf(r), w.rows, `${s}: ${w.id} rows`);
    }
    const role = await rest(s, "GET", `user_roles?user_id=eq.${ids.t_unit_gsr}&select=role`, "service");
    assertEquals(role.json, [{ role: "unit_user" }]);
  }
  SUMMARY.database_write_checks = WRITES.length * 2;
});
Deno.test("07 report files: every identity sees the same files as today", async () => {
  let n = 0;
  for (const who of [...ACCOUNTS, ...EXTRA]) {
    const a = await rpc("current", "zz_report_files", who), b = await rpc(C, "zz_report_files", who);
    rec("FILES", who, "today", JSON.stringify(a.json), "candidate", JSON.stringify(b.json)); n++;
    if (IRREGULAR.includes(who)) assert((b.json as string[]).every((f) => (a.json as string[]).includes(f)));
    else assertEquals(b.json, a.json, who);
  }
  assertEquals((await rpc(C, "zz_report_files", "t_viewer")).json, ["pillar/p1.pdf", "university/u.pdf"]);   // the orphan file is never listed
  assertEquals((await rpc(C, "zz_report_files", "t_hc_viewer")).json, []);
  assert(denied((await rpc(C, "zz_report_files", "public_key_only")).status));
  SUMMARY.report_file_checks = n;
});

// ── 4. Real sign-in ──────────────────────────────────────────────────────────
Deno.test("08 real sign-in: wrong password refused, renewal works, sign-out ends the session everywhere", async () => {
  assert((await signIn(C, "t_viewer", "Wrong-Password-1!")).status >= 400);
  assert((await signIn(C, "nobody@example.org", "Wrong-Password-1!")).status >= 400);
  const s = await session(C, "t_viewer");
  const renewed = await call(C, "/auth/v1/token?grant_type=refresh_token", "POST", null, { refresh_token: s.refresh_token });
  assertEquals(renewed.status, 200);
  assertEquals((await fn(C, "get-snapshot", renewed.json.access_token, { kind: "all-units" })).status, 200);
  await call(C, "/auth/v1/logout?scope=local", "POST", renewed.json.access_token);
  assert(denied((await fn(C, "get-snapshot", renewed.json.access_token, { kind: "all-units" })).status));
  assert(denied((await admin(renewed.json.access_token, { action: "me" })).status));
  rec("SIGNIN", "wrong password, unknown account, renewal, sign-out", "ok");
});

// ── 5. Access administration: genuine operations ──────────────────────────────
const grantId = async (name: string, role: string, scopeId: string | null = null) =>
  (await q<{ id: string }>("int_candidate", "SELECT id FROM public.access_grants WHERE user_id=$1 AND role_code=$2 AND scope_id IS NOT DISTINCT FROM $3 AND revoked_at IS NULL", [ids[name], role, scopeId]))[0]?.id;
const grant = (actor: string, target: string, role: string, scope_type = "all", scope_id: string | null = null, extra: Record<string, unknown> = {}) =>
  admin(actor, { action: "grant", target: ids[target], role, scope_type, scope_id, reason: "integrated test", ...extra });
const refusedWith = (r: Res, status: number, code: string, what: string) => { assertEquals(r.status, status, `${what}: ${r.text}`); assertEquals(r.json?.code, code, what); };

Deno.test("09 own entitlements come from the server for every account", async () => {
  const expected: Record<string, string[]> = {
    t_admin: ["healthcare_admin", "platform_admin", "university_admin"], t_viewer: ["university_executive_viewer"], t_board: ["university_board_viewer"], t_pillar: ["university_pillar_viewer"],
    t_unit_gsr: ["university_unit_viewer"], t_unit_son: ["university_unit_viewer"], t_hc_admin: ["healthcare_admin"], t_hc_exec: ["healthcare_executive_viewer"], t_hc_viewer: ["healthcare_viewer"],
    t_inactive: [], t_inactive_admin: [], t_norole: [], t_nounit: [], t_tworoles: [], t_fresh1: [],
  };
  for (const [who, roles] of Object.entries(expected)) {
    const r = await admin(who, { action: "me" });
    assertEquals(r.status, 200, who);
    assertEquals((r.json.grants as any[]).map((g) => g.role).sort(), roles, who);
    rec("ME", who, roles.join(",") || "nothing", "account_ok", r.json.account_ok);
  }
  assertEquals((await admin("t_unit_gsr", { action: "me" })).json.grants[0].scope_id, "GSR");
  for (const who of SPECIAL) assert(denied((await admin(who, { action: "me" })).status), who);
});

let auditStart = 0;
Deno.test("10 only the entitled may administer; the actor is the verified caller, never the request", async () => {
  auditStart = (await q<{ m: number }>("int_candidate", "SELECT coalesce(max(id), 0)::int m FROM public.access_audit"))[0].m;   // everything before is the migration
  const body = { action: "grant", target: null as unknown, role: "university_board_viewer", scope_type: "all", scope_id: null, reason: "x" };
  for (const who of [...ACCOUNTS.filter((a) => !["t_admin", "t_hc_admin"].includes(a)), "t_fresh5", ...SPECIAL]) {
    const r = await admin(who, { ...body, target: ids.t_fresh5 });
    assert(denied(r.status), `${who} grant → ${r.status}`);
    for (const b of [{ action: "suspend", target: ids.t_fresh5, reason: "x" }, { action: "set_setting", key: "multi_grant_enabled", on: true }, { action: "review_open", workspace: "university" }])
      assert(denied((await admin(who, b)).status), `${who} ${b.action}`);
  }
  // Naming an administrator in the request changes nothing.
  const forged = await admin("t_fresh3", { ...body, target: ids.t_fresh3, role: "platform_admin", actor: ids.t_admin, _actor: ids.t_admin, user_id: ids.t_admin });
  assert(denied(forged.status));
  // The database functions and tables cannot be reached around the backend function.
  for (const who of ["t_fresh3", "t_admin", "public_key_only"]) {
    const direct = await rpc(C, "access_grant", who, { _actor: ids.t_admin, _target: ids.t_fresh3, _role: "platform_admin", _scope_type: "all", _scope_id: null, _valid_until: null, _reason: "x" });
    assert(direct.status >= 400, `${who} direct access_grant → ${direct.status}`);
  }
  for (const who of ["t_fresh3", "t_admin", "service"]) {
    const ins = await rest(C, "POST", "access_grants", who, { user_id: ids.t_fresh3, role_code: "platform_admin", scope_type: "all", reason: "x" });
    assert(ins.status >= 400, `${who} direct insert → ${ins.status}`);
    const upd = await rest(C, "PATCH", "access_settings?key=eq.multi_grant_enabled", who, { value: true });
    assert(upd.status >= 400 || rowsOf(upd) === 0, `${who} direct setting → ${upd.status}`);
    const del = await rest(C, "DELETE", "access_audit?id=gt.0", who);
    assert(del.status >= 400 || rowsOf(del) === 0, `${who} audit delete → ${del.status}`);
  }
  assertEquals((await q("int_candidate", "SELECT 1 FROM public.access_grants WHERE user_id = ANY($1) AND revoked_at IS NULL", [[ids.t_fresh3, ids.t_fresh5]])).length, 0);
  for (const bad of [{ action: "grant" }, { action: "grant", target: "x", role: "a", scope_type: "all", reason: "r" }, { action: "nope" }, { action: "revoke", grant_id: "1" }])
    assertEquals((await admin("t_admin", bad)).status, 400);
  rec("ADMIN", "refused for every non-administrator, forged actor, direct function and direct table writes (including the service key)", "ok");
});

Deno.test("11 delegation stays inside a workspace; privilege escalation is refused", async () => {
  // Healthcare administrator: Healthcare only.
  const g1 = await grant("t_hc_admin", "t_fresh1", "healthcare_viewer");
  assertEquals(g1.status, 200, g1.text); assertEquals(g1.json.result.status, "granted");
  assertEquals((await fn(C, "healthcare-advisor", "t_fresh1", MATRIX.cases[8].body)).status, 200);
  assertEquals(await count(C, "hc_goals", "t_fresh1"), 2);
  assert(denied((await fn(C, "get-snapshot", "t_fresh1", { kind: "publication" })).status));
  refusedWith(await grant("t_hc_admin", "t_fresh5", "university_board_viewer"), 403, "not_authorized_for_workspace", "Healthcare admin grants a University role");
  refusedWith(await grant("t_hc_admin", "t_fresh5", "platform_admin"), 403, "not_authorized_for_workspace", "Healthcare admin grants Platform administrator");
  refusedWith(await admin("t_hc_admin", { action: "revoke", grant_id: await grantId("t_viewer", "university_executive_viewer"), reason: "x" }), 403, "not_authorized_for_workspace", "Healthcare admin revokes a University grant");
  refusedWith(await admin("t_hc_admin", { action: "suspend", target: ids.t_fresh5, reason: "x" }), 403, "not_authorized_for_workspace", "Healthcare admin suspends an account");
  // Several grants per account are off by default.
  refusedWith(await grant("t_admin", "t_fresh1", "university_board_viewer"), 409, "multi_grant_disabled", "second grant while the switch is off");
  // University administrator created by delegation: University only, and nothing of the platform.
  assertEquals((await grant("t_admin", "t_fresh2", "university_admin")).status, 200);
  assertEquals((await grant("t_fresh2", "t_fresh3", "university_unit_viewer", "unit", "GSR")).status, 200);
  assertEquals((await fn(C, "get-snapshot", "t_fresh3", { kind: "unit", unitId: "GSR" })).status, 200);
  assert(denied((await fn(C, "get-snapshot", "t_fresh3", { kind: "unit", unitId: "SON" })).status));
  assert(denied((await fn(C, "get-snapshot", "t_fresh3", { kind: "all-units" })).status));
  refusedWith(await grant("t_fresh2", "t_fresh5", "healthcare_viewer"), 403, "not_authorized_for_workspace", "University admin grants a Healthcare role");
  refusedWith(await grant("t_fresh2", "t_fresh5", "platform_admin"), 403, "not_authorized_for_workspace", "University admin grants Platform administrator");
  refusedWith(await grant("t_fresh2", "t_fresh2", "university_board_viewer"), 403, "self_grant_refused", "self grant");
  refusedWith(await admin("t_fresh2", { action: "revoke", grant_id: await grantId("t_hc_viewer", "healthcare_viewer"), reason: "x" }), 403, "not_authorized_for_workspace", "University admin revokes a Healthcare grant");
  refusedWith(await admin("t_fresh2", { action: "revoke", grant_id: await grantId("t_admin", "platform_admin"), reason: "x" }), 403, "not_authorized_for_workspace", "University admin revokes Platform administrator");
  refusedWith(await admin("t_fresh2", { action: "set_setting", key: "multi_grant_enabled", on: true }), 403, "not_authorized_for_workspace", "University admin changes a platform switch");
  for (const [f, b] of [["refresh-status", {}], ["monthly-refresh", {}], ["admin-reset-password", { action: "list_users" }], ["healthcare-advisor", MATRIX.cases[8].body]] as [string, unknown][])
    assert(denied((await fn(C, f, "t_fresh2", b)).status), `University administrator on ${f}`);
  assertEquals((await fn(C, "get-snapshot", "t_fresh2", { kind: "unit", unitId: "SOP" })).status, 200);
  assertEquals(await count(C, "hc_goals", "t_fresh2"), 0); assertEquals(await count(C, "profiles", "t_fresh2"), 1); assertEquals(await count(C, "monthly_unit_snapshots", "t_fresh2"), 0);
  // What an administrator may read about access is its own workspace.
  const ws = async (who: string) => [...new Set(((await rest(C, "GET", "access_audit?select=workspace", who)).json as any[]).map((r) => r.workspace))].sort();
  assertEquals(await ws("t_fresh2"), ["university"]); assertEquals(await ws("t_hc_admin"), ["healthcare"]); assertEquals(await ws("t_viewer"), []);
  assertEquals((await ws("t_admin")).length, 3);
  assert(((await rpc(C, "access_directory", "t_fresh2")).json as any[]).length >= 20);
  assertEquals((await rpc(C, "access_directory", "t_viewer")).json, []);
  assert(!JSON.stringify((await rpc(C, "access_directory", "t_fresh2")).json).includes("@"), "the directory never carries a sign-in address");
  // Shapes the engine refuses whoever asks.
  refusedWith(await grant("t_fresh2", "t_fresh5", "university_pillar_viewer", "pillar", "PI"), 409, "scope_not_enforced_yet", "pillar restriction not enforced yet");
  refusedWith(await grant("t_admin", "t_fresh5", "healthcare_viewer", "hc_goal", "3"), 409, "scope_not_enforced_yet", "Healthcare goal restriction not enforced yet");
  refusedWith(await grant("t_fresh2", "t_fresh5", "university_unit_viewer", "unit", "NOPE"), 409, "unknown_unit", "unknown unit");
  refusedWith(await grant("t_fresh2", "t_fresh5", "university_board_viewer", "unit", "GSR"), 409, "scope_type_not_allowed_for_role", "unit restriction on a Board role");
  refusedWith(await grant("t_admin", "t_fresh5", "no_such_role"), 409, "unknown_role", "unknown role");
  refusedWith(await grant("t_admin", "t_fresh5", "university_board_viewer", "all", null, { valid_until: "2020-01-01T00:00:00Z" }), 409, "end_date_in_the_past", "end date in the past");
  refusedWith(await admin("t_admin", { action: "revoke", grant_id: await grantId("t_admin", "platform_admin"), reason: "x" }), 409, "last_administrator", "last Platform administrator");
  refusedWith(await admin("t_admin", { action: "suspend", target: ids.t_admin, reason: "x" }), 403, "own_account_refused", "own suspension");
  refusedWith(await admin("t_admin", { action: "set_setting", key: "two_person_platform_admin", on: true }), 409, "second_administrator_needed", "two-person rule without a second administrator");
  refusedWith(await admin("t_admin", { action: "set_setting", key: "enforcement", on: true }), 409, "unknown_setting", "enforcement is not a switch");
  rec("DELEGATION", "workspace boundaries, self grant, last administrator, unenforced restrictions", "ok");
});

Deno.test("12 several roles and both workspaces: the union of the grants, nothing more", async () => {
  assertEquals((await admin("t_admin", { action: "set_setting", key: "multi_grant_enabled", on: true })).status, 200);
  assertEquals((await grant("t_admin", "t_fresh1", "university_board_viewer")).status, 200);
  const me = (await admin("t_fresh1", { action: "me" })).json;
  assertEquals([...new Set((me.grants as any[]).map((g) => g.workspace))].sort(), ["healthcare", "university"]);
  assertEquals((await fn(C, "get-snapshot", "t_fresh1", { kind: "all-units" })).status, 200);
  assertEquals((await fn(C, "executive-advisor", "t_fresh1", MATRIX.cases[6].body)).status, 200);
  assertEquals((await fn(C, "healthcare-advisor", "t_fresh1", MATRIX.cases[8].body)).status, 200);
  assertEquals(await count(C, "hc_goals", "t_fresh1"), 2); assertEquals(await count(C, "strategic_snapshots", "t_fresh1"), await count(C, "strategic_snapshots", "t_board"));
  assertEquals((await rpc(C, "zz_report_files", "t_fresh1")).json, (await rpc(C, "zz_report_files", "t_board")).json);
  for (const [f, b] of [["refresh-status", {}], ["monthly-refresh", {}], ["admin-reset-password", { action: "list_users" }], ["get-snapshot", { kind: "unit", unitId: "GSR" }]] as [string, unknown][])
    assert(denied((await fn(C, f, "t_fresh1", b)).status), `two viewer roles do not add up to ${f}`);
  assert(denied((await grant("t_fresh1", "t_fresh5", "healthcare_viewer")).status));
  assert((await rest(C, "POST", "hc_config", "t_fresh1", { key: "zz_no", value: {} })).status >= 400);
  // A second unit for a unit viewer.
  assertEquals((await grant("t_fresh2", "t_fresh3", "university_unit_viewer", "unit", "SON")).status, 200);
  assertEquals((await fn(C, "get-snapshot", "t_fresh3", { kind: "unit", unitId: "SON" })).status, 200);
  assertEquals((await fn(C, "get-snapshot", "t_fresh3", { kind: "unit", unitId: "GSR" })).status, 200);
  assert(denied((await fn(C, "get-snapshot", "t_fresh3", { kind: "unit", unitId: "SOP" })).status));
  assert(denied((await fn(C, "get-snapshot", "t_fresh3", { kind: "all-units" })).status));
  refusedWith(await grant("t_fresh2", "t_fresh3", "university_unit_viewer", "unit", "SON"), 409, "already_covered", "same grant twice");
  rec("MULTI", "University + Healthcare union, two units, no administration from viewer roles", "ok");
});

Deno.test("13 a grant with an end date stops by itself, with the token already issued", async () => {
  const until = new Date(Date.now() + 4000).toISOString();
  assertEquals((await grant("t_admin", "t_fresh4", "university_executive_viewer", "all", null, { valid_until: until })).status, 200);
  const t = tokens[C].t_fresh4!;
  assertEquals((await fn(C, "get-snapshot", t, { kind: "budget" })).status, 200);
  assertEquals(await count(C, "reports", "t_fresh4"), 2); assertEquals(((await rpc(C, "zz_report_files", "t_fresh4")).json as string[]).length, 2);
  assertEquals((await admin("t_fresh4", { action: "me" })).json.grants.length, 1);
  await sleep(4600);
  assert(denied((await fn(C, "get-snapshot", t, { kind: "budget" })).status)); assert(denied((await fn(C, "get-snapshot", t, { kind: "publication" })).status));
  assertEquals(await count(C, "reports", "t_fresh4"), 0); assertEquals((await rpc(C, "zz_report_files", "t_fresh4")).json, []);
  assertEquals((await admin("t_fresh4", { action: "me" })).json.grants.length, 0);
  // A lapsed grant can be given again; the lapsed one is closed, not rewritten.
  assertEquals((await grant("t_admin", "t_fresh4", "university_executive_viewer")).status, 200);
  assertEquals((await fn(C, "get-snapshot", t, { kind: "budget" })).status, 200);
  const hist = await q<{ n: number }>("int_candidate", "SELECT count(*)::int n FROM public.access_grants WHERE user_id=$1", [ids.t_fresh4]);
  assertEquals(hist[0].n, 2);
  rec("EXPIRY", "function, database rows and report files refused after the end date with the same token", "ok");
});

Deno.test("14 revocation and suspension take effect on the next request; reactivation restores", async () => {
  const hc = await grantId("t_fresh1", "healthcare_viewer");
  const r = await admin("t_hc_admin", { action: "revoke", grant_id: hc, reason: "integrated test revoke" });
  assertEquals(r.status, 200, r.text);
  assert(denied((await fn(C, "healthcare-advisor", "t_fresh1", MATRIX.cases[8].body)).status)); assertEquals(await count(C, "hc_goals", "t_fresh1"), 0);
  assertEquals((await fn(C, "get-snapshot", "t_fresh1", { kind: "all-units" })).status, 200, "the University grant is untouched");
  refusedWith(await admin("t_hc_admin", { action: "revoke", grant_id: hc, reason: "again" }), 409, "not_an_open_grant", "revoking twice");
  assertEquals((await grant("t_hc_admin", "t_fresh1", "healthcare_viewer")).status, 200);
  assertEquals((await fn(C, "healthcare-advisor", "t_fresh1", MATRIX.cases[8].body)).status, 200);
  // Suspension: every workspace at once, including administration.
  assertEquals((await admin("t_admin", { action: "suspend", target: ids.t_fresh2, reason: "integrated test" })).status, 200);
  assert(denied((await fn(C, "get-snapshot", "t_fresh2", { kind: "all-units" })).status));
  assert(denied((await grant("t_fresh2", "t_fresh5", "university_board_viewer")).status));
  assertEquals(await count(C, "reports", "t_fresh2"), 0); assertEquals(await count(C, "access_grants", "t_fresh2"), 0);
  assertEquals((await admin("t_fresh2", { action: "me" })).json.account_ok, false);
  assertEquals((await admin("t_admin", { action: "reactivate", target: ids.t_fresh2, reason: "integrated test" })).status, 200);
  assertEquals((await fn(C, "get-snapshot", "t_fresh2", { kind: "all-units" })).status, 200);
  // Every change left a record naming the verified actor.
  const audit = await q<{ action: string; actor: string | null; n: number }>("int_candidate",
    "SELECT action, actor::text, count(*)::int n FROM public.access_audit WHERE id > $1 AND action IN ('grant','revoke','suspend','reactivate','setting_changed') GROUP BY 1,2", [auditStart]);
  assert(audit.every((a) => a.actor !== null), "no change without an actor");
  assert(audit.some((a) => a.action === "revoke" && a.actor === ids.t_hc_admin) && audit.some((a) => a.action === "suspend" && a.actor === ids.t_admin));
  const tamper = await q("int_candidate", "SELECT 1").then(async () => { try { await q("int_candidate", "UPDATE public.access_audit SET action = 'x' WHERE id = (SELECT max(id) FROM public.access_audit)"); return "changed"; } catch { return "refused"; } });
  assertEquals(tamper, "refused", "the audit record cannot be rewritten, even by the database owner");
  rec("REVOKE", "revocation, suspension, reactivation, audit with actor, audit immutable", "ok");
});

Deno.test("15 access reviews run through the same path", async () => {
  const opened = await admin("t_hc_admin", { action: "review_open", workspace: "healthcare", title: "Integrated review" });
  assertEquals(opened.status, 200, opened.text);
  const review = opened.json.result as string;
  const items = (await rest(C, "GET", `access_review_items?review_id=eq.${review}&select=grant_id`, "t_hc_admin")).json as { grant_id: string }[];
  assert(items.length >= 4);
  assertEquals((await rest(C, "GET", `access_review_items?review_id=eq.${review}`, "t_fresh2")).json, [], "a University administrator sees no Healthcare review");
  refusedWith(await admin("t_fresh2", { action: "review_decide", review_id: review, grant_id: items[0].grant_id, decision: "revoke" }), 403, "not_authorized_for_workspace", "review by another workspace");
  const own = await grantId("t_hc_admin", "healthcare_admin");
  refusedWith(await admin("t_hc_admin", { action: "review_decide", review_id: review, grant_id: own, decision: "keep" }), 403, "own_grant_needs_another_reviewer", "reviewing the own grant");
  refusedWith(await admin("t_hc_admin", { action: "review_close", review_id: review }), 409, "undecided_items_remain", "closing early");
  for (const it of items) {
    const who = it.grant_id === own ? "t_admin" : "t_hc_admin";
    assertEquals((await admin(who, { action: "review_decide", review_id: review, grant_id: it.grant_id, decision: "keep", note: "confirmed" })).status, 200);
  }
  assertEquals((await admin("t_hc_admin", { action: "review_close", review_id: review })).status, 200);
  rec("REVIEW", "opened, decided item by item, closed", items.length);
});

Deno.test("16 the existing account administration keeps working: its changes are carried into the grants", async () => {
  const t = tokens[C].t_bridge!;
  assertEquals((await fn(C, "get-snapshot", t, { kind: "unit", unitId: "SON" })).status, 200);
  assertEquals((await grant("t_hc_admin", "t_bridge", "healthcare_viewer")).status, 200);   // given in the Access Management Center
  const upd = await fn(C, "admin-reset-password", "t_admin", { action: "update_user", user_id: ids.t_bridge, role: "unit_user", unit_id: "GSR" });
  assertEquals(upd.status, 200, upd.text);
  assert(denied((await fn(C, "get-snapshot", t, { kind: "unit", unitId: "SON" })).status)); assertEquals((await fn(C, "get-snapshot", t, { kind: "unit", unitId: "GSR" })).status, 200);
  assertEquals((await fn(C, "admin-reset-password", "t_admin", { action: "update_user", user_id: ids.t_bridge, is_active: false })).status, 200);
  for (const b of [{ kind: "unit", unitId: "GSR" }, { kind: "publication" }]) assert(denied((await fn(C, "get-snapshot", t, b)).status));
  assert(denied((await fn(C, "healthcare-advisor", t, MATRIX.cases[8].body)).status), "an inactive account is refused in every workspace");
  assertEquals((await fn(C, "admin-reset-password", "t_admin", { action: "update_user", user_id: ids.t_bridge, is_active: true, role: "pillar_champion", unit_id: null })).status, 200);
  assertEquals((await fn(C, "get-snapshot", t, { kind: "all-units" })).status, 200); assert(denied((await fn(C, "get-snapshot", t, { kind: "unit", unitId: "GSR" })).status));
  assertEquals((await fn(C, "healthcare-advisor", t, MATRIX.cases[8].body)).status, 200, "the grant given in the Access Management Center is left alone");
  const src = await q<{ source: string; open: boolean }>("int_candidate", "SELECT source, revoked_at IS NULL open FROM public.access_grants WHERE user_id=$1 ORDER BY granted_at", [ids.t_bridge]);
  assertEquals(src.filter((g) => g.open).map((g) => g.source).sort(), ["administrator", "legacy_panel"]);
  assertEquals((await q("int_candidate", "SELECT 1 FROM public.user_roles WHERE user_id=$1", [ids.t_bridge])).length, 1, "grants are never written back as extra roles");
  // The administrator list still works and other accounts did not move.
  assertEquals((await fn(C, "admin-reset-password", "t_admin", { action: "list_users" })).status, 200);
  rec("BRIDGE", "unit change, deactivation, reactivation, role change carried into grants; other grants untouched", "ok");
});

// ── 6. Data identity ─────────────────────────────────────────────────────────
Deno.test("17 University and Healthcare data returned to permitted accounts is identical to today", async () => {
  let n = 0;
  const reads: [string, unknown, string[]][] = [
    ["get-snapshot", { kind: "publication" }, ["t_admin", "t_viewer", "t_board", "t_pillar", "t_unit_gsr", "t_unit_son"]],
    ["get-snapshot", { kind: "all-units" }, MATRIX.groups.WIDE], ["get-snapshot", { kind: "budget" }, MATRIX.groups.WIDE],
    ["get-snapshot", { kind: "unit", unitId: "GSR" }, ["t_admin", "t_unit_gsr"]], ["get-snapshot", { kind: "unit", unitId: "SON" }, ["t_admin", "t_unit_son"]],
  ];
  const strip = (t: string) => t.replace(/"(servedAt|fetchedAt|generatedAt)":"[^"]*"/g, "");
  for (const [f, body, who] of reads) for (const w of who) {
    const a = await fn("current", f, w, body), b = await fn(C, f, w, body);
    assertEquals(a.status, 200); assertEquals(b.status, 200);
    assertEquals(await sha(strip(b.text)), await sha(strip(a.text)), `${f} ${JSON.stringify(body)} as ${w}`); n++;
  }
  for (const table of ["hc_goals", "hc_actions", "hc_action_steps", "hc_quarterly_updates", "hc_periods", "reports", "strategic_snapshots"]) {
    for (const w of ["t_admin", "t_hc_admin", "t_hc_exec", "t_hc_viewer", "t_viewer", "t_board", "t_unit_gsr"]) {
      const a = await rest("current", "GET", `${table}?select=*&order=id`.replace("hc_periods?select=*&order=id", "hc_periods?select=*&order=code"), w);
      const b = await rest(C, "GET", `${table}?select=*&order=id`.replace("hc_periods?select=*&order=id", "hc_periods?select=*&order=code"), w);
      const norm = (r: Res) => JSON.stringify((r.json as any[]).filter((x) => x.reporting_cycle !== "w"));
      assertEquals(norm(b), norm(a), `${table} as ${w}`); n++;
    }
  }
  SUMMARY.identical_responses = n;
  rec("IDENTITY", "responses compared and identical", n);
});

// ── 7. Credential gate with capabilities deciding ─────────────────────────────
Deno.test("18 a required password change closes everything until the person sets a new password", async () => {
  const r = await fn(C, "admin-reset-password", "t_admin", { action: "reset_password", user_id: ids.t_hc_exec, reason: "integrated test" });
  assertEquals(r.status, 200, r.text);
  const temp: string = r.json.temporary_password;
  assert(denied((await fn(C, "healthcare-advisor", "t_hc_exec", MATRIX.cases[8].body)).status), "the old token is refused");
  assert((await signIn(C, "t_hc_exec")).status >= 400, "the old password no longer signs in");
  const t = (await session(C, "t_hc_exec", temp)).access_token;
  const hc = await fn(C, "healthcare-advisor", t, MATRIX.cases[8].body);
  assert(denied(hc.status)); assertEquals(await count(C, "hc_goals", t), 0);
  const me = await admin(t, { action: "me" });
  assertEquals(me.status, 403); assertEquals(me.json.code, "password_change_required");
  const strong = "Integrated-Candidate-2026!x";
  const cp = await fn(C, "change-password", t, { current_password: temp, new_password: strong });
  assertEquals(cp.status, 200, cp.text);
  const t2 = (await session(C, "t_hc_exec", strong)).access_token;
  assertEquals((await fn(C, "healthcare-advisor", t2, MATRIX.cases[8].body)).status, 200); assertEquals(await count(C, "hc_goals", t2), 2);
  // An account without any grant cannot use the password change to obtain anything.
  const none = await fn(C, "change-password", "t_norole", { current_password: pw("t_norole"), new_password: strong });
  assertEquals(none.status, 403);
  rec("CREDENTIAL", "temporary password: old token and password refused, nothing readable, restored after the change", "ok");
});

// ── 8. Rollback of the cut-over ──────────────────────────────────────────────
const POLICIES = `SELECT md5(string_agg(x, '|' ORDER BY x)) h, count(*)::int n FROM (
  SELECT schemaname || ':' || tablename || ':' || policyname || ':' || permissive || ':' || cmd || ':' || roles::text || ':' || coalesce(qual,'') || ':' || coalesce(with_check,'') x
    FROM pg_policies WHERE (schemaname = 'public' AND tablename NOT LIKE 'access\\_%') OR (schemaname = 'storage' AND tablename = 'objects')) s`;
Deno.test("19 the cut-over can be undone: the rules return exactly to what they were", async () => {
  const before = (await q<{ h: string; n: number }>("int_shadow", POLICIES))[0];
  const cut = (await q<{ h: string; n: number }>("int_rollback", POLICIES))[0];
  assert(cut.h !== before.h);
  const p = new Deno.Command("psql", { args: ["-h", "127.0.0.1", "-p", "55532", "-U", "postgres", "-d", "int_rollback", "-v", "ON_ERROR_STOP=1", "-q", "-1", "-f", `${HERE}../../../security/phase2/candidate/database/12_rollback.sql`],
    env: { PGHOST: "", PGUSER: "", PGPASSWORD: "", PGDATABASE: "", PGPORT: "", PGSSLMODE: "disable" }, stdout: "piped", stderr: "piped" });
  const out = await p.output();
  assertEquals(out.code, 0, new TextDecoder().decode(out.stderr));
  const after = (await q<{ h: string; n: number }>("int_rollback", POLICIES))[0];
  assertEquals(after, before);
  assertEquals((await q<{ v: string }>("int_rollback", "SELECT value #>> '{}' v FROM public.access_settings WHERE key='enforcement'"))[0].v, "legacy");
  assertEquals((await q("int_rollback", "SELECT 1 FROM pg_trigger WHERE tgname IN ('access_bridge_legacy_role','access_close_deleted_account')")).length, 0);
  // A second rollback is refused rather than run twice; the first script guards the same way.
  const again = await new Deno.Command("psql", { args: ["-h", "127.0.0.1", "-p", "55532", "-U", "postgres", "-d", "int_rollback", "-v", "ON_ERROR_STOP=1", "-q", "-1", "-f", `${HERE}../../../security/phase2/candidate/database/12_rollback.sql`],
    env: { PGHOST: "", PGUSER: "", PGPASSWORD: "", PGDATABASE: "", PGPORT: "", PGSSLMODE: "disable" }, stdout: "piped", stderr: "piped" }).output();
  assert(again.code !== 0);
  SUMMARY.rollback = { rules_before: before.n, rules_during: cut.n, rules_after: after.n, identical: true };
  rec("ROLLBACK", "rules before", before.n, "with capabilities", cut.n, "after rollback", after.n, "identical");
});

// ── 9. Isolation ─────────────────────────────────────────────────────────────
Deno.test("20 isolation: nothing left the machine; no password or key in the logs", async () => {
  for (const s of Object.keys(STACK) as Stack[]) {
    const h = await (await fetch(`${base(s)}/health`)).json();
    assertEquals(h.blocked, [], `${s} tried to reach ${h.blocked}`);
    for (const host of Object.keys(h.outbound)) assert(["oauth2.googleapis.com", "sheets.googleapis.com", "www.googleapis.com", "ai.gateway.lovable.dev"].includes(host), host);
    const log = await Deno.readTextFile(`/tmp/integrated/gw_${s}.log`).catch(() => "");
    for (const secret of [SECRET, keys[s].service, "Pw-t_admin-1!", "Integrated-Candidate-2026!x"]) assert(!log.includes(secret), `${s} log holds a secret`);
    rec("ISOLATION", s, "stubbed hosts", Object.keys(h.outbound).join(",") || "none", "blocked", 0);
  }
  await Deno.mkdir(EV, { recursive: true });
  await Deno.writeTextFile(`${EV}/integrated_records.psv`, OUT.join("\n") + "\n");
  await Deno.writeTextFile(`${EV}/integrated_summary.json`, JSON.stringify(SUMMARY, null, 2));
});

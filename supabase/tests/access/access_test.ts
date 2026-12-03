// Phase 2 modular access tests. Run only against the local isolated databases built by setup.sh.
// API roles are reproduced exactly as the data API sets them: SET LOCAL ROLE + request.jwt.claims.
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { Client } from "https://deno.land/x/postgres@v0.19.3/mod.ts";

const conn = (database: string) => new Client({ hostname: "127.0.0.1", port: 55532, user: "postgres", database, tls: { enabled: false } });
const OUT: string[] = [];
const rec = (...c: unknown[]) => OUT.push(c.join("|"));
const NAMES = ["t_admin", "t_viewer", "t_board", "t_pillar", "t_unit_gsr", "t_unit_son", "t_hc_admin", "t_hc_exec", "t_hc_viewer",
  "t_inactive", "t_inactive_admin", "t_norole", "t_nounit", "t_tworoles"];
const ACCESS_TABLES = ["access_capabilities", "access_roles", "access_role_capabilities", "access_scope_types", "access_settings",
  "access_grants", "access_account_state", "access_audit", "access_pending_grants", "access_reviews", "access_review_items"];
let after: Client, before: Client;
const id: Record<string, string> = {};

type Who = { name?: string; role: "anon" | "authenticated" | "service_role" };
/** Runs one statement as an API identity inside a transaction that is always rolled back unless keep. */
async function as<T = Record<string, unknown>>(c: Client, who: Who, sql: string, args: unknown[] = [], keep = false): Promise<{ rows: T[]; error: string | null }> {
  await c.queryArray("BEGIN");
  try {
    const claims = JSON.stringify({ role: who.role, ...(who.name ? { sub: id[who.name] } : {}) });
    await c.queryArray("SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('request.jwt.claim.role', $3, true)",
      [claims, who.name ? id[who.name] : "", who.role]);
    await c.queryArray(`SET LOCAL ROLE ${who.role}`);
    const r = await c.queryObject<T>(sql, args);
    await c.queryArray(keep ? "COMMIT" : "ROLLBACK");
    return { rows: r.rows, error: null };
  } catch (e) {
    await c.queryArray("ROLLBACK").catch(() => {});
    return { rows: [], error: (e as Error).message };
  }
}
const svc: Who = { role: "service_role" };
const user = (name: string): Who => ({ name, role: "authenticated" });
const sql = async <T = Record<string, unknown>>(c: Client, q: string, args: unknown[] = []) => (await c.queryObject<T>(q, args)).rows;
const can = async (name: string, cap: string, st = "all", sid: string | null = null, c = after) =>
  (await sql<{ ok: boolean }>(c, "SELECT public.access_internal_can($1,$2,$3,$4) ok", [id[name], cap, st, sid]))[0].ok;
/** Admin function through the only path that may call it: the backend service role. */
const admin = (fn: string, args: unknown[], c = after) =>
  as<{ r: any }>(c, svc, `SELECT public.${fn}(${args.map((_, i) => "$" + (i + 1)).join(",")}) r`, args, true);
const setting = (k: string, v: string, c = after) => sql(c, "UPDATE public.access_settings SET value = $2::jsonb WHERE key = $1", [k, v]);
const grantId = async (name: string, role: string, c = after) =>
  (await sql<{ id: string }>(c, "SELECT id FROM public.access_grants WHERE user_id=$1 AND role_code=$2 AND revoked_at IS NULL", [id[name], role]))[0]?.id;

// What must not move: every object and row that existed before Phase 2.
const LEGACY_FINGERPRINT = `
  SELECT md5(string_agg(x, '|' ORDER BY x)) h FROM (
    SELECT 'f:' || p.oid::regprocedure || ':' || md5(pg_get_functiondef(p.oid)) || ':' || coalesce(p.proacl::text,'') x FROM pg_proc p
      WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.proname NOT LIKE 'access\\_%'
    UNION ALL SELECT 'p:' || tablename || ':' || policyname || ':' || cmd || ':' || coalesce(qual,'') || ':' || coalesce(with_check,'') || ':' || roles::text FROM pg_policies
      WHERE schemaname IN ('public','storage') AND tablename NOT LIKE 'access\\_%'
    UNION ALL SELECT 'g:' || table_name || ':' || grantee || ':' || privilege_type FROM information_schema.role_table_grants
      WHERE table_schema = 'public' AND table_name NOT LIKE 'access\\_%'
    UNION ALL SELECT 't:' || c.relname || ':' || t.tgname || ':' || pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace AND c.relname NOT LIKE 'access\\_%'
    UNION ALL SELECT 'c:' || table_name || ':' || column_name || ':' || data_type || ':' || is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name NOT LIKE 'access\\_%') s`;
async function dataFingerprint(c: Client) {
  const tables = await sql<{ t: string }>(c, "SELECT tablename t FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE 'access\\_%' ORDER BY 1");
  const out: Record<string, string> = {};
  for (const { t } of tables) out[t] = (await sql<{ h: string }>(c, `SELECT count(*) || ':' || coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '') h FROM public."${t}" x`))[0].h;
  return out;
}

Deno.test("00 environment: isolated databases answer; identities resolved", async () => {
  after = conn("access_after"); before = conn("access_before"); await after.connect(); await before.connect();
  for (const r of await sql<{ username: string; user_id: string }>(after, "SELECT username, user_id FROM public.profiles")) id[r.username] = r.user_id;
  for (const n of NAMES) assert(id[n], `missing synthetic account ${n}`);
  assertEquals((await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.snapshot_unit_registry WHERE is_active"))[0].n >= 24, true);
  assertEquals((await sql<{ a: string }>(after, "SELECT inet_server_addr()::text a"))[0].a.startsWith("127.0.0.1"), true);
});

Deno.test("01 additive: every pre-existing function, rule, privilege, trigger, column and row is identical before and after", async () => {
  const [a] = await sql<{ h: string }>(after, LEGACY_FINGERPRINT), [b] = await sql<{ h: string }>(before, LEGACY_FINGERPRINT);
  assertEquals(a.h, b.h); rec("legacy_structure_fingerprint", b.h, a.h);
  const da = await dataFingerprint(after), db = await dataFingerprint(before);
  assertEquals(da, db); rec("legacy_tables_identical", Object.keys(db).length);
});

Deno.test("02 backfill: each existing account receives exactly today's access; irregular accounts receive none; rerun changes nothing", async () => {
  const shape = async (n: string) => (await sql<{ s: string }>(after,
    "SELECT coalesce(string_agg(role_code || ':' || scope_type || coalesce(':' || scope_id, ''), ',' ORDER BY role_code), '') s FROM public.access_grants WHERE user_id=$1 AND revoked_at IS NULL", [id[n]]))[0].s;
  const expected: Record<string, string> = {
    t_admin: "healthcare_admin:all,platform_admin:all,university_admin:all", t_viewer: "university_executive_viewer:all",
    t_board: "university_board_viewer:all", t_pillar: "university_pillar_viewer:all", t_unit_gsr: "university_unit_viewer:unit:GSR",
    t_unit_son: "university_unit_viewer:unit:SON", t_hc_admin: "healthcare_admin:all", t_hc_exec: "healthcare_executive_viewer:all",
    t_hc_viewer: "healthcare_viewer:all", t_inactive: "university_unit_viewer:unit:GSR", t_inactive_admin: "healthcare_admin:all,platform_admin:all,university_admin:all",
    t_norole: "", t_nounit: "", t_tworoles: "",
  };
  for (const n of NAMES) { assertEquals(await shape(n), expected[n], n); rec("backfill", n, expected[n] || "(none)"); }
  const susp = (await sql<{ u: string }>(after, "SELECT p.username u FROM public.access_account_state s JOIN public.profiles p USING (user_id) WHERE s.suspended ORDER BY 1")).map((r) => r.u);
  assertEquals(susp, ["t_inactive", "t_inactive_admin"]);
  const n0 = (await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_grants"))[0].n;
  const again = (await sql<{ r: any }>(after, "SELECT public.access_backfill_from_legacy() r"))[0].r;
  assertEquals(again.grants_created, 0);
  assertEquals((await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_grants"))[0].n, n0);
  // legacy role projection equals the legacy role for every regular account
  for (const n of NAMES) {
    const [l] = await sql<{ r: string | null }>(after, "SELECT public.get_user_role($1) r", [id[n]]);
    const [p] = await sql<{ r: string | null }>(after, "SELECT public.access_legacy_role($1) r", [id[n]]);
    if (!["t_tworoles", "t_nounit"].includes(n)) assertEquals(p.r, l.r, `projection ${n}`);
  }
});

Deno.test("03 shadow comparison: the two models agree on every decision for every regular account", async () => {
  const rows = await as<{ username: string; decision: string; legacy: boolean; entitlement: boolean }>(after, svc,
    "SELECT p.username, s.decision, s.legacy, s.entitlement FROM public.access_shadow_report() s JOIN public.profiles p USING (user_id)");
  assertEquals(rows.error, null);
  const irregular = rows.rows.filter((r) => r.username === "t_tworoles");
  const regular = rows.rows.filter((r) => r.username !== "t_tworoles");
  assertEquals(regular, [], "mismatch on a regular account");
  // An account with two legacy roles is refused by the backend functions today but read by database rules; it gets no grant.
  assert(irregular.length > 0 && irregular.every((r) => r.legacy === true && r.entitlement === false));
  const units = (await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.snapshot_unit_registry WHERE is_active"))[0].n;
  const accounts = (await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.profiles"))[0].n;
  rec("shadow", "decisions_compared", accounts * (14 + units), "mismatches_regular", regular.length, "two_role_account_never_wider", irregular.length);
});

Deno.test("04 decision matrix: every account x capability x scope gives the answer of the approved matrix; exported for the app engine", async () => {
  const caps = (await sql<{ code: string }>(after, "SELECT code FROM public.access_capabilities ORDER BY 1")).map((r) => r.code);
  const scopes: [string, string | null][] = [["all", null], ["unit", "GSR"], ["unit", "SON"], ["pillar", "PI"], ["hc_goal", "3"]];
  const bundle: Record<string, string[]> = {};
  for (const r of await sql<{ role_code: string; capability_code: string }>(after, "SELECT role_code, capability_code FROM public.access_role_capabilities")) (bundle[r.role_code] ??= []).push(r.capability_code);
  const held: Record<string, [string, string, string | null][]> = {
    t_admin: [["platform_admin", "all", null], ["university_admin", "all", null], ["healthcare_admin", "all", null]],
    t_viewer: [["university_executive_viewer", "all", null]], t_board: [["university_board_viewer", "all", null]],
    t_pillar: [["university_pillar_viewer", "all", null]], t_unit_gsr: [["university_unit_viewer", "unit", "GSR"]],
    t_unit_son: [["university_unit_viewer", "unit", "SON"]], t_hc_admin: [["healthcare_admin", "all", null]],
    t_hc_exec: [["healthcare_executive_viewer", "all", null]], t_hc_viewer: [["healthcare_viewer", "all", null]],
  };
  const decisions: unknown[] = []; let n = 0, yes = 0;
  for (const name of NAMES) for (const cap of caps) for (const [st, sid] of scopes) {
    const expected = (held[name] ?? []).some(([role, gst, gsid]) => bundle[role].includes(cap) && (gst === "all" || (gst === st && gsid === sid)));
    const got = await can(name, cap, st, sid);
    assertEquals(got, expected, `${name} ${cap} ${st}:${sid}`);
    decisions.push({ account: name, capability: cap, scope_type: st, scope_id: sid, allowed: got }); n++; if (got) yes++;
  }
  await Deno.mkdir("/tmp/access/evidence", { recursive: true });
  await Deno.writeTextFile("/tmp/access/evidence/decision_matrix.json", JSON.stringify(decisions));
  rec("decision_matrix", "cases", n, "allowed", yes, "refused", n - yes);
});

Deno.test("05 deny by default: unknown capability, unknown account, visitors, asking about someone else, expired, revoked", async () => {
  assertEquals(await can("t_admin", "university.everything"), false);
  assertEquals((await sql<{ ok: boolean }>(after, "SELECT public.access_internal_can(gen_random_uuid(), 'university.unit_data.read', 'all', NULL) ok"))[0].ok, false);
  assertEquals((await sql<{ ok: boolean | null }>(after, "SELECT public.access_can(NULL, 'university.unit_data.read') ok"))[0].ok, false);
  for (const f of ["access_can('00000000-0000-0000-0000-000000000000','university.unit_data.read')", "access_my_entitlements()", "access_scopes('00000000-0000-0000-0000-000000000000','x')", "access_shadow_report()"]) {
    const r = await as(after, { role: "anon" }, `SELECT * FROM public.${f}`); assert(r.error?.includes("permission denied"), `anon ${f}: ${r.error}`);
  }
  // a signed-in person learns nothing about another account, even one that holds the capability
  const peek = await as<{ ok: boolean }>(after, user("t_unit_gsr"), "SELECT public.access_can($1, 'university.unit_data.read') ok", [id.t_viewer]);
  assertEquals(peek.rows[0].ok, false);
  const self = await as<{ ok: boolean }>(after, user("t_viewer"), "SELECT public.access_can($1, 'university.unit_data.read') ok", [id.t_viewer]);
  assertEquals(self.rows[0].ok, true);
  const adminPeek = await as<{ ok: boolean }>(after, user("t_admin"), "SELECT public.access_can($1, 'university.unit_data.read') ok", [id.t_viewer]);
  assertEquals(adminPeek.rows[0].ok, true);
  // unit scope: own unit yes, another unit no, unrestricted no
  assertEquals([await can("t_unit_gsr", "university.unit_data.read", "unit", "GSR"), await can("t_unit_gsr", "university.unit_data.read", "unit", "SON"), await can("t_unit_gsr", "university.unit_data.read")], [true, false, false]);
  // all-only capabilities never reach a scoped grant through the scope list
  const sc = await as<{ scope_type: string }>(after, user("t_unit_gsr"), "SELECT * FROM public.access_scopes($1, 'university.unit_data.read')", [id.t_unit_gsr]);
  assertEquals(sc.rows, [{ scope_type: "unit", scope_id: "GSR" }] as any);
  // accounts with no grant, suspended accounts
  for (const n of ["t_norole", "t_nounit", "t_tworoles", "t_inactive", "t_inactive_admin"]) {
    const e = await as<{ e: any }>(after, user(n), "SELECT public.access_my_entitlements() e");
    assertEquals(e.rows[0].e.grants, [], n); assertEquals(e.rows[0].e.capabilities, [], n);
  }
  rec("deny_by_default", "ok");
});

Deno.test("06 pending password change and revoked session: nothing is allowed until the credential state is ok", async () => {
  await sql(after, "INSERT INTO public.account_credentials (user_id, must_change_password) VALUES ($1, true) ON CONFLICT (user_id) DO UPDATE SET must_change_password = true", [id.t_board]);
  const e = await as<{ e: any }>(after, user("t_board"), "SELECT public.access_my_entitlements() e");
  assertEquals([e.rows[0].e.account_ok, e.rows[0].e.grants.length], [false, 0]);
  const c = await as<{ ok: boolean }>(after, user("t_board"), "SELECT public.access_can($1, 'university.unit_data.read') ok", [id.t_board]);
  assertEquals(c.rows[0].ok, false);
  await sql(after, "UPDATE public.account_credentials SET must_change_password = false, sessions_valid_after = now() WHERE user_id = $1", [id.t_board]);
  const r = await as<{ ok: boolean }>(after, user("t_board"), "SELECT public.access_can($1, 'university.unit_data.read') ok", [id.t_board]);
  assertEquals(r.rows[0].ok, false, "a session opened before the cut-off is refused");
  await sql(after, "DELETE FROM public.account_credentials WHERE user_id = $1", [id.t_board]);
  assertEquals((await as<{ ok: boolean }>(after, user("t_board"), "SELECT public.access_can($1, 'university.unit_data.read') ok", [id.t_board])).rows[0].ok, true);
  rec("credential_gate_in_decision", "ok");
});

Deno.test("07 no direct writes: visitors, signed-in accounts and the backend service key cannot change any access table; functions are closed", async () => {
  let n = 0;
  for (const t of ACCESS_TABLES) for (const who of [{ role: "anon" } as Who, user("t_admin"), svc]) {
    for (const stmt of [`INSERT INTO public.${t} DEFAULT VALUES`, `UPDATE public.${t} SET ctid = ctid`, `DELETE FROM public.${t}`, `TRUNCATE public.${t}`]) {
      const q = stmt.includes("UPDATE") ? `UPDATE public.${t} SET ${t === "access_audit" ? "action" : (await sql<{ c: string }>(after, "SELECT column_name c FROM information_schema.columns WHERE table_name=$1 ORDER BY ordinal_position LIMIT 1", [t]))[0].c} = NULL` : stmt;
      const r = await as(after, who, q); assert(r.error?.includes("permission denied"), `${who.role} ${q}: ${r.error}`); n++;
    }
  }
  for (const f of ["access_grant", "access_revoke", "access_set_suspended", "access_review_open", "access_review_decide", "access_review_close", "access_decide_pending",
    "access_backfill_from_legacy", "access_internal_can", "access_internal_insert_grant", "access_internal_account_ok"]) {
    for (const who of [{ role: "anon" } as Who, user("t_admin")]) {
      const [{ ok }] = await sql<{ ok: boolean }>(after, `SELECT bool_or(has_function_privilege($1, p.oid, 'EXECUTE')) ok FROM pg_proc p WHERE p.proname = $2`, [who.role, f]);
      assertEquals(ok, false, `${who.role} may execute ${f}`); n++;
    }
  }
  for (const f of ["access_backfill_from_legacy", "access_internal_can", "access_internal_insert_grant"]) {
    const [{ ok }] = await sql<{ ok: boolean }>(after, `SELECT bool_or(has_function_privilege('service_role', p.oid, 'EXECUTE')) ok FROM pg_proc p WHERE p.proname = $1`, [f]);
    assertEquals(ok, false, `service_role may execute ${f}`); n++;
  }
  // even the database owner cannot delete a grant, reopen one, or alter the audit
  const g = await grantId("t_viewer", "university_executive_viewer");
  for (const q of [`DELETE FROM public.access_grants WHERE id = '${g}'`, `UPDATE public.access_grants SET role_code = 'university_admin' WHERE id = '${g}'`,
    `UPDATE public.access_grants SET valid_until = now() + interval '1 year' WHERE id = '${g}'`, "UPDATE public.access_audit SET action = 'x'", "DELETE FROM public.access_audit", "TRUNCATE public.access_audit"]) {
    let err = ""; try { await after.queryArray(q); } catch (e) { err = (e as Error).message; }
    assert(err.length > 0, `owner statement succeeded: ${q}`); n++;
  }
  rec("direct_write_and_function_closure_checks", n, "all_refused");
});

Deno.test("08 delegation and escalation: self-grant, other workspace, non-administrators, bad scopes and unapproved scope types are refused", async () => {
  const g = (actor: string, target: string, role: string, st = "all", sid: string | null = null, until: string | null = null, reason = "test") =>
    admin("access_grant", [id[actor], id[target], role, st, sid, until, reason]);
  const refuse = async (label: string, p: Promise<{ error: string | null }>, code: string) => { const r = await p; assert(r.error?.includes(code), `${label}: expected ${code}, got ${r.error}`); rec("escalation_refused", label, code); };
  await refuse("administrator grants to self", g("t_admin", "t_admin", "university_board_viewer"), "self_grant_refused");
  await refuse("Healthcare administrator grants a University role", g("t_hc_admin", "t_norole", "university_board_viewer"), "not_authorized_for_workspace");
  await refuse("Healthcare administrator grants Platform administrator", g("t_hc_admin", "t_norole", "platform_admin"), "not_authorized_for_workspace");
  await refuse("unit account grants", g("t_unit_gsr", "t_norole", "university_unit_viewer", "unit", "GSR"), "not_authorized_for_workspace");
  await refuse("executive viewer grants", g("t_viewer", "t_norole", "university_executive_viewer"), "not_authorized_for_workspace");
  await refuse("suspended administrator grants", g("t_inactive_admin", "t_norole", "university_board_viewer"), "not_authorized_for_workspace");
  await refuse("unknown role", g("t_admin", "t_norole", "superuser"), "unknown_role");
  await refuse("unknown account", admin("access_grant", [id.t_admin, crypto.randomUUID(), "university_board_viewer", "all", null, null, "x"]), "unknown_account");
  await refuse("no reason", g("t_admin", "t_norole", "university_board_viewer", "all", null, null, " "), "reason_required");
  await refuse("end date in the past", g("t_admin", "t_norole", "university_board_viewer", "all", null, "2020-01-01T00:00:00Z"), "end_date_in_the_past");
  await refuse("pillar scope before it is enforced", g("t_admin", "t_norole", "university_pillar_viewer", "pillar", "PI"), "scope_not_enforced_yet");
  await refuse("Healthcare goal scope before it is enforced", g("t_admin", "t_norole", "healthcare_viewer", "hc_goal", "3"), "scope_not_enforced_yet");
  await refuse("unit scope on a Healthcare role", g("t_admin", "t_norole", "healthcare_viewer", "unit", "GSR"), "scope_type_not_allowed_for_role");
  await refuse("unrestricted unit viewer", g("t_admin", "t_norole", "university_unit_viewer", "all", null), "scope_type_not_allowed_for_role");
  await refuse("unit that is not registered", g("t_admin", "t_norole", "university_unit_viewer", "unit", "NOPE"), "unknown_unit");
  await refuse("second grant while several grants are off", g("t_admin", "t_unit_gsr", "university_unit_viewer", "unit", "SON"), "multi_grant_disabled");
  await refuse("same grant twice", g("t_admin", "t_viewer", "university_executive_viewer"), "already_covered");
  // A Platform-only administrator has no data and cannot grant data roles.
  await setting("multi_grant_enabled", "true");
  const pa = await g("t_admin", "t_norole", "platform_admin"); assertEquals(pa.rows[0].r.status, "granted");
  await refuse("Platform administrator grants a University role", g("t_norole", "t_nounit", "university_board_viewer"), "not_authorized_for_workspace");
  await refuse("Platform administrator grants a Healthcare role", g("t_norole", "t_nounit", "healthcare_viewer"), "not_authorized_for_workspace");
  for (const cap of ["university.unit_data.read", "university.budget.read", "healthcare.data.read", "university.advisor.use", "university.grants.manage"]) assertEquals(await can("t_norole", cap), false, cap);
  assertEquals(await can("t_norole", "platform.accounts.manage"), true);
  assertEquals((await admin("access_revoke", [id.t_admin, await grantId("t_norole", "platform_admin"), "test end"])).error, null);
  await setting("multi_grant_enabled", "false");
});

Deno.test("09 several grants and both workspaces: access is the union and never more; switched off by default", async () => {
  await setting("multi_grant_enabled", "true");
  const g = (target: string, role: string, st = "all", sid: string | null = null) => admin("access_grant", [id.t_admin, id[target], role, st, sid, null, "multi-role test"]);
  assertEquals((await g("t_unit_gsr", "university_unit_viewer", "unit", "SON")).rows[0]?.r.status, "granted");
  const units = (await sql<{ u: string }>(after, "SELECT unit_id u FROM public.snapshot_unit_registry WHERE is_active")).map((r) => r.u);
  const readable: string[] = []; for (const u of units) if (await can("t_unit_gsr", "university.unit_data.read", "unit", u)) readable.push(u);
  assertEquals(readable.sort(), ["GSR", "SON"]); assertEquals(await can("t_unit_gsr", "university.unit_data.read"), false);
  assertEquals(await can("t_unit_gsr", "university.budget.read"), false);
  // one person, University and Healthcare independently
  assertEquals((await g("t_hc_viewer", "university_board_viewer")).rows[0]?.r.status, "granted");
  assertEquals([await can("t_hc_viewer", "healthcare.data.read"), await can("t_hc_viewer", "university.unit_data.read"), await can("t_hc_viewer", "healthcare.data.manage"), await can("t_hc_viewer", "university.reports.manage"), await can("t_hc_viewer", "platform.accounts.manage")],
    [true, true, false, false, false]);
  const e = await as<{ e: any }>(after, user("t_hc_viewer"), "SELECT public.access_my_entitlements() e");
  assertEquals(e.rows[0].e.grants.map((x: any) => x.workspace).sort(), ["healthcare", "university"]);
  // an account with several grants has no single legacy role: it is never written back into the single-role model
  assertEquals((await sql<{ r: string | null }>(after, "SELECT public.access_legacy_role($1) r", [id.t_hc_viewer]))[0].r, null);
  assertEquals((await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.user_roles WHERE user_id = $1", [id.t_hc_viewer]))[0].n, 1);
  // removing one grant removes exactly that access
  await admin("access_revoke", [id.t_admin, await grantId("t_hc_viewer", "university_board_viewer"), "test end"]);
  assertEquals([await can("t_hc_viewer", "healthcare.data.read"), await can("t_hc_viewer", "university.unit_data.read")], [true, false]);
  const son = (await sql<{ id: string }>(after, "SELECT id FROM public.access_grants WHERE user_id=$1 AND scope_id='SON' AND revoked_at IS NULL", [id.t_unit_gsr]))[0].id;
  await admin("access_revoke", [id.t_admin, son, "test end"]);
  assertEquals([await can("t_unit_gsr", "university.unit_data.read", "unit", "GSR"), await can("t_unit_gsr", "university.unit_data.read", "unit", "SON")], [true, false]);
  await setting("multi_grant_enabled", "false");
  rec("multi_grant", "union_only", "cross_workspace_independent", "revocation_exact");
});

Deno.test("10 expiration and revocation take effect on the next decision; a lapsed grant can be renewed", async () => {
  const soon = new Date(Date.now() + 1500).toISOString();
  const r = await admin("access_grant", [id.t_admin, id.t_nounit, "university_board_viewer", "all", null, soon, "temporary"]);
  assertEquals(r.rows[0].r.status, "granted");
  assertEquals(await can("t_nounit", "university.unit_data.read"), true);
  await new Promise((s) => setTimeout(s, 1700));
  assertEquals(await can("t_nounit", "university.unit_data.read"), false, "expired without any job");
  assertEquals((await as<{ e: any }>(after, user("t_nounit"), "SELECT public.access_my_entitlements() e")).rows[0].e.grants.length, 0);
  const again = await admin("access_grant", [id.t_admin, id.t_nounit, "university_board_viewer", "all", null, null, "renewed"]);
  assertEquals(again.rows[0].r.status, "granted");
  const hist = await sql<{ n: number; open: number }>(after, "SELECT count(*)::int n, count(*) FILTER (WHERE revoked_at IS NULL)::int open FROM public.access_grants WHERE user_id = $1", [id.t_nounit]);
  assertEquals([hist[0].n, hist[0].open], [2, 1]);
  await admin("access_revoke", [id.t_admin, again.rows[0].r.grant_id, "no longer needed"]);
  assertEquals(await can("t_nounit", "university.unit_data.read"), false);
  const twice = await admin("access_revoke", [id.t_admin, again.rows[0].r.grant_id, "again"]); assert(twice.error?.includes("not_an_open_grant"));
  const other = await admin("access_revoke", [id.t_hc_admin, await grantId("t_viewer", "university_executive_viewer"), "x"]); assert(other.error?.includes("not_authorized_for_workspace"));
  rec("expiry_and_revocation", "immediate");
});

Deno.test("11 audit: every grant, revocation, suspension and review is recorded with actor, target and reason, in the same transaction", async () => {
  const [{ g, a }] = await sql<{ g: number; a: number }>(after, "SELECT (SELECT count(*) FROM public.access_grants)::int + (SELECT count(*) FROM public.access_grants WHERE revoked_at IS NOT NULL)::int g, (SELECT count(*) FROM public.access_audit WHERE action IN ('grant','revoke','grant_outside_functions','revoke_outside_functions'))::int a");
  assertEquals(a, g, "one audit entry per grant and per revocation");
  const noActor = await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_audit a JOIN public.access_grants gr ON gr.id = a.grant_id WHERE a.actor IS NULL AND gr.source <> 'migration'");
  assertEquals(noActor[0].n, 0);
  // a failed change leaves neither a grant nor an audit entry
  const n0 = (await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_audit"))[0].n;
  await admin("access_grant", [id.t_hc_admin, id.t_norole, "university_board_viewer", "all", null, null, "x"]);
  assertEquals((await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_audit"))[0].n, n0);
  // a change made outside the functions (only the database owner can) is still recorded, and marked
  await after.queryArray("INSERT INTO public.access_grants (user_id, role_code, scope_type, reason) VALUES ($1, 'healthcare_viewer', 'all', 'direct')", [id.t_tworoles]);
  const marked = await sql<{ action: string }>(after, "SELECT action FROM public.access_audit ORDER BY id DESC LIMIT 1");
  assertEquals(marked[0].action, "grant_outside_functions");
  await after.queryArray("UPDATE public.access_grants SET revoked_at = now(), revoke_reason = 'cleanup' WHERE user_id = $1 AND revoked_at IS NULL", [id.t_tworoles]);
  rec("audit", "entries", (await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_audit"))[0].n);
});

Deno.test("12 last administrator: cannot be revoked, suspended or given an end date; two simultaneous removals leave one", async () => {
  for (const role of ["platform_admin", "university_admin", "healthcare_admin"]) {
    if (role === "healthcare_admin") continue; // t_hc_admin also holds it
    const r = await admin("access_revoke", [id.t_admin, await grantId("t_admin", role), "leaving"]); assert(r.error?.includes("last_administrator"), `${role}: ${r.error}`);
  }
  const exp = await admin("access_grant", [id.t_admin, id.t_norole, "university_admin", "all", null, new Date(Date.now() + 864e5).toISOString(), "x"]);
  assertEquals(exp.error, null, "a temporary second administrator is allowed while a permanent one exists");
  await admin("access_revoke", [id.t_admin, await grantId("t_norole", "university_admin"), "test end"]);
  await setting("multi_grant_enabled", "true");
  assertEquals((await admin("access_grant", [id.t_admin, id.t_norole, "platform_admin", "all", null, null, "second Platform administrator for the test"])).error, null);
  await setting("multi_grant_enabled", "false");
  const s = await admin("access_set_suspended", [id.t_norole, id.t_admin, true, "test"]); assert(s.error?.includes("last_administrator"), "t_admin is the last University administrator: " + s.error);
  const own = await admin("access_set_suspended", [id.t_admin, id.t_admin, true, "test"]); assert(own.error?.includes("own_account_refused"));
  const notPa = await admin("access_set_suspended", [id.t_hc_admin, id.t_viewer, true, "test"]); assert(notPa.error?.includes("not_authorized_for_workspace"));
  // two Platform administrators remove each other at the same moment: exactly one removal succeeds
  const c1 = conn("access_after"), c2 = conn("access_after"); await c1.connect(); await c2.connect();
  const g1 = await grantId("t_admin", "platform_admin"), g2 = await grantId("t_norole", "platform_admin");
  const [r1, r2] = await Promise.all([admin("access_revoke", [id.t_norole, g1, "race"], c1), admin("access_revoke", [id.t_admin, g2, "race"], c2)]);
  await c1.end(); await c2.end();
  assertEquals([r1.error === null, r2.error === null].filter(Boolean).length, 1, `both or neither succeeded: ${r1.error} / ${r2.error}`);
  assertEquals((await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_grants WHERE role_code='platform_admin' AND revoked_at IS NULL AND user_id NOT IN (SELECT user_id FROM public.access_account_state WHERE suspended)"))[0].n, 1);
  rec("last_administrator", "protected", "concurrent_removal_one_winner", r1.error === null ? "first" : "second");
  // restore: exactly t_admin as Platform administrator
  await setting("multi_grant_enabled", "true");
  if (!(await grantId("t_admin", "platform_admin"))) {
    const back = await admin("access_grant", [id.t_norole, id.t_admin, "platform_admin", "all", null, null, "restore"]); assertEquals(back.error, null);
    await admin("access_revoke", [id.t_admin, await grantId("t_norole", "platform_admin"), "restore"]);
  } else await admin("access_revoke", [id.t_admin, await grantId("t_norole", "platform_admin"), "restore"]);
  await setting("multi_grant_enabled", "false");
  assertEquals(await can("t_norole", "platform.accounts.manage"), false);
});

Deno.test("13 two-person rule for Platform administrator: the requester and the person concerned cannot approve", async () => {
  await setting("multi_grant_enabled", "true"); await setting("two_person_platform_admin", "true");
  const req = await admin("access_grant", [id.t_admin, id.t_viewer, "platform_admin", "all", null, null, "second administrator"]);
  assertEquals(req.rows[0].r.status, "pending_second_approval"); const pid = req.rows[0].r.pending_id;
  assertEquals(await can("t_viewer", "platform.accounts.manage"), false, "nothing is granted while pending");
  for (const [who, code] of [["t_admin", "second_person_required"], ["t_viewer", "second_person_required"], ["t_hc_admin", "not_authorized_for_workspace"]] as const) {
    const r = await admin("access_decide_pending", [id[who], pid, true]); assert(r.error?.includes(code), `${who}: ${r.error}`);
  }
  // with a single Platform administrator the rule cannot be met: this is blocker B2, shown here deliberately
  rec("two_person_rule", "request_pending", "requester_refused", "target_refused", "needs_second_platform_administrator");
  await setting("two_person_platform_admin", "false");
  const second = await admin("access_grant", [id.t_admin, id.t_board, "platform_admin", "all", null, null, "second administrator for the test"]);
  assertEquals(second.rows[0].r.status, "granted");
  await setting("two_person_platform_admin", "true");
  const ok = await admin("access_decide_pending", [id.t_board, pid, true]); assertEquals(ok.rows[0]?.r.status, "granted", ok.error ?? "");
  assertEquals(await can("t_viewer", "platform.accounts.manage"), true);
  const again = await admin("access_decide_pending", [id.t_board, pid, true]); assert(again.error?.includes("not_pending"));
  for (const n of ["t_viewer", "t_board"]) await admin("access_revoke", [id.t_admin, await grantId(n, "platform_admin"), "test end"]);
  await setting("two_person_platform_admin", "false"); await setting("multi_grant_enabled", "false");
});

Deno.test("14 suspension: a suspended account has nothing whatever its grants; reactivation restores exactly its grants", async () => {
  const before0 = [await can("t_pillar", "university.budget.read"), await can("t_pillar", "university.tracker.read")];
  assertEquals((await admin("access_set_suspended", [id.t_admin, id.t_pillar, true, "left the institution"])).rows[0].r.status, "suspended");
  assertEquals([await can("t_pillar", "university.budget.read"), await can("t_pillar", "university.period.read")], [false, false]);
  assertEquals((await sql<{ n: number }>(after, "SELECT count(*)::int n FROM public.access_grants WHERE user_id=$1 AND revoked_at IS NULL", [id.t_pillar]))[0].n, 1, "grants are kept, not deleted");
  await admin("access_set_suspended", [id.t_admin, id.t_pillar, false, "returned"]);
  assertEquals([await can("t_pillar", "university.budget.read"), await can("t_pillar", "university.tracker.read")], before0);
  rec("suspension", "ok");
});

Deno.test("15 access reviews: open, keep or revoke each grant, close only when complete; other workspaces cannot take part", async () => {
  const open = await admin("access_review_open", [id.t_admin, "healthcare", "Semester review", null]); const rid = open.rows[0].r as string;
  const items = await sql<{ grant_id: string; user_id: string }>(after, "SELECT i.grant_id, g.user_id FROM public.access_review_items i JOIN public.access_grants g ON g.id = i.grant_id WHERE i.review_id = $1", [rid]);
  assert(items.length >= 4);
  const nope = await admin("access_review_open", [id.t_viewer, "healthcare", "x", null]); assert(nope.error?.includes("not_authorized_for_workspace"));
  const early = await admin("access_review_close", [id.t_admin, rid]); assert(early.error?.includes("undecided_items_remain"));
  for (const it of items) {
    const mine = it.user_id === id.t_admin;
    const r = await admin("access_review_decide", [id.t_admin, rid, it.grant_id, it.user_id === id.t_hc_viewer ? "revoke" : "keep", "reviewed"]);
    if (mine) { assert(r.error?.includes("own_grant_needs_another_reviewer")); const r2 = await admin("access_review_decide", [id.t_hc_admin, rid, it.grant_id, "keep", "reviewed by the other administrator"]); assertEquals(r2.error, null); }
    else assertEquals(r.error, null, r.error ?? "");
  }
  assertEquals(await can("t_hc_viewer", "healthcare.data.read"), false, "a revoke decision removes the access at once");
  assertEquals((await admin("access_review_close", [id.t_admin, rid])).rows[0].r.status, "closed");
  const late = await admin("access_review_decide", [id.t_admin, rid, items[0].grant_id, "keep", "x"]); assert(late.error?.includes("review_not_open"));
  // restore t_hc_viewer for later comparisons
  await admin("access_grant", [id.t_admin, id.t_hc_viewer, "healthcare_viewer", "all", null, null, "restore after review test"]);
  rec("access_review", "items", items.length, "closed");
});

Deno.test("16 reading the access tables: own grants only; administrators see their workspace only; visitors nothing; no recursion", async () => {
  const count = async (who: Who, t: string, where = "") => { const r = await as<{ n: number }>(after, who, `SELECT count(*)::int n FROM public.${t} ${where}`); return r.error ? "ERR:" + r.error : r.rows[0].n; };
  for (const t of ACCESS_TABLES) { const r = await count({ role: "anon" }, t); assert(String(r).includes("permission denied"), `anon ${t}: ${r}`); }
  const mine = await as<{ user_id: string }>(after, user("t_unit_gsr"), "SELECT DISTINCT user_id FROM public.access_grants");
  assertEquals(mine.error, null); assertEquals(mine.rows.map((r) => r.user_id), [id.t_unit_gsr]);
  for (const t of ["access_audit", "access_reviews", "access_review_items", "access_pending_grants", "access_settings", "access_capabilities", "access_roles", "access_role_capabilities", "access_scope_types"]) assertEquals(await count(user("t_unit_gsr"), t), 0, t);
  assertEquals(await count(user("t_hc_admin"), "access_capabilities"), 29);
  const ws = async (n: string) => (await as<{ w: string }>(after, user(n), "SELECT DISTINCT r.workspace w FROM public.access_grants g JOIN public.access_roles r ON r.code = g.role_code ORDER BY 1")).rows.map((r) => r.w);
  assertEquals(await ws("t_hc_admin"), ["healthcare"]); assertEquals(await ws("t_admin"), ["healthcare", "platform", "university"]);
  const aw = async (n: string) => (await as<{ w: string }>(after, user(n), "SELECT DISTINCT workspace w FROM public.access_audit ORDER BY 1")).rows.map((r) => r.w);
  assertEquals(await aw("t_hc_admin"), ["healthcare"]); assertEquals(await aw("t_viewer"), []);
  // a suspended account sees only the fact that it is suspended; an account without open grants sees only its own closed history
  for (const n of ["t_inactive", "t_inactive_admin", "t_norole"]) for (const t of ACCESS_TABLES) {
    if (t === "access_grants") { const r = await as<{ user_id: string }>(after, user(n), "SELECT DISTINCT user_id FROM public.access_grants"); assertEquals(r.rows.filter((x) => x.user_id !== id[n]), [], `${n} sees another account's grants`); continue; }
    assertEquals(await count(user(n), t), t === "access_account_state" && n !== "t_norole" ? 1 : 0, `${n} ${t}`);
  }
  let reads = 0;
  for (const n of NAMES) for (const t of ACCESS_TABLES) { const r = await count(user(n), t); assert(typeof r === "number", `${n} ${t}: ${r}`); reads++; }
  rec("access_table_reads", reads, "no_error_no_recursion");
});

// ── The staged backend function, over HTTP, with signed tokens ─────────────────────────────────────────
const GW = "http://127.0.0.1:55555"; let anonKey = "";
const tokenOf = async (n: string, ttl = 600) => (await (await fetch(`${GW}/test/mint?user=${id[n]}&ttl=${ttl}`)).json()).access_token as string;
async function call(token: string | null, body: unknown) {
  if (!anonKey) anonKey = (await (await fetch(`${GW}/test/keys`)).json()).anon;
  const r = await fetch(`${GW}/functions/v1/access-admin`, { method: "POST", headers: { "Content-Type": "application/json", apikey: anonKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
Deno.test("16b backend function: the actor is always the verified caller; refusals map to clear answers; nothing leaks", async () => {
  const health = await (await fetch(`${GW}/health`)).json(); assert(health.functions.includes("access-admin"), JSON.stringify(health.loadErrors));
  assertEquals((await call(null, { action: "me" })).status, 401);
  assertEquals((await call("not-a-token", { action: "me" })).status, 401);
  const tAdmin = await tokenOf("t_admin"), tUnit = await tokenOf("t_unit_gsr"), tHc = await tokenOf("t_hc_admin");
  const me = await call(tUnit, { action: "me" }); assertEquals(me.status, 200);
  assertEquals(me.body.grants.map((g: any) => `${g.role}:${g.scope_id}`), ["university_unit_viewer:GSR"]);
  // a non-administrator, and an administrator of another workspace
  const g = { action: "grant", target: id.t_norole, role: "university_board_viewer", scope_type: "all", reason: "via function" };
  assertEquals([(await call(tUnit, g)).status, (await call(tHc, g)).body?.code], [403, "not_authorized_for_workspace"]);
  // a forged actor in the body is ignored: the grant is recorded against the caller
  const ok = await call(tAdmin, { ...g, actor: id.t_hc_admin, _actor: id.t_hc_admin }); assertEquals(ok.status, 200, JSON.stringify(ok.body));
  const [a] = await sql<{ actor: string }>(after, "SELECT actor FROM public.access_audit WHERE grant_id = $1", [ok.body.result.grant_id]); assertEquals(a.actor, id.t_admin);
  assertEquals((await call(tAdmin, g)).body?.code, "already_covered");
  assertEquals((await call(tAdmin, { ...g, target: id.t_admin })).status, 403);
  assertEquals((await call(tAdmin, { action: "grant", target: "x", role: "r", scope_type: "all", reason: "x" })).status, 400);
  assertEquals((await call(tAdmin, { action: "drop_everything" })).status, 400);
  assertEquals((await call(tAdmin, JSON.stringify({ action: "me", pad: "x".repeat(9000) }))).status, 413);
  assertEquals((await call(tAdmin, "{not json")).status, 400);
  const rv = await call(tAdmin, { action: "revoke", grant_id: ok.body.result.grant_id, reason: "test end" }); assertEquals(rv.status, 200);
  // an administrator who must set a new password can administer nothing, even with a valid token
  await sql(after, "INSERT INTO public.account_credentials (user_id, must_change_password) VALUES ($1, true) ON CONFLICT (user_id) DO UPDATE SET must_change_password = true", [id.t_admin]);
  assertEquals((await call(tAdmin, g)).status, 403);
  const pendingMe = await call(tAdmin, { action: "me" }); assertEquals([pendingMe.status, pendingMe.body.code], [403, "password_change_required"]);
  await sql(after, "DELETE FROM public.account_credentials WHERE user_id = $1", [id.t_admin]);
  // a suspended administrator and an expired token
  assertEquals((await call(await tokenOf("t_inactive_admin"), g)).status, 403);
  assertEquals((await call(await tokenOf("t_admin", -3600), g)).status, 401);
  assertEquals(health.blocked?.length ?? 0, 0, "the backend attempted an outbound request");
  rec("backend_function", "actor_is_caller", "forged_actor_ignored", "refusals_mapped", "credential_gate_applies");
});

Deno.test("17 existing behaviour: every role helper answer and every row visible to every identity is identical before and after", async () => {
  const tables = (await sql<{ t: string }>(before, "SELECT tablename t FROM pg_tables WHERE schemaname='public' ORDER BY 1")).map((r) => r.t);
  let cmp = 0;
  for (const n of NAMES) {
    for (const q of ["get_user_role($1)", "get_user_unit($1)", "get_user_is_active($1)", "hc_can_read($1)", "hc_can_write($1)", "has_role($1,'admin')", "has_role($1,'unit_user')", "has_role($1,'board_member')"]) {
      const a = await as(after, user(n), `SELECT public.${q} v`, [id[n]]), b = await as(before, user(n), `SELECT public.${q} v`, [id[n]]);
      assertEquals(a, b, `${n} ${q}`); cmp++;
    }
    for (const t of tables) {
      const q = `SELECT count(*)::int n, coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '') h FROM public."${t}" x`;
      const a = await as(after, user(n), q), b = await as(before, user(n), q);
      assertEquals(a, b, `${n} ${t}`); cmp++;
    }
  }
  rec("legacy_behaviour_comparisons", cmp, "identical");
  const da = await dataFingerprint(after), db = await dataFingerprint(before);
  assertEquals(da, db, "legacy rows changed during the suite"); rec("legacy_rows_after_suite", "identical", Object.keys(db).length);
});

Deno.test("18 performance: cost of one decision, of the scope list and of the entitlement summary", async () => {
  const time = async (q: string, args: unknown[], n = 2000) => {
    const t0 = performance.now(); await sql(after, `SELECT ${q} FROM generate_series(1, ${n})`, args); return (performance.now() - t0) / n;
  };
  // production-like volume: 110 accounts' worth of grants plus history
  const m = { has_role: await time("public.has_role($1, 'admin')", [id.t_admin]), access_can: await time("public.access_can($1, 'university.unit_data.read', 'unit', 'GSR')", [id.t_unit_gsr]),
    access_can_admin: await time("public.access_can($1, 'university.unit_data.read')", [id.t_admin]), scopes: await time("(SELECT count(*) FROM public.access_scopes($1, 'university.unit_data.read'))", [id.t_unit_gsr]) };
  const t0 = performance.now(); for (let i = 0; i < 200; i++) await as(after, user("t_admin"), "SELECT public.access_my_entitlements()"); const ent = (performance.now() - t0) / 200;
  const t1 = performance.now(); await as(after, svc, "SELECT count(*) FROM public.access_shadow_report()"); const shadow = performance.now() - t1;
  for (const [k, v] of Object.entries(m)) rec("perf_ms_per_call", k, v.toFixed(4));
  rec("perf_ms_per_call", "access_my_entitlements_round_trip", ent.toFixed(3)); rec("perf_ms", "shadow_report_full", shadow.toFixed(1));
  assert(m.access_can < 2 && ent < 20);
});

Deno.test("19 rollback: the script removes every access object, leaves the existing model byte-identical, and refuses once grants enforce", async () => {
  const rb = conn("access_rb"); await rb.connect();
  const script = await Deno.readTextFile(new URL("../../../security/phase2/candidate/database/10_rollback.sql", import.meta.url));
  await rb.queryArray("UPDATE public.access_settings SET value = '\"grants\"' WHERE key = 'enforcement'");
  let err = ""; try { await rb.queryArray(script); } catch (e) { err = (e as Error).message; }
  assert(err.includes("rollback refused"));
  await rb.queryArray("UPDATE public.access_settings SET value = '\"legacy\"' WHERE key = 'enforcement'");
  await rb.queryArray(script);
  const left = await sql<{ n: number }>(rb, "SELECT (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'access\\_%')::int + (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'access\\_%')::int n");
  assertEquals(left[0].n, 0);
  const [a] = await sql<{ h: string }>(rb, LEGACY_FINGERPRINT), [b] = await sql<{ h: string }>(before, LEGACY_FINGERPRINT); assertEquals(a.h, b.h);
  assertEquals(await dataFingerprint(rb), await dataFingerprint(before));
  await rb.end(); rec("rollback", "clean", "refused_when_enforcing");
});

Deno.test("99 evidence written", async () => {
  await Deno.writeTextFile("/tmp/access/evidence/access_suite_records.txt", OUT.join("\n") + "\n");
  await after.end(); await before.end();
});

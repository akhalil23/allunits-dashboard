// Final integrated candidate: checks that need the real file-storage service, concurrent administration, session
// continuity and the rollback guard. Runs only against the local stacks built by setup.sh:
//   st_current   = the project as deployed, with a real storage service
//   st_candidate = the integrated candidate, with a real storage service
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { Client } from "https://deno.land/x/postgres@v0.19.3/mod.ts";

const PORT = { current: 55656, candidate: 55657 } as const;
type Stack = keyof typeof PORT;
const base = (s: Stack) => `http://127.0.0.1:${PORT[s]}`;
const HERE = new URL(".", import.meta.url).pathname;
const ROOT = `${HERE}../../../`;
const EV = "/tmp/integrated/evidence";
const OUT: string[] = [];
const rec = (...c: unknown[]) => OUT.push(c.join("|"));
const SUMMARY: Record<string, unknown> = {};
const WEAK = ["t_unit_son", "t_board", "t_pillar"];
const pw = (n: string) => (WEAK.includes(n) ? n : `Pw-${n}-1!`);
const ACCOUNTS = ["t_admin", "t_viewer", "t_board", "t_pillar", "t_unit_gsr", "t_unit_son", "t_hc_admin", "t_hc_exec", "t_hc_viewer", "t_inactive", "t_inactive_admin", "t_norole", "t_nounit", "t_tworoles", "t_fresh1"];
const IRREGULAR = ["t_nounit", "t_tworoles"];
const C: Stack = "candidate";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const denied = (status: number) => status === 400 || status === 401 || status === 403 || status === 404;

const keys: Record<string, { anon: string; service: string }> = {};
const email: Record<string, string> = {}; const ids: Record<string, string> = {};
const tokens: Record<string, Record<string, string>> = { current: {}, candidate: {} };
const db = (database: string) => new Client({ hostname: "127.0.0.1", port: 55532, user: "postgres", database, tls: { enabled: false } });
async function q<T = Record<string, unknown>>(database: string, sql: string, args: unknown[] = []) {
  const c = db(database); await c.connect();
  try { return (await c.queryObject<T>(sql, args)).rows; } finally { await c.end(); }
}
let ip = 0;
async function signIn(s: Stack, name: string, password = pw(name)) {
  const r = await fetch(`${base(s)}/auth/v1/token?grant_type=password`, { method: "POST",
    headers: { "Content-Type": "application/json", apikey: keys[s].anon, "X-Forwarded-For": `10.8.${(ip >> 8) & 255}.${ip++ & 255}` }, body: JSON.stringify({ email: email[name], password }) });
  const body = await r.json().catch(() => ({}));
  assertEquals(r.status, 200, `sign-in ${name} on ${s}: ${JSON.stringify(body).slice(0, 120)}`);
  return body as { access_token: string; refresh_token: string; user: { id: string } };
}
async function prepare() {
  if (keys.current) return;
  for (const p of await q<{ username: string; auth_email: string; user_id: string }>("int_st_candidate", "SELECT username, auth_email, user_id::text FROM public.profiles")) { email[p.username] = p.auth_email; ids[p.username] = p.user_id; }
  for (const s of ["current", "candidate"] as Stack[]) {
    keys[s] = await (await fetch(`${base(s)}/test/keys`)).json();
    for (const n of [...ACCOUNTS, "t_fresh2", "t_fresh3", "t_fresh4", "t_fresh5"]) tokens[s][n] = (await signIn(s, n)).access_token;
  }
}
type Res = { status: number; text: string; json: any; bytes: number };
async function http(s: Stack, path: string, method: string, token: string | null, body?: unknown, raw?: Uint8Array): Promise<Res> {
  const h: Record<string, string> = { apikey: keys[s].anon };
  if (token) h.Authorization = `Bearer ${token}`;
  if (raw) h["Content-Type"] = "application/pdf"; else if (body !== undefined) h["Content-Type"] = "application/json";
  const r = await fetch(`${base(s)}${path}`, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const buf = new Uint8Array(await r.arrayBuffer()); const text = new TextDecoder().decode(buf);
  let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: r.status, text, json, bytes: buf.length };
}
const tok = (s: Stack, who: string | null) => (who === null ? null : who === "service" ? keys[s].service : who === "public_key_only" ? keys[s].anon : who.includes(".") ? who : tokens[s][who]);
const fn = (s: Stack, name: string, who: string | null, body: unknown) => http(s, `/functions/v1/${name}`, "POST", tok(s, who), body ?? {});
const admin = (who: string, body: Record<string, unknown>) => fn(C, "access-admin", who, body);
const grant = (actor: string, target: string, role: string, scope_type = "all", scope_id: string | null = null, extra: Record<string, unknown> = {}) =>
  admin(actor, { action: "grant", target: ids[target], role, scope_type, scope_id, reason: "final integrated test", ...extra });
const openGrants = (name: string, database = "int_st_candidate") =>
  q<{ id: string; role_code: string; scope_id: string | null }>(database, "SELECT id::text, role_code, scope_id FROM public.access_grants WHERE user_id=$1 AND revoked_at IS NULL AND (valid_until IS NULL OR valid_until > now()) ORDER BY granted_at", [ids[name]]);
const revokeAll = async (actor: string, name: string) => { for (const g of await openGrants(name)) await admin(actor, { action: "revoke", grant_id: g.id, reason: "final integrated test: clean up" }); };
const setting = (who: string, key: string, on: boolean) => admin(who, { action: "set_setting", key, on });
const file = (s: Stack, who: string | null, name: string) => http(s, `/storage/v1/object/authenticated/reports/${name}`, "GET", tok(s, who));
const FILES = ["university/u.pdf", "pillar/p1.pdf", "orphan/not-listed.pdf"];
const PDF = (name: string) => new TextEncoder().encode(`%PDF-1.4 synthetic report file ${name}\n`);

// ── 1. The running services are the tested source ─────────────────────────────
async function fingerprint(dir: string) {
  const files: string[] = [];
  async function walk(d: string) { for await (const e of Deno.readDir(d)) { const p = `${d}/${e.name}`; if (e.isDirectory) await walk(p); else if (/\.(ts|json)$/.test(e.name)) files.push(p); } }
  await walk(dir); files.sort();
  const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
  const parts: string[] = [];
  for (const f of files) parts.push(`${f.slice(dir.length)}:${hex(await crypto.subtle.digest("SHA-256", await Deno.readFile(f)))}`);
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\n"))));
}
Deno.test("F01 every running backend was started by this setup and runs exactly the source on disk", async () => {
  const started = (await Deno.readTextFile("/tmp/integrated/setup_started")).trim();
  const live = await fingerprint(`${ROOT}supabase/functions`);
  const candidate = await fingerprint("/tmp/integrated/fn/full/supabase/functions");
  const cred = await fingerprint("/tmp/integrated/fn/cred/supabase/functions");
  const legacy = await fingerprint("/tmp/integrated/fn/legacy/supabase/functions");
  const expected: Record<number, [string, string]> = { 55651: ["legacy", legacy], 55652: ["current", live], 55653: ["candidate", candidate], 55654: ["mix_new_functions_old_rules", candidate],
    55655: ["mix_old_functions_new_rules", cred], 55656: ["st_current", live], 55657: ["st_candidate", candidate] };
  const pids = new Set<number>();
  for (const [port, [name, source]] of Object.entries(expected)) {
    const h = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
    assertEquals(h.name, name); assertEquals(h.source, source, `${name} runs other source than the files on disk`);
    assert(h.startedAt >= started, `${name} was started before this setup (${h.startedAt} < ${started})`);
    assertEquals(Object.keys(h.loadErrors).length, 0); pids.add(h.pid);
    rec("VERSION", name, "source", source.slice(0, 16), "started", h.startedAt, "pid", h.pid);
  }
  assertEquals(pids.size, 7, "seven separate processes");
  // The candidate overlay is the project functions + credential safeguards + Phase 2 + cut-over copies, nothing else.
  for (const [rel, src] of [["access-admin/index.ts", "security/phase2/candidate/supabase/functions/access-admin/index.ts"], ["get-snapshot/index.ts", "security/phase2/cutover/supabase/functions/get-snapshot/index.ts"],
    ["_shared/entitlements.ts", "security/phase2/candidate/supabase/functions/_shared/entitlements.ts"], ["fetch-gsr-data/index.ts", "supabase/functions/fetch-gsr-data/index.ts"]])
    assertEquals(await Deno.readTextFile(`/tmp/integrated/fn/full/supabase/functions/${rel}`), await Deno.readTextFile(`${ROOT}${src}`), rel);
  // The databases carry the scripts as they are on disk: the catalogue matches script 11, enforcement is on.
  const script11 = await Deno.readTextFile(`${ROOT}security/phase2/candidate/database/11_catalogue_and_backfill.sql`);
  const inScript = [...script11.matchAll(/^ \('([a-z_]+\.[a-z_.]+)','(?:platform|university|healthcare)','/gm)].map((m) => m[1]).sort();
  for (const d of ["int_candidate", "int_st_candidate"]) {
    assertEquals((await q<{ code: string }>(d, "SELECT code FROM public.access_capabilities ORDER BY code")).map((r) => r.code), inScript);
    assertEquals((await q<{ v: string }>(d, "SELECT value #>> '{}' v FROM public.access_settings WHERE key='enforcement'"))[0].v, "entitlements");
  }
  assertEquals(inScript.length, 29);
  const storage = (await Deno.readTextFile(`${EV}/storage_service_version.txt`)).trim();
  for (const port of [55676, 55677]) assertEquals((await fetch(`http://127.0.0.1:${port}/status`)).status, 200);
  rec("VERSION", storage);
  SUMMARY.services_checked = 7; SUMMARY.storage_service = storage;
});

// ── 2. Report files through a real storage service ────────────────────────────
Deno.test("F02 storage: the bucket is private; fixture files are stored through the service", async () => {
  await prepare();
  for (const s of ["current", "candidate"] as Stack[]) {
    const b = await http(s, "/storage/v1/bucket", "POST", keys[s].service, { id: "reports", name: "reports", public: false });
    assert(b.status === 200 || b.text.includes("already exists"), b.text);
    for (const f of FILES) assertEquals((await http(s, `/storage/v1/object/reports/${f}`, "POST", keys[s].service, undefined, PDF(f))).status, 200, f);
    const rules = await q<{ n: number }>(s === "current" ? "int_st_current" : "int_st_candidate", "SELECT count(*)::int n FROM pg_policies WHERE schemaname='storage' AND tablename='objects'");
    assertEquals(rules[0].n, 4, "the project's four report-file rules are on the real storage table");
    assertEquals((await q<{ public: boolean }>(s === "current" ? "int_st_current" : "int_st_candidate", "SELECT public FROM storage.buckets WHERE id='reports'"))[0].public, false);
    for (const f of FILES) {
      for (const path of [`/storage/v1/object/public/reports/${f}`, `/storage/v1/object/reports/${f}`, `/storage/v1/object/authenticated/reports/${f}`]) {
        const noToken = await fetch(`${base(s)}${path}`); await noToken.body?.cancel();
        assert(denied(noToken.status), `${s} ${path} without any credential → ${noToken.status}`);
      }
      for (const who of ["public_key_only"]) assert(denied((await file(s, who, f)).status), `${s} ${f} with the public key`);
      for (const bad of ["not-a-token", tokens[s].t_viewer.slice(0, -6) + "AAAAAA"]) {
        const r = await fetch(`${base(s)}/storage/v1/object/authenticated/reports/${f}`, { headers: { Authorization: `Bearer ${bad}` } }); await r.body?.cancel();
        assert(denied(r.status), `${s} ${f} with an invalid token → ${r.status}`);
      }
    }
    rec("STORAGE", s, "bucket private; no credential, public key, invalid and tampered tokens refused on every path", "ok");
  }
});
Deno.test("F03 storage: every identity downloads exactly the files it downloads today, byte for byte", async () => {
  let cells = 0, allowed = 0;
  for (const who of ACCOUNTS) for (const f of FILES) {
    const a = await file("current", who, f), b = await file(C, who, f);
    cells++; rec("FILE", who, f, "today", a.status, "candidate", b.status);
    if (IRREGULAR.includes(who)) assert(b.status === a.status || denied(b.status), `${who} ${f}: candidate opens more`);
    else assertEquals(b.status === 200, a.status === 200, `${who} ${f}: today ${a.status}, candidate ${b.status}`);
    if (b.status === 200) { allowed++; assertEquals(b.text, new TextDecoder().decode(PDF(f))); assertEquals(b.text, a.text); }
  }
  // Not trivially "nobody": the readers read, everyone else does not, the file without a report is never served.
  for (const w of ["t_viewer", "t_board", "t_pillar", "t_unit_gsr", "t_admin"]) for (const f of FILES.slice(0, 2)) assertEquals((await file(C, w, f)).status, 200, `${w} ${f}`);
  for (const w of ["t_hc_admin", "t_hc_exec", "t_hc_viewer", "t_norole", "t_inactive", "t_inactive_admin", "t_fresh1"]) for (const f of FILES) assert(denied((await file(C, w, f)).status), `${w} ${f}`);
  for (const w of ACCOUNTS.filter((a) => a !== "t_admin")) assert(denied((await file(C, w, FILES[2])).status), `${w} reads a file that belongs to no report`);
  // Listing follows the same rule.
  for (const who of ACCOUNTS) {
    const list = async (s: Stack) => { const r = await http(s, "/storage/v1/object/list/reports", "POST", tok(s, who), { prefix: "university", limit: 100 }); return r.status === 200 ? (r.json as any[]).map((o) => o.name).sort() : "refused"; };
    const a = await list("current"), b = await list(C);
    if (!IRREGULAR.includes(who)) assertEquals(b, a, `list as ${who}`); cells++;
  }
  SUMMARY.storage_download_cells = cells; SUMMARY.storage_downloads_allowed = allowed;
});
Deno.test("F04 storage: only report managers upload, replace or delete", async () => {
  for (const s of ["current", "candidate"] as Stack[]) {
    for (const who of ["t_viewer", "t_board", "t_pillar", "t_unit_gsr", "t_hc_admin", "t_norole", "t_inactive_admin", "public_key_only"]) {
      assert(denied((await http(s, "/storage/v1/object/reports/university/zz-not-allowed.pdf", "POST", tok(s, who), undefined, PDF("x"))).status), `${s} ${who} upload`);
      assert(denied((await http(s, "/storage/v1/object/reports/university/u.pdf", "PUT", tok(s, who), undefined, PDF("overwritten"))).status), `${s} ${who} replace`);
      const del = await http(s, "/storage/v1/object/reports", "DELETE", tok(s, who), { prefixes: ["university/u.pdf"] });
      assert(denied(del.status) || (Array.isArray(del.json) && del.json.length === 0), `${s} ${who} delete → ${del.status} ${del.text.slice(0, 80)}`);
    }
    assertEquals((await file(s, "t_viewer", "university/u.pdf")).text, new TextDecoder().decode(PDF("university/u.pdf")), "the file is unchanged");
    assertEquals((await http(s, "/storage/v1/object/reports/university/zz-admin.pdf", "POST", tok(s, "t_admin"), undefined, PDF("zz"))).status, 200);
    assert(denied((await file(s, "t_viewer", "university/zz-admin.pdf")).status), "a file without a report is not readable by a reader");
    // Same as today: the storage rule reaches a file through its report, so a file without one cannot be removed
    // through the storage service even by a manager. The app removes the file first and the report second.
    const orphan = await http(s, "/storage/v1/object/reports", "DELETE", tok(s, "t_admin"), { prefixes: ["university/zz-admin.pdf"] });
    assertEquals((orphan.json as any[] | null)?.length ?? 0, 0, "file without a report");
    const rep = await http(s, "/rest/v1/reports", "POST", tok(s, "t_admin"), { reporting_period: "mid_year", scope: "university", report_type: "full", title: "zz admin", file_path: "university/zz-admin.pdf", uploaded_by: ids.t_admin, academic_year: "2026-2027" });
    assert(rep.status < 300, rep.text);
    assertEquals((await file(s, "t_viewer", "university/zz-admin.pdf")).status, 200, "readable once its report exists");
    const del = await http(s, "/storage/v1/object/reports", "DELETE", tok(s, "t_admin"), { prefixes: ["university/zz-admin.pdf"] });
    assertEquals(del.status, 200); assertEquals((del.json as any[]).length, 1);
    assert((await http(s, "/rest/v1/reports?title=eq.zz%20admin", "DELETE", tok(s, "t_admin"))).status < 300);
    assert(denied((await file(s, "t_admin", "university/zz-admin.pdf")).status), "the file is gone");
    rec("STORAGE-WRITE", s, "8 non-managers refused upload, replace, delete; manager upload and delete work", "ok");
  }
});
const sign = (s: Stack, who: string, name: string, expiresIn: number) => http(s, `/storage/v1/object/sign/reports/${name}`, "POST", tok(s, who), { expiresIn });
const follow = async (s: Stack, signedURL: string) => { const r = await fetch(`${base(s)}/storage/v1${signedURL}`); const t = await r.text(); return { status: r.status, text: t }; };
Deno.test("F05 signed links: only a reader obtains one; it works without a session, cannot be altered and expires", async () => {
  for (const s of ["current", "candidate"] as Stack[]) {
    for (const who of ["t_hc_viewer", "t_norole", "t_inactive", "public_key_only"]) assert(denied((await sign(s, who, "university/u.pdf", 60)).status), `${s} ${who} obtains a link`);
    for (const who of ["t_viewer", "t_unit_gsr"]) assert(denied((await sign(s, who, "orphan/not-listed.pdf", 60)).status), `${s} ${who} link to a file without a report`);
    const link = await sign(s, "t_viewer", "university/u.pdf", 3);
    assertEquals(link.status, 200, link.text);
    const url: string = link.json.signedURL;
    const got = await follow(s, url);
    assertEquals(got.status, 200); assertEquals(got.text, new TextDecoder().decode(PDF("university/u.pdf")));
    // The link is for that one file: another name, a changed token or no token is refused.
    assert(denied((await follow(s, url.replace("university/u.pdf", "pillar/p1.pdf"))).status), "link reused for another file");
    assert(denied((await follow(s, url.slice(0, -5) + "AAAAA")).status), "altered token");
    assert(denied((await follow(s, url.split("?")[0])).status), "no token");
    await sleep(4200);
    assert(denied((await follow(s, url)).status), "expired link");
    rec("SIGNED", s, "issued to readers only; one file; altered or missing token refused; refused after expiry (3 s)", "ok");
  }
  SUMMARY.app_signed_link_lifetime_seconds = 3600;   // src/hooks/use-reports.ts today
  SUMMARY.candidate_signed_link_lifetime_seconds = 300; // from the cut-over (owner decision of 3 Dec 2026); asserted by the candidate's report-link test
});
Deno.test("F06 storage follows grants: revocation, end date, suspension and report removal stop downloads at once", async () => {
  assert(denied((await file(C, "t_fresh1", "university/u.pdf")).status));
  assertEquals((await grant("t_admin", "t_fresh1", "university_board_viewer")).status, 200);
  assertEquals((await file(C, "t_fresh1", "university/u.pdf")).status, 200, "the token issued before the grant works at once");
  const long = (await sign(C, "t_fresh1", "university/u.pdf", 8)).json.signedURL as string;
  assertEquals((await follow(C, long)).status, 200);
  await revokeAll("t_admin", "t_fresh1");
  assert(denied((await file(C, "t_fresh1", "university/u.pdf")).status), "download after revocation");
  assert(denied((await sign(C, "t_fresh1", "university/u.pdf", 60)).status), "new link after revocation");
  // A link issued before the revocation is a bearer link: it stays usable until it expires. Recorded as a limit.
  const still = (await follow(C, long)).status;
  rec("SIGNED-AFTER-REVOKE", "link issued before revocation", still, "until its own expiry");
  assertEquals(still, 200);
  await sleep(8500);
  assert(denied((await follow(C, long)).status), "the earlier link after its expiry");
  SUMMARY.signed_link_survives_revocation_until_expiry = true;
  // End date.
  assertEquals((await grant("t_admin", "t_fresh1", "university_executive_viewer", "all", null, { valid_until: new Date(Date.now() + 3000).toISOString() })).status, 200);
  assertEquals((await file(C, "t_fresh1", "pillar/p1.pdf")).status, 200);
  await sleep(3600);
  assert(denied((await file(C, "t_fresh1", "pillar/p1.pdf")).status), "download after the end date");
  // Suspension.
  assertEquals((await grant("t_admin", "t_fresh1", "university_executive_viewer")).status, 200);
  assertEquals((await file(C, "t_fresh1", "pillar/p1.pdf")).status, 200);
  assertEquals((await admin("t_admin", { action: "suspend", target: ids.t_fresh1, reason: "final integrated test" })).status, 200);
  assert(denied((await file(C, "t_fresh1", "pillar/p1.pdf")).status), "download while suspended");
  assert(denied((await sign(C, "t_fresh1", "pillar/p1.pdf", 60)).status), "link while suspended");
  assertEquals((await admin("t_admin", { action: "reactivate", target: ids.t_fresh1, reason: "final integrated test" })).status, 200);
  assertEquals((await file(C, "t_fresh1", "pillar/p1.pdf")).status, 200);
  await revokeAll("t_admin", "t_fresh1");
  // Removing the report hides its file from readers (the manager still reaches it to delete it).
  assertEquals((await http(C, "/storage/v1/object/reports/pillar/zz-temp.pdf", "POST", tok(C, "t_admin"), undefined, PDF("temp"))).status, 200);
  const rep = await http(C, "/rest/v1/reports", "POST", tok(C, "t_admin"), { reporting_period: "mid_year", scope: "per_pillar", report_type: "full", pillar: "PII", title: "zz temp", file_path: "pillar/zz-temp.pdf", uploaded_by: ids.t_admin, academic_year: "2026-2027" });
  assert(rep.status < 300, rep.text);
  assertEquals((await file(C, "t_viewer", "pillar/zz-temp.pdf")).status, 200);
  // The app's order: the file first, the report second. Either removal alone already hides the file from readers.
  assertEquals(((await http(C, "/storage/v1/object/reports", "DELETE", tok(C, "t_admin"), { prefixes: ["pillar/zz-temp.pdf"] })).json as any[]).length, 1);
  assert(denied((await file(C, "t_viewer", "pillar/zz-temp.pdf")).status), "removed file");
  assert((await http(C, "/rest/v1/reports?title=eq.zz%20temp", "DELETE", tok(C, "t_admin"))).status < 300);
  assert(denied((await file(C, "t_viewer", "university/zz-never.pdf")).status));
  rec("STORAGE-GRANTS", "grant, revocation, end date, suspension, reactivation, report removal each change downloads on the next request", "ok");
});

// ── 3. Concurrent administration ─────────────────────────────────────────────
const tally = (rs: Res[]) => { const t: Record<string, number> = {}; for (const r of rs) { const k = r.status === 200 ? "ok" : (r.json?.code ?? String(r.status)); t[k] = (t[k] ?? 0) + 1; } return t; };
Deno.test("F07 concurrent changes: the same request sent many times takes effect once; competing requests leave a valid state", async () => {
  const audit0 = (await q<{ m: number }>("int_st_candidate", "SELECT coalesce(max(id),0)::int m FROM public.access_audit"))[0].m;
  // Ten identical grants at once.
  const same = await Promise.all(Array.from({ length: 10 }, () => grant("t_admin", "t_fresh2", "university_board_viewer")));
  assertEquals(tally(same), { ok: 1, already_covered: 9 });
  assertEquals((await openGrants("t_fresh2")).length, 1);
  // Two different roles at once while several grants per account are off: one wins.
  const two = await Promise.all([grant("t_admin", "t_fresh3", "university_board_viewer"), grant("t_admin", "t_fresh3", "healthcare_viewer"), grant("t_hc_admin", "t_fresh3", "healthcare_executive_viewer")]);
  assertEquals(tally(two).ok, 1, JSON.stringify(tally(two))); assertEquals(tally(two).multi_grant_disabled, 2);
  assertEquals((await openGrants("t_fresh3")).length, 1);
  // Six revocations of one grant at once.
  const g = (await openGrants("t_fresh2"))[0].id;
  const rev = await Promise.all(Array.from({ length: 6 }, () => admin("t_admin", { action: "revoke", grant_id: g, reason: "final integrated test: concurrent" })));
  assertEquals(tally(rev), { ok: 1, not_an_open_grant: 5 });
  // A grant and a suspension of the same account at once: both are recorded, and the account is closed.
  const both = await Promise.all([grant("t_admin", "t_fresh2", "university_executive_viewer"), admin("t_admin", { action: "suspend", target: ids.t_fresh2, reason: "final integrated test: concurrent" })]);
  assertEquals(both.map((r) => r.status), [200, 200]);
  assert(denied((await fn(C, "get-snapshot", "t_fresh2", { kind: "all-units" })).status), "suspended wins over the grant");
  assertEquals((await admin("t_admin", { action: "reactivate", target: ids.t_fresh2, reason: "final integrated test" })).status, 200);
  assertEquals((await fn(C, "get-snapshot", "t_fresh2", { kind: "all-units" })).status, 200);
  // Two Platform administrators remove each other at once: never zero administrators.
  await revokeAll("t_admin", "t_fresh4");
  assertEquals((await grant("t_admin", "t_fresh4", "platform_admin")).status, 200);
  const mine = (await openGrants("t_admin")).find((x) => x.role_code === "platform_admin")!.id, theirs = (await openGrants("t_fresh4"))[0].id;
  const duel = await Promise.all([admin("t_admin", { action: "revoke", grant_id: theirs, reason: "duel" }), admin("t_fresh4", { action: "revoke", grant_id: mine, reason: "duel" })]);
  const left = await q<{ user_id: string }>("int_st_candidate", "SELECT user_id::text FROM public.access_grants WHERE role_code='platform_admin' AND revoked_at IS NULL AND user_id = ANY($1)", [[ids.t_admin, ids.t_fresh4]]);
  assertEquals(duel.filter((r) => r.status === 200).length, 1, JSON.stringify(duel.map((r) => r.json?.code ?? r.status)));
  assertEquals(left.length, 1, "exactly one of the two active Platform administrators is left");
  rec("CONCURRENT", "mutual revocation of the two Platform administrators", "one succeeded, one refused", duel.map((r) => r.json?.code ?? "ok").join(","));
  if (left[0].user_id !== ids.t_admin) {   // put the test administrator back so later checks start from the same state
    assertEquals((await setting("t_fresh4", "multi_grant_enabled", true)).status, 200);
    assertEquals((await grant("t_fresh4", "t_admin", "platform_admin")).status, 200);
    assertEquals((await setting("t_admin", "multi_grant_enabled", false)).status, 200);
  }
  await revokeAll("t_admin", "t_fresh4"); await revokeAll("t_admin", "t_fresh2"); await revokeAll("t_admin", "t_fresh3");
  // Every change that took effect has exactly one audit entry with its actor; refused requests left none.
  const a = await q<{ action: string; n: number; anonymous: number }>("int_st_candidate", "SELECT action, count(*)::int n, count(*) FILTER (WHERE actor IS NULL)::int anonymous FROM public.access_audit WHERE id > $1 GROUP BY 1", [audit0]);
  assert(a.every((x) => x.anonymous === 0), "a change without an actor");
  const grantsMade = (await q<{ n: number }>("int_st_candidate", "SELECT count(*)::int n FROM public.access_grants g WHERE EXISTS (SELECT 1 FROM public.access_audit a WHERE a.id > $1 AND a.grant_id = g.id AND a.action = 'grant')", [audit0]))[0].n;
  assertEquals(a.find((x) => x.action === "grant")!.n, grantsMade, "one audit entry per grant");
  const dup = await q("int_st_candidate", "SELECT 1 FROM public.access_grants WHERE revoked_at IS NULL AND (valid_until IS NULL OR valid_until > now()) GROUP BY user_id, role_code, scope_type, scope_id HAVING count(*) > 1");
  assertEquals(dup.length, 0, "no duplicate open grant anywhere");
  SUMMARY.concurrency = { identical_grants: tally(same), competing_roles: tally(two), identical_revocations: tally(rev), administrator_duel_survivors: 1 };
  rec("CONCURRENT", "10 identical grants → 1; competing roles → 1; 6 revocations → 1; grant+suspension → closed; audit one entry per change", "ok");
});

// ── 4. Session continuity ────────────────────────────────────────────────────
Deno.test("F08 a session continues across changes of access: no new sign-in is needed, and none is forced", async () => {
  const s = await signIn(C, "t_fresh5"); const t = s.access_token;
  const user = async (token: string) => (await http(C, "/auth/v1/user", "GET", token)).status;
  const data = async (token: string) => (await fn(C, "get-snapshot", token, { kind: "all-units" })).status;
  const hc = async (token: string) => (await http(C, "/rest/v1/hc_goals?select=code", "GET", token)).json?.length ?? -1;
  const me = async (token: string) => ((await admin(token, { action: "me" })).json?.grants ?? []).map((g: any) => g.role).sort();
  assert(denied(await data(t))); assertEquals(await me(t), []);
  assertEquals((await grant("t_admin", "t_fresh5", "university_board_viewer")).status, 200);
  assertEquals(await data(t), 200, "the grant applies to the session already open"); assertEquals(await me(t), ["university_board_viewer"]);
  const renewed = await http(C, "/auth/v1/token?grant_type=refresh_token", "POST", null, { refresh_token: s.refresh_token });
  assertEquals(renewed.status, 200); const t2: string = renewed.json.access_token;
  assertEquals(await data(t2), 200, "a renewed session carries the same access");
  // A second workspace is added, then the first is removed: the session stays, the access follows.
  assertEquals((await setting("t_admin", "multi_grant_enabled", true)).status, 200);
  assertEquals((await grant("t_hc_admin", "t_fresh5", "healthcare_viewer")).status, 200);
  assertEquals(await me(t2), ["healthcare_viewer", "university_board_viewer"]); assertEquals(await hc(t2), 2); assertEquals(await data(t2), 200);
  const uni = (await openGrants("t_fresh5")).find((g) => g.role_code === "university_board_viewer")!.id;
  assertEquals((await admin("t_admin", { action: "revoke", grant_id: uni, reason: "final integrated test" })).status, 200);
  assert(denied(await data(t2)), "University refused in the same session"); assertEquals(await hc(t2), 2, "Healthcare untouched"); assertEquals(await user(t2), 200, "still signed in");
  // Switching several grants off again does not take away what a person already holds.
  assertEquals((await grant("t_admin", "t_fresh5", "university_board_viewer")).status, 200);
  assertEquals((await setting("t_admin", "multi_grant_enabled", false)).status, 200);
  assertEquals(await me(t2), ["healthcare_viewer", "university_board_viewer"]); assertEquals(await data(t2), 200); assertEquals(await hc(t2), 2);
  assertEquals((await grant("t_admin", "t_fresh5", "university_pillar_viewer")).json?.code, "multi_grant_disabled", "no further grant while the switch is off");
  // Suspension closes everything without ending the session; reactivation restores it without a new sign-in.
  assertEquals((await admin("t_admin", { action: "suspend", target: ids.t_fresh5, reason: "final integrated test" })).status, 200);
  assert(denied(await data(t2))); assertEquals(await hc(t2), 0); assertEquals(await user(t2), 200);
  assertEquals((await admin(t2, { action: "me" })).json.account_ok, false);
  assertEquals((await admin("t_admin", { action: "reactivate", target: ids.t_fresh5, reason: "final integrated test" })).status, 200);
  assertEquals(await data(t2), 200); assertEquals(await hc(t2), 2);
  // Other people's sessions were never touched by any of this.
  assertEquals(await data(tokens[C].t_viewer), 200); assertEquals(await hc(tokens[C].t_hc_viewer), 2);
  // Sign-out ends the session whatever the grants say.
  await http(C, "/auth/v1/logout?scope=local", "POST", t2);
  assert(denied(await data(t2)));
  await revokeAll("t_admin", "t_fresh5");
  assertEquals((await q<{ v: string }>("int_st_candidate", "SELECT value::text v FROM public.access_settings WHERE key='multi_grant_enabled'"))[0].v, "false");
  rec("SESSION", "grant, second workspace, revocation, switch off, suspension, reactivation all apply to the open session; sign-out ends it", "ok");
});

// ── 5. Rollback before and after several grants per account ───────────────────
const POLICIES = `SELECT md5(string_agg(x, '|' ORDER BY x)) h, count(*)::int n FROM (
  SELECT schemaname || ':' || tablename || ':' || policyname || ':' || permissive || ':' || cmd || ':' || roles::text || ':' || coalesce(qual,'') || ':' || coalesce(with_check,'') x
    FROM pg_policies WHERE (schemaname = 'public' AND tablename NOT LIKE 'access\\_%') OR (schemaname = 'storage' AND tablename = 'objects')) s`;
async function rollback(database: string) {
  const out = await new Deno.Command("psql", { args: ["-h", "127.0.0.1", "-p", "55532", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", "-q", "-1", "-f", `${ROOT}security/phase2/candidate/database/12_rollback.sql`],
    env: { PGHOST: "", PGUSER: "", PGPASSWORD: "", PGDATABASE: "", PGPORT: "", PGSSLMODE: "disable" }, stdout: "piped", stderr: "piped" }).output();
  return { code: out.code, err: new TextDecoder().decode(out.stderr) };
}
const one = async <T>(database: string, sql: string, args: unknown[] = []) => (await q<{ v: T }>(database, sql, args))[0].v;
Deno.test("F09 rollback before several grants: allowed, exact, and it follows changes made in the account screen", async () => {
  const d = "int_rb_single";
  const before = (await q<{ h: string; n: number }>("int_shadow", POLICIES))[0];
  // A change through the existing account administration (the bridge keeps grants and the single role in step).
  await q(d, "UPDATE public.user_roles SET unit_id = 'SON' WHERE user_id = $1", [ids.t_unit_gsr]);
  assertEquals(await one<boolean>(d, "SELECT public.access_internal_can($1, 'university.unit_view.read', 'unit', 'SON') v", [ids.t_unit_gsr]), true);
  const r = await rollback(d);
  assertEquals(r.code, 0, r.err);
  assertEquals((await q<{ h: string; n: number }>(d, POLICIES))[0], before, "the rules are exactly those of the single-role model");
  assertEquals(await one<string>(d, "SELECT value #>> '{}' v FROM public.access_settings WHERE key='enforcement'"), "legacy");
  // Nobody lost or gained anything: the single role of every account still says what its grants said.
  const lost = await q(d, `SELECT 1 FROM public.user_roles ur WHERE ur.is_active AND (SELECT count(*) FROM public.user_roles x WHERE x.user_id = ur.user_id) = 1
      AND NOT (ur.role = 'unit_user' AND NOT EXISTS (SELECT 1 FROM public.snapshot_unit_registry r WHERE r.unit_id = ur.unit_id AND r.is_active))
      AND public.access_legacy_role(ur.user_id) IS DISTINCT FROM ur.role::text`);
  assertEquals(lost.length, 0);
  SUMMARY.rollback_before_multi = { allowed: true, rules_after: before.n, identical: true };
  rec("ROLLBACK-BEFORE", "allowed", "rules", before.n, "identical to the single-role model");
});
Deno.test("F10 rollback after several grants: refused, nothing changes, every holder keeps the access", async () => {
  const d = "int_rb_multi";
  const during = (await q<{ h: string; n: number }>(d, POLICIES))[0];
  const call = (sql: string, args: unknown[]) => q(d, sql, args);
  await call("SELECT public.access_set_setting($1, 'multi_grant_enabled', true)", [ids.t_admin]);
  await call("SELECT public.access_grant($1, $2, 'university_board_viewer', 'all', NULL, NULL, 'rollback test')", [ids.t_admin, ids.t_hc_viewer]);
  await call("SELECT public.access_grant($1, $2, 'university_unit_viewer', 'unit', 'SON', NULL, 'rollback test')", [ids.t_admin, ids.t_unit_gsr]);
  const holds = async () => [
    await one<boolean>(d, "SELECT public.access_internal_can($1, 'university.executive_view.read', 'all', NULL) v", [ids.t_hc_viewer]),
    await one<boolean>(d, "SELECT public.access_internal_can($1, 'healthcare.data.read', 'all', NULL) v", [ids.t_hc_viewer]),
    await one<boolean>(d, "SELECT public.access_internal_can($1, 'university.unit_view.read', 'unit', 'SON') v", [ids.t_unit_gsr]),
    await one<boolean>(d, "SELECT public.access_internal_can($1, 'university.unit_view.read', 'unit', 'GSR') v", [ids.t_unit_gsr])];
  assertEquals(await holds(), [true, true, true, true]);
  const unchanged = async (why: string) => {
    assertEquals((await q<{ h: string; n: number }>(d, POLICIES))[0], during, `${why}: rules changed`);
    assertEquals(await one<string>(d, "SELECT value #>> '{}' v FROM public.access_settings WHERE key='enforcement'"), "entitlements", why);
    assertEquals((await q(d, "SELECT 1 FROM pg_trigger WHERE tgname = 'access_bridge_legacy_role'")).length, 1, why);
    assertEquals(await holds(), [true, true, true, true], why);
    assertEquals((await q(d, "SELECT 1 FROM public.user_roles WHERE user_id = ANY($1)", [[ids.t_hc_viewer, ids.t_unit_gsr]])).length, 2, "several grants were never written back as roles");
  };
  // 1. With the switch on.
  let r = await rollback(d);
  assert(r.code !== 0 && r.err.includes("several grants per account are switched on"), r.err); await unchanged("switch on");
  // 2. Switch off again: the people who hold several grants are still there, so it is still refused.
  await call("SELECT public.access_set_setting($1, 'multi_grant_enabled', false)", [ids.t_admin]);
  r = await rollback(d);
  assert(r.code !== 0 && /2 account\(s\) hold grants no single role expresses/.test(r.err), r.err); await unchanged("switch off, holders remain");
  rec("ROLLBACK-AFTER", "refused with the switch on and after switching it off", r.err.split("\n")[0].replace(/^psql:[^ ]+ /, "").slice(0, 200));
  // 3. Other states the single-role model cannot express are refused too.
  const g = await one<string>(d, "SELECT id::text v FROM public.access_grants WHERE user_id=$1 AND role_code='university_executive_viewer' AND revoked_at IS NULL", [ids.t_viewer]);
  await call("SELECT public.access_revoke($1, $2::uuid, 'rollback test')", [ids.t_admin, g]);
  r = await rollback(d);
  assert(r.code !== 0 && /1 would regain access that was removed/.test(r.err), r.err); await unchanged("a revoked account would regain access");
  // 4. The way back is forward: the accounts are reconciled in the Access Management Center, then it is allowed again.
  await call("SELECT public.access_grant($1, $2, 'university_executive_viewer', 'all', NULL, NULL, 'rollback test: restored')", [ids.t_admin, ids.t_viewer]);
  for (const [u, role, scope] of [[ids.t_hc_viewer, "university_board_viewer", null], [ids.t_unit_gsr, "university_unit_viewer", "SON"]] as [string, string, string | null][]) {
    const id = await one<string>(d, "SELECT id::text v FROM public.access_grants WHERE user_id=$1 AND role_code=$2 AND scope_id IS NOT DISTINCT FROM $3 AND revoked_at IS NULL", [u, role, scope]);
    await call("SELECT public.access_revoke($1, $2::uuid, 'rollback test: reconciled')", [ids.t_admin, id]);
  }
  r = await rollback(d);
  assertEquals(r.code, 0, r.err);
  assertEquals((await q<{ h: string; n: number }>(d, POLICIES))[0], (await q<{ h: string; n: number }>("int_shadow", POLICIES))[0]);
  SUMMARY.rollback_after_multi = { refused_with_switch_on: true, refused_with_holders_after_switch_off: true, refused_when_access_would_be_regained: true, allowed_after_reconciliation: true, rules_untouched_while_refused: true };
  rec("ROLLBACK-AFTER", "nothing changed while refused; allowed again only after the accounts were reconciled", "ok");
});

// ── 6. Cost of the page guard's lookup and of the storage rule ─────────────────
Deno.test("F11 performance: the entitlement lookup and a guarded download, measured on the local stacks", async () => {
  const time = async (n: number, f: () => Promise<unknown>) => { const ms: number[] = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); await f(); ms.push(performance.now() - t0); } ms.sort((a, b) => a - b); return { median: +ms[Math.floor(n / 2)].toFixed(1), p95: +ms[Math.floor(n * 0.95)].toFixed(1) }; };
  const ent = await time(120, async () => assertEquals((await http(C, "/rest/v1/rpc/access_my_entitlements", "POST", tokens[C].t_admin, {})).status, 200));
  const legacy = await time(120, async () => { for (const f of ["get_user_role", "get_user_unit", "get_user_is_active"]) assertEquals((await http("current", `/rest/v1/rpc/${f}`, "POST", tokens.current.t_admin, { _user_id: ids.t_admin })).status, 200); });
  const dlNew = await time(60, async () => assertEquals((await file(C, "t_viewer", "university/u.pdf")).status, 200));
  const dlOld = await time(60, async () => assertEquals((await file("current", "t_viewer", "university/u.pdf")).status, 200));
  SUMMARY.performance_ms = { page_guard_lookup_candidate_one_request: ent, page_guard_lookup_today_three_requests: legacy, report_download_candidate: dlNew, report_download_today: dlOld };
  rec("PERF", "page guard lookup: candidate (1 request)", JSON.stringify(ent), "today (3 requests)", JSON.stringify(legacy));
  rec("PERF", "report download: candidate", JSON.stringify(dlNew), "today", JSON.stringify(dlOld));
  assert(ent.p95 < 250 && dlNew.p95 < 400, "far above anything a person would notice");
});

Deno.test("F99 isolation and evidence", async () => {
  for (const s of ["current", "candidate"] as Stack[]) {
    const h = await (await fetch(`${base(s)}/health`)).json();
    assertEquals(h.blocked, [], `${s} tried to reach ${h.blocked}`);
    const log = await Deno.readTextFile(`/tmp/integrated/gw_st_${s}.log`).catch(() => "");
    for (const secret of [keys[s].service, "Pw-t_admin-1!"]) assert(!log.includes(secret), `${s} log holds a secret`);
  }
  await Deno.writeTextFile(`${EV}/final_records.psv`, OUT.join("\n") + "\n");
  await Deno.writeTextFile(`${EV}/final_summary.json`, JSON.stringify(SUMMARY, null, 2));
});

// Account-creation guard for the restricted LAU sign-in pilot. Run only through sso_guard.sh, against the
// isolated stacks: before (55551) = live functions, after (55552) = credential safeguards overlay,
// 55563 = a real sign-in service with public sign-up switched ON over the "before" database.
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

const PHASE = Deno.env.get("SSO_GUARD_PHASE") ?? "guard";
const TABLES = (Deno.env.get("SSO_GUARD_TABLES") ?? "").split(",").filter(Boolean);
const PORT = { before: 55551, after: 55552 } as const;
type Stack = keyof typeof PORT;
const base = (s: Stack) => `http://127.0.0.1:${PORT[s]}`;
const OPEN = "http://127.0.0.1:55563";
const keys: Record<string, { anon: string; service: string }> = {};
const json = { "Content-Type": "application/json" };
async function k(s: Stack) { return keys[s] ??= await (await fetch(`${base(s)}/test/keys`)).json(); }
async function signIn(s: Stack, email: string, password: string) {
  const r = await fetch(`${base(s)}/auth/v1/token?grant_type=password`, { method: "POST", headers: { ...json, apikey: (await k(s)).anon }, body: JSON.stringify({ email, password }) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function fn(s: Stack, token: string, body: unknown) {
  const r = await fetch(`${base(s)}/functions/v1/admin-reset-password`, { method: "POST", headers: { ...json, apikey: (await k(s)).anon, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function rest(s: Stack, token: string, path: string, init: RequestInit = {}) {
  const r = await fetch(`${base(s)}/rest/v1/${path}`, { ...init, headers: { ...json, apikey: (await k(s)).anon, Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  const text = await r.text(); let body: unknown = null; try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, body, range: r.headers.get("content-range") };
}
const adminToken = async (s: Stack) => (await signIn(s, "t_admin.person@example.org", "Pw-t_admin-1!")).body.access_token as string;
async function waitForGuardTables(s: Stack) {
  for (let i = 0; i < 60; i++) {
    const r = await rest(s, (await k(s)).service, "sp_hub_provision_ticket?select=email");
    if (r.status === 200) return; await new Promise((d) => setTimeout(d, 500));
  }
  throw new Error("the data API never saw the ticket table");
}
async function createAndRemove(s: Stack, username: string) {
  const admin = await adminToken(s); assert(admin, "administrator signs in");
  const made = await fn(s, admin, { action: "create_user", username, role: "university_viewer" });
  assertEquals(made.status, 200, JSON.stringify(made.body).slice(0, 200));
  const password = made.body.generated_password ?? made.body.temporary_password ?? made.body.password;
  if (password) assertEquals((await signIn(s, `${username}@spdashboard.lau`, password)).status, 200, "the new account signs in with its password");
  const gone = await fn(s, admin, { action: "delete_user", user_id: made.body.user_id, reason: "guard check" });
  assertEquals(gone.status, 200, JSON.stringify(gone.body).slice(0, 200));
}

if (PHASE === "before") {
  for (const s of ["before", "after"] as Stack[]) {
    Deno.test(`${s}: without the guard installed, the ticket-aware administrator service still creates an account`, () => createAndRemove(s, `guard_pre_${s}`));
  }
} else {
  for (const s of ["before", "after"] as Stack[]) {
    Deno.test(`${s}: existing password sign-in still works with the guard installed`, async () => {
      assertEquals((await signIn(s, "t_viewer@spdashboard.lau", "Pw-t_viewer-1!")).status, 200);
      assertEquals((await signIn(s, "t_viewer@spdashboard.lau", "wrong-password")).status, 400);
    });
    Deno.test(`${s}: an administrator still creates and removes an account, and no ticket is left`, async () => {
      await waitForGuardTables(s);
      await createAndRemove(s, `guard_new_${s}`);
      const left = await rest(s, (await k(s)).service, "sp_hub_provision_ticket?select=email");
      assertEquals(left.body, []);
    });
    Deno.test(`${s}: a non-administrator cannot create an account or obtain a ticket`, async () => {
      const viewer = (await signIn(s, "t_viewer@spdashboard.lau", "Pw-t_viewer-1!")).body.access_token;
      const r = await fn(s, viewer, { action: "create_user", username: `guard_bad_${s}`, role: "admin" });
      assert(r.status === 403 || r.status === 401, `status ${r.status}`);
      for (const t of ["sp_hub_provision_ticket", "sp_hub_sso_allowlist", "sp_hub_auth_guard_setting"]) {
        const read = await rest(s, viewer, `${t}?select=*`);
        assert(read.status >= 400 || (Array.isArray(read.body) && read.body.length === 0), `${t} readable: ${read.status}`);
        const write = await rest(s, viewer, t, { method: "POST", body: JSON.stringify(t === "sp_hub_provision_ticket" ? { email: "intruder@example.org", created_by: "00000000-0000-4000-8000-000000000001" } : { email: "intruder@lau.edu.lb", sso_provider_id: "7c6b5d00-3420-4ce8-929c-2bc22e860e46" }) });
        assert(write.status >= 400, `${t} writable: ${write.status}`);
      }
      const left = await rest(s, (await k(s)).service, "sp_hub_provision_ticket?select=email");
      assertEquals(left.body, []);
    });
  }
  Deno.test("sign-up switched ON: public registration is refused by the guard and creates no account", async () => {
    const svc = (await k("before")).service; const anon = (await k("before")).anon;
    for (const email of ["intruder@example.org", "intruder@lau.edu.lb", "elias.bouantoun@lau.edu.lb"]) {
      const r = await fetch(`${OPEN}/signup`, { method: "POST", headers: { ...json, apikey: anon }, body: JSON.stringify({ email, password: "Strong-Passw0rd-1!xx" }) });
      await r.text();
      assert(r.status >= 400, `${email}: sign-up answered ${r.status}`);
      assertEquals((await signIn("before", email, "Strong-Passw0rd-1!xx")).status, 400, `${email} must not exist`);
    }
    const anonSignIn = await fetch(`${OPEN}/signup`, { method: "POST", headers: { ...json, apikey: anon }, body: JSON.stringify({}) });
    await anonSignIn.text(); assert(anonSignIn.status >= 400, `anonymous sign-up answered ${anonSignIn.status}`);
    const list = await (await fetch(`${OPEN}/admin/users?per_page=1000`, { headers: { Authorization: `Bearer ${svc}`, apikey: svc } })).json();
    const emails = (list.users ?? []).map((u: { email: string }) => u.email);
    assert(emails.length > 5, "account list readable");
    assert(!emails.some((e: string) => /intruder|elias/.test(e)), "no refused address became an account");
  });
  Deno.test("sign-up switched ON: even the service key cannot create an account without an administrator ticket", async () => {
    const svc = (await k("before")).service;
    const r = await fetch(`${OPEN}/admin/users`, { method: "POST", headers: { ...json, Authorization: `Bearer ${svc}`, apikey: svc }, body: JSON.stringify({ email: "intruder.direct@example.org", password: "Strong-Passw0rd-1!xx", email_confirm: true, app_metadata: { provider: "sso:7c6b5d00-3420-4ce8-929c-2bc22e860e46" } }) });
    await r.text(); assert(r.status >= 400, `answered ${r.status}`);
  });
  Deno.test("permissionless signed-in account reads nothing from any table, official Healthcare tables included", async () => {
    const s = await signIn("before", "t_norole@spdashboard.lau", "Pw-t_norole-1!");
    assertEquals(s.status, 200); const token = s.body.access_token; const me = s.body.user.id; const svc = (await k("before")).service;
    assert(TABLES.includes("hc_official_publications") && TABLES.includes("hc_publication_receipts") && TABLES.includes("hc_integration_settings"), "official tables present");
    let holding = 0;
    for (const t of TABLES) {
      const total = await rest("before", svc, `${t}?select=*`, { method: "HEAD", headers: { Prefer: "count=exact" } });
      const rows = Number((total.range ?? "/0").split("/")[1]); if (rows > 0) holding++;
      const r = await rest("before", token, `${t}?select=*`);
      const seen = Array.isArray(r.body) ? r.body as Record<string, unknown>[] : [];
      if (t === "profiles") assert(seen.every((p) => p.user_id === me), "profiles: only its own line");
      else assertEquals(seen.length, 0, `${t}: ${seen.length} row(s) readable of ${rows}`);
      console.log(`  ${t}: holds ${rows}, permissionless account reads ${seen.length} (HTTP ${r.status})`);
    }
    for (const t of ["hc_official_publications", "hc_publication_receipts", "hc_integration_settings"]) {
      const total = await rest("before", svc, `${t}?select=*`, { method: "HEAD", headers: { Prefer: "count=exact" } });
      assert(Number((total.range ?? "/0").split("/")[1]) > 0, `${t} must hold rows for the check to mean something`);
      const w = await rest("before", token, t, { method: "POST", body: JSON.stringify({ key: "official_mode_active", value: "false", idempotency_key: "x", status: "accepted" }) });
      assert(w.status >= 400, `${t} writable: ${w.status}`);
    }
    assert(holding >= 8, `only ${holding} tables held rows`);
    for (const [name, args] of [["hc_set_official_mode", { p_enable: false, p_key: "x", p_checksum: "x", p_reason: "x" }], ["hc_receive_official_publication", { p_payload: {}, p_raw_body: "{}" }], ["snapshot_begin_run", {}]] as const) {
      const r = await rest("before", token, `rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
      assert(r.status >= 400, `${name} callable: ${r.status}`);
    }
    const f = await fn("before", token, { action: "list_users" });
    assert(f.status === 403 || f.status === 401, `account list answered ${f.status}`);
  });
}

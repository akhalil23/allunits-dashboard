// Local backend for the isolated authorization tests: data API proxy, sign-in stand-in and the
// project's backend functions, in one process. Outbound requests to anything but 127.0.0.1 are
// answered by stubs (Google, AI) or blocked, so production can never be reached from here.
const NAME = Deno.env.get("GW_NAME")!;
const FN_DIR = Deno.env.get("GW_FUNCTIONS")!;
const API = Deno.env.get("GW_API")!;
const PORT = Number(Deno.env.get("GW_PORT"));
const SECRET = Deno.env.get("GW_JWT_SECRET")!;
const SELF = `http://127.0.0.1:${PORT}`;
const realServe = Deno.serve.bind(Deno);
const realFetch = globalThis.fetch.bind(globalThis);

const enc = new TextEncoder();
const b64u = (b: Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
async function sign(payload: Record<string, unknown>): Promise<string> {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64u(sig)}`;
}
async function verify(token: string): Promise<Record<string, any> | null> {
  const [h, b, s] = token.split(".");
  if (!h || !b || !s) return null;
  const expected = b64u(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${h}.${b}`))));
  if (expected !== s) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0))));
    if (typeof p.exp === "number" && p.exp * 1000 <= Date.now()) return null;
    return p;
  } catch { return null; }
}
const farFuture = Math.floor(Date.now() / 1000) + 10 * 365 * 86400;
const ANON = await sign({ role: "anon", iss: "authz-test", exp: farFuture });
const SERVICE = await sign({ role: "service_role", iss: "authz-test", exp: farFuture });

Deno.env.set("SUPABASE_URL", SELF);
Deno.env.set("SUPABASE_ANON_KEY", ANON);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE);
Deno.env.set("LOVABLE_API_KEY", "isolated-test-key");
Deno.env.set("GSR_DASHBOARD_USERNAME", "legacy-user");
Deno.env.set("GSR_DASHBOARD_PASSWORD", "legacy-password");
Deno.env.set("GOOGLE_SERVICE_ACCOUNT_KEY", JSON.stringify({
  client_email: "isolated-test@example.iam.gserviceaccount.com",
  private_key: await Deno.readTextFile(Deno.env.get("GW_GOOGLE_KEY")!),
  token_uri: "https://oauth2.googleapis.com/token",
}));
if (Deno.env.get("GW_MODE") === "live") Deno.env.set("SNAPSHOT_MODE", "live"); else Deno.env.delete("SNAPSHOT_MODE");

// ── Outbound isolation ─────────────────────────────────────────────────────
const outbound: Record<string, number> = {};
// Fingerprint of the function sources read at start-up, so a test can prove the running process is the tested source.
async function sourceFingerprint(dir: string): Promise<string> {
  const files: string[] = [];
  async function walk(d: string) { for await (const e of Deno.readDir(d)) { const p = `${d}/${e.name}`; if (e.isDirectory) await walk(p); else if (/\.(ts|json)$/.test(e.name)) files.push(p); } }
  await walk(dir); files.sort();
  const parts: string[] = [];
  for (const f of files) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(f)));
    parts.push(`${f.slice(dir.length)}:${Array.from(h).map((b) => b.toString(16).padStart(2, "0")).join("")}`);
  }
  const all = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\n"))));
  return Array.from(all).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const STARTED_AT = new Date().toISOString();
const SOURCE = await sourceFingerprint(Deno.env.get("GW_FUNCTIONS")!);
const blocked: string[] = [];
const j = (b: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", ...extra } });
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return realFetch(input, init);
  outbound[url.hostname] = (outbound[url.hostname] ?? 0) + 1;
  if (url.hostname === "oauth2.googleapis.com") return j({ access_token: "stub-token", expires_in: 3600, token_type: "Bearer" });
  if (url.hostname === "sheets.googleapis.com") return j({ spreadsheetId: "stub", valueRanges: [], values: [], sheets: [] });
  if (url.hostname === "www.googleapis.com") return j({});
  if (url.hostname === "ai.gateway.lovable.dev") {
    let stream = false;
    try { stream = JSON.parse(String(init?.body ?? "{}")).stream === true; } catch { /* ignore */ }
    if (stream) {
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: "stub answer" } }] })}\n\ndata: [DONE]\n\n`,
        { headers: { "Content-Type": "text/event-stream" } });
    }
    return j({ choices: [{ message: { content: JSON.stringify({ headline: "stub", insights: [] }) } }] });
  }
  blocked.push(url.hostname);
  throw new Error(`isolated environment: outbound request to ${url.hostname} blocked`);
}) as typeof fetch;

// ── Load the backend functions ─────────────────────────────────────────────
const handlers: Record<string, (req: Request) => Response | Promise<Response>> = {};
const loadErrors: Record<string, string> = {};
let loading = "";
(globalThis as any).__registerFunction = (h: any) => { handlers[loading] = h; };
(Deno as any).serve = (a: any, b?: any) => { (globalThis as any).__registerFunction(typeof a === "function" ? a : b); return { finished: Promise.resolve(), shutdown() {}, ref() {}, unref() {} }; };
for await (const e of Deno.readDir(FN_DIR)) {
  if (!e.isDirectory || e.name.startsWith("_")) continue;
  try { await Deno.stat(`${FN_DIR}/${e.name}/index.ts`); } catch { continue; }
  loading = e.name;
  try { await import(`file://${FN_DIR}/${e.name}/index.ts`); } catch (err) { loadErrors[e.name] = String(err).slice(0, 300); }
}

// ── Sign-in stand-in ───────────────────────────────────────────────────────
const sessions = new Map<string, { userId: string; email: string; refresh: string; revoked: boolean }>();
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "Access-Control-Expose-Headers": "content-range" };
const TTL = Number(Deno.env.get("GW_TOKEN_TTL") ?? 3600);
async function rpc(fn: string, args: unknown) {
  const r = await realFetch(`${API}/rpc/${fn}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE}` }, body: JSON.stringify(args) });
  return r.ok ? await r.json() : null;
}
const userJson = (u: { id: string; email: string }) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
async function issue(u: { id: string; email: string }, ttl = TTL, sid = crypto.randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  const refresh = crypto.randomUUID().replace(/-/g, "");
  sessions.set(sid, { userId: u.id, email: u.email, refresh, revoked: false });
  const access_token = await sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", session_id: sid, iat: now, exp: now + ttl });
  return { access_token, token_type: "bearer", expires_in: ttl, expires_at: now + ttl, refresh_token: refresh, user: userJson(u) };
}
async function sessionOf(req: Request) {
  const t = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  const p = t ? await verify(t) : null;
  if (!p || p.role !== "authenticated" || !p.sub) return null;
  const s = sessions.get(p.session_id);
  if (!s || s.revoked) return null;
  return { p, s };
}
async function auth(req: Request, url: URL): Promise<Response> {
  const path = url.pathname.replace("/auth/v1", "");
  if (path === "/token" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (url.searchParams.get("grant_type") === "password") {
      const u = await rpc("zz_test_sign_in", { p_email: String(body.email ?? ""), p_password: String(body.password ?? "") });
      if (!u) return j({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400, cors);
      return j(await issue(u), 200, cors);
    }
    if (url.searchParams.get("grant_type") === "refresh_token") {
      for (const [sid, s] of sessions) {
        if (s.refresh === body.refresh_token && !s.revoked) return j(await issue({ id: s.userId, email: s.email }, TTL, sid), 200, cors);
      }
      return j({ code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" }, 400, cors);
    }
  }
  const sess = await sessionOf(req);
  if (path === "/user" && req.method === "GET") {
    if (!sess) return j({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, 403, cors);
    return j(userJson({ id: sess.p.sub, email: sess.p.email }), 200, cors);
  }
  if (path === "/user" && req.method === "PUT") {
    if (!sess) return j({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, 403, cors);
    const body = await req.json().catch(() => ({}));
    if (body.password) await rpc("zz_test_set_password", { p_user: sess.p.sub, p_password: String(body.password) });
    return j(userJson({ id: sess.p.sub, email: sess.p.email }), 200, cors);
  }
  if (path === "/logout" && req.method === "POST") {
    if (sess) sess.s.revoked = true;
    return new Response(null, { status: 204, headers: cors });
  }
  return j({ msg: "not implemented in the sign-in stand-in" }, 404, cors);
}

realServe({ port: PORT, hostname: "127.0.0.1", onListen() {} }, async (req) => {
  const url = new URL(req.url);
  try {
    if (url.pathname === "/health") return j({ name: NAME, functions: Object.keys(handlers).sort(), loadErrors, outbound, blocked, source: SOURCE, startedAt: STARTED_AT, pid: Deno.pid });
    if (url.pathname === "/test/keys") return j({ anon: ANON, service: SERVICE });
    if (url.pathname === "/test/mint") { // short-lived or custom tokens for expiry tests
      const u = await rpc("zz_test_user", { p_user: url.searchParams.get("user") });
      return j(u ? await issue(u, Number(url.searchParams.get("ttl") ?? 2)) : null);
    }
    if (url.pathname.startsWith("/functions/v1/")) {
      const name = url.pathname.split("/")[3];
      const h = handlers[name];
      if (!h) return j({ code: "NOT_FOUND", message: "Requested function was not found" }, 404, cors);
      return await h(req);
    }
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (url.pathname.startsWith("/auth/v1/")) {
      // With GW_AUTH set, a real sign-in service answers instead of the stand-in (credential tests).
      const real = Deno.env.get("GW_AUTH");
      if (!real) return await auth(req, url);
      const headers = new Headers(req.headers); headers.delete("host");
      const r = await realFetch(real + url.pathname.replace("/auth/v1", "") + url.search, {
        method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer(),
      });
      const out = new Headers(r.headers);
      for (const [k, v] of Object.entries(cors)) out.set(k, v);
      return new Response(r.body, { status: r.status, headers: out });
    }
    if (url.pathname.startsWith("/storage/v1")) {
      // Report files: forwarded to a real storage service when one is attached (integrated suite only).
      const storage = Deno.env.get("GW_STORAGE");
      if (!storage) return j({ message: "no storage service in this stack" }, 404, cors);
      const headers = new Headers(req.headers); headers.delete("host");
      if (!headers.get("Authorization") && headers.get("apikey")) headers.set("Authorization", `Bearer ${headers.get("apikey")}`);
      const r = await realFetch(storage + url.pathname.replace("/storage/v1", "") + url.search, {
        method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer(),
      });
      const out = new Headers(r.headers);
      for (const [k, v] of Object.entries(cors)) out.set(k, v);
      return new Response(r.body, { status: r.status, headers: out });
    }
    if (url.pathname.startsWith("/rest/v1")) {
      const headers = new Headers(req.headers);
      const apikey = headers.get("apikey");
      if (!apikey && !headers.get("Authorization")) return j({ message: "No API key found in request" }, 401, cors);
      if (!headers.get("Authorization") && apikey) headers.set("Authorization", `Bearer ${apikey}`);
      headers.delete("host"); headers.delete("apikey");
      const r = await realFetch(API + url.pathname.replace("/rest/v1", "") + url.search, {
        method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer(),
      });
      const out = new Headers(r.headers);
      for (const [k, v] of Object.entries(cors)) out.set(k, v);
      return new Response(r.body, { status: r.status, headers: out });
    }
    return j({ message: "not found" }, 404, cors);
  } catch (err) {
    return j({ gatewayError: String(err) }, 500, cors);
  }
});

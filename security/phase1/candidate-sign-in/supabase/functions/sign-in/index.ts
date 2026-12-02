// Username sign-in checked on the backend, so the sign-in address behind a username is never
// sent to the browser and an unknown username cannot be told apart from a wrong password.
// The password is verified by the normal sign-in service (same accounts, same passwords);
// this function is not a second way in. Passwords and tokens are never logged or stored.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, jsonResponse, readJsonBody } from "../_shared/authz.ts";

const INVALID = { error: "Invalid username or password" };
const THROTTLED = { error: "Too many attempts. Please try again later." };

async function hash(kind: string, value: string): Promise<string> {
  const pepper = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const bytes = new TextEncoder().encode(`${kind}:${value}:${pepper}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  try {
    const parsed = await readJsonBody(req, 4096);
    if (!parsed.ok) return jsonResponse(INVALID, 401);
    const username = typeof parsed.body?.username === "string" ? parsed.body.username.trim().toLowerCase() : "";
    const password = typeof parsed.body?.password === "string" ? parsed.body.password : "";
    if (!username || username.length > 100 || !password || password.length > 200) return jsonResponse(INVALID, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const [usernameHash, ipHash] = await Promise.all([hash("u", username), hash("ip", ip)]);

    // Throttling applies before any lookup and is the same for known and unknown usernames.
    // If the throttle cannot be read, the attempt is refused rather than let through.
    const { data: allowed, error: guardErr } = await service.rpc("sign_in_allowed", { p_username_hash: usernameHash, p_ip_hash: ipHash });
    if (guardErr) return jsonResponse({ error: "Sign-in is temporarily unavailable" }, 503);
    if (allowed !== true) return jsonResponse(THROTTLED, 429);

    const { data: profile } = await service.from("profiles").select("auth_email").eq("username", username).maybeSingle();
    // An unknown username still goes through a password check so both cases take the same path.
    const email = (profile?.auth_email as string | undefined) ?? `unknown-${usernameHash.slice(0, 16)}@invalid.invalid`;

    const resp = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({ email, password }),
    });
    const session = resp.ok ? await resp.json().catch(() => null) : null;
    const ok = !!(profile?.auth_email && session?.access_token && session?.refresh_token);
    await service.rpc("sign_in_record", { p_username_hash: usernameHash, p_ip_hash: ipHash, p_succeeded: ok });
    if (!ok) {
      if (resp.status === 429) return jsonResponse(THROTTLED, 429);
      return jsonResponse(INVALID, 401);
    }
    return jsonResponse({
      access_token: session.access_token, refresh_token: session.refresh_token,
      expires_in: session.expires_in, expires_at: session.expires_at, token_type: session.token_type,
    }, 200);
  } catch (_err) {
    console.error("sign-in: unexpected failure"); // never log request content
    return jsonResponse({ error: "Sign-in is temporarily unavailable" }, 503);
  }
});

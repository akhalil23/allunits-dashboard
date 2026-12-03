// Server-side authorization shared by backend functions.
// A caller is allowed only when its token is valid AND it holds exactly one
// active, recognised role that the function lists. Everything else is refused:
// no role, several roles, inactive, unknown role, or a role lookup that fails.
// It is also refused while the account must set a new password or uses a revoked session.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export const APP_ROLES = [
  "admin", "unit_user", "university_viewer", "pillar_champion", "board_member",
  "healthcare_admin", "healthcare_executive", "healthcare_viewer",
] as const;
export type AppRole = typeof APP_ROLES[number];

export const UNIVERSITY_ROLES: readonly AppRole[] = ["admin", "unit_user", "university_viewer", "pillar_champion", "board_member"];
export const UNIVERSITY_WIDE_ROLES: readonly AppRole[] = ["admin", "university_viewer", "pillar_champion", "board_member"];
export const EXECUTIVE_ROLES: readonly AppRole[] = ["admin", "university_viewer", "board_member"];

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export interface Caller { userId: string; role: AppRole; unitId: string | null }

export function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

/** Compares two secrets without leaking where they differ. */
export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

/**
 * True only for a call from another backend function of this project: the
 * x-internal-service header must carry the project's service key, a secret
 * that never leaves the backend. The header name alone grants nothing.
 */
export function isInternalServiceCall(req: Request): boolean {
  const presented = req.headers.get("x-internal-service");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!presented || !serviceKey || serviceKey.length < 20) return false;
  return timingSafeEqual(presented, serviceKey);
}

/** Returns the caller when allowed, otherwise the response to send back. */
export async function authorize(req: Request, allowed: readonly AppRole[]): Promise<Caller | Response> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return jsonResponse({ error: "Authentication required" }, 401);
  const token = authHeader.slice(7).trim();
  if (!token) return jsonResponse({ error: "Authentication required" }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData?.user?.id) return jsonResponse({ error: "Unauthorized" }, 401);

  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: rows, error: roleErr } = await service
    .from("user_roles").select("role, unit_id, is_active").eq("user_id", userData.user.id).limit(2);
  if (roleErr || !rows || rows.length !== 1) return jsonResponse({ error: "Access denied" }, 403);
  const row = rows[0];
  const role = row.role as AppRole;
  if (row.is_active !== true || !APP_ROLES.includes(role) || !allowed.includes(role)) {
    return jsonResponse({ error: "Access denied" }, 403);
  }
  // Credential gate: an account that must set a new password, or a session opened before the
  // last credential change, gets nothing. A failed lookup is a refusal.
  const { data: state, error: stateErr } = await service.rpc("credential_state", {
    _user_id: userData.user.id, _session_id: sessionIdOf(token),
  });
  if (stateErr || typeof state !== "string") return jsonResponse({ error: "Access denied" }, 403);
  if (state === "password_change_required") {
    return jsonResponse({ error: "Password change required", code: "password_change_required" }, 403);
  }
  if (state !== "ok") return jsonResponse({ error: "Unauthorized", code: "session_revoked" }, 401);
  return { userId: userData.user.id, role, unitId: (row.unit_id as string | null) ?? null };
}

/** The session a token belongs to. Read only after the sign-in service has verified the token. */
export function sessionIdOf(token: string): string | null {
  try {
    const part = token.split(".")[1] ?? "";
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
    const sid = JSON.parse(json)?.session_id;
    return typeof sid === "string" && /^[0-9a-fA-F-]{36}$/.test(sid) ? sid : null;
  } catch { return null; }
}

/** Reads a JSON body with a size cap. Browser-supplied content is untrusted. */
export async function readJsonBody(req: Request, maxBytes: number): Promise<{ ok: true; body: any } | { ok: false; response: Response }> {
  const text = await req.text();
  if (new TextEncoder().encode(text).length > maxBytes) return { ok: false, response: jsonResponse({ error: "Request too large" }, 413) };
  try { return { ok: true, body: text ? JSON.parse(text) : {} }; }
  catch { return { ok: false, response: jsonResponse({ error: "Invalid request" }, 400) }; }
}

/** Keeps only user/assistant chat turns with bounded text; a browser can never supply a system instruction. */
export function sanitizeChatMessages(input: unknown, maxMessages = 40, maxChars = 50_000): { role: "user" | "assistant"; content: string }[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > maxMessages) return null;
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of input) {
    if (!m || typeof m !== "object") return null;
    const role = (m as any).role;
    const content = (m as any).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || content.length > maxChars) return null;
    out.push({ role, content });
  }
  return out;
}

/** Seconds between issue and expiry of a token. Read only after the sign-in service has verified the token. */
export function tokenLifetimeOf(token: string): number | null {
  try {
    const part = token.split(".")[1] ?? "";
    const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
    const life = Number(claims?.exp) - Number(claims?.iat);
    return Number.isInteger(life) && life >= 60 && life <= 604800 ? life : null;
  } catch { return null; }
}

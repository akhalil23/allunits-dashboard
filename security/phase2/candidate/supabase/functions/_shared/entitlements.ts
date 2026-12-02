// Phase 2 server-side authorization (NOT deployed). A backend function names the capability, and where
// relevant the scope, it is about to serve; the database takes the decision. Deny by default: an invalid
// token, a suspended account, a pending password change, a revoked session, an unknown capability or a
// failed lookup are all refused. Nothing about access is read from the token or from the request body.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { jsonResponse } from "./authz.ts";

export interface Identity { userId: string; asCaller: SupabaseClient; service: SupabaseClient }
export type Scope = { type: "all" } | { type: "unit" | "pillar" | "hc_goal"; id: string };

/** Verifies the token with the sign-in service and returns the account it belongs to. */
export async function identify(req: Request): Promise<Identity | Response> {
  const header = req.headers.get("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return jsonResponse({ error: "Authentication required" }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await asCaller.auth.getUser(token);
  if (error || !data?.user?.id) return jsonResponse({ error: "Unauthorized" }, 401);
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  return { userId: data.user.id, asCaller, service };
}

/**
 * The decision, asked as the caller so the database also checks the caller's own session and
 * credential state. Returns the identity when allowed, otherwise the response to send back.
 */
export async function requireCapability(req: Request, capability: string, scope: Scope = { type: "all" }): Promise<Identity | Response> {
  const who = await identify(req);
  if (who instanceof Response) return who;
  const { data, error } = await who.asCaller.rpc("access_can", {
    _user: who.userId, _capability: capability, _scope_type: scope.type, _scope_id: scope.type === "all" ? null : scope.id,
  });
  if (error || data !== true) return jsonResponse({ error: "Access denied" }, 403);
  return who;
}

/** The scopes the caller holds for a capability, to filter what is returned. Empty when none. */
export async function scopesFor(who: Identity, capability: string): Promise<{ scope_type: string; scope_id: string | null }[]> {
  const { data, error } = await who.asCaller.rpc("access_scopes", { _user: who.userId, _capability: capability });
  return error || !Array.isArray(data) ? [] : data;
}

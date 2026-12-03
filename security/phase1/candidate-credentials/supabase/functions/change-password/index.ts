// Sets a new password for the signed-in person. This is the only path that clears a
// required password change, so the rules below cannot be skipped by calling the sign-in
// service directly: a password changed there leaves the account locked until it is
// changed here.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders, jsonResponse, readJsonBody } from "../_shared/authz.ts";
import { tokenLifetimeOf } from "../_shared/authz.ts";
import { passwordProblems } from "../_shared/password-policy.ts";

const Body = z.object({
  current_password: z.string().min(1).max(200),
  new_password: z.string().min(1).max(200),
}).strict();

const MAX_REFUSALS = 5; // wrong current password, per account, per 15 minutes

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return jsonResponse({ error: "Authentication required" }, 401);
    const token = authHeader.slice(7).trim();
    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const noSession = { persistSession: false, autoRefreshToken: false };

    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: noSession });
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    const user = userData?.user;
    if (userErr || !user?.id || !user.email) return jsonResponse({ error: "Unauthorized" }, 401);

    const parsedBody = await readJsonBody(req, 4_000);
    if (!parsedBody.ok) return parsedBody.response;
    const parsed = Body.safeParse(parsedBody.body);
    if (!parsed.success) return jsonResponse({ error: "Invalid request", fields: parsed.error.flatten().fieldErrors }, 400);
    const { current_password, new_password } = parsed.data;

    const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: noSession });

    // The rollback check relies on the real token lifetime: report the one this verified token carries.
    const lifetime = tokenLifetimeOf(token);
    if (lifetime) await service.rpc("credential_note_token_lifetime", { _seconds: lifetime });
    // While a rollback is in progress no password may change. Anything but a clear "not paused" is a refusal.
    const { data: paused, error: pausedErr } = await service.rpc("credential_changes_paused");
    if (pausedErr || paused !== false) {
      return jsonResponse({ error: "Password changes are paused for maintenance. Please try again later.", code: "changes_paused" }, 503);
    }

    // The account must exist in this app and be active.
    const [{ data: roles, error: roleErr }, { data: profile, error: profileErr }, { data: cred, error: credErr }] = await Promise.all([
      service.from("user_roles").select("is_active").eq("user_id", user.id).limit(2),
      service.from("profiles").select("username, display_name").eq("user_id", user.id).maybeSingle(),
      service.from("account_credentials").select("must_change_password, temporary_expires_at").eq("user_id", user.id).maybeSingle(),
    ]);
    if (roleErr || profileErr || credErr) return jsonResponse({ error: "Access denied" }, 403);
    if (!roles || roles.length !== 1 || roles[0].is_active !== true || !profile) return jsonResponse({ error: "Access denied" }, 403);

    if (cred?.must_change_password && cred.temporary_expires_at && new Date(cred.temporary_expires_at).getTime() <= Date.now()) {
      return jsonResponse({ error: "This temporary password has expired. Please ask the SP Office for a new one.", code: "temporary_password_expired" }, 403);
    }

    const { data: refusals, error: refusalErr } = await service.rpc("credential_recent_refusals", { _user_id: user.id });
    if (refusalErr) return jsonResponse({ error: "Access denied" }, 403);
    if ((refusals as number) >= MAX_REFUSALS) {
      return jsonResponse({ error: "Too many attempts. Please try again in 15 minutes.", code: "too_many_attempts" }, 429);
    }

    const problems = passwordProblems(new_password, { username: profile.username, displayName: profile.display_name, current: current_password });
    if (problems.length > 0) return jsonResponse({ error: "Password does not meet the requirements", code: "weak_password", problems }, 400);

    // The current password is checked by the sign-in service itself.
    const check = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({ email: user.email, password: current_password }),
    });
    const checkBody = await check.json().catch(() => null);
    if (!check.ok || checkBody?.user?.id !== user.id) {
      await service.rpc("credential_note_refused", { _user_id: user.id, _why: "current_password" });
      return jsonResponse({ error: "Current password is incorrect", code: "current_password_incorrect" }, 400);
    }

    // The existing "set your own password" reminder for Board members reads this marker.
    const { error: updErr } = await service.auth.admin.updateUserById(user.id, {
      password: new_password,
      user_metadata: { ...(user.user_metadata ?? {}), password_changed: true, password_changed_at: new Date().toISOString() },
    });
    if (updErr) {
      const weak = (updErr as { code?: string }).code === "weak_password";
      return jsonResponse({ error: weak ? "Password does not meet the requirements" : "The password could not be updated", code: weak ? "weak_password" : "update_failed" }, 400);
    }

    // Clears the required change, ends every earlier session and writes the log, in one transaction.
    const { error: markErr } = await service.rpc("credential_mark_changed", { _user_id: user.id });
    if (markErr) return jsonResponse({ error: "The password was updated but could not be confirmed. Please sign in and try again.", code: "confirm_failed" }, 500);

    return jsonResponse({ success: true, sign_in_again: true }, 200);
  } catch (err) {
    console.error("change-password error:", err instanceof Error ? err.message : "unknown");
    return jsonResponse({ error: "Internal error" }, 500);
  }
});

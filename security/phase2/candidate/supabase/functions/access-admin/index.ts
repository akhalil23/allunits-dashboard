// Phase 2 access administration (NOT deployed). The only way grants, suspensions and reviews change.
// The acting account is always the verified caller, never a value from the request. The database
// functions re-check that caller's capability themselves and write the audit record in the same transaction.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, jsonResponse, readJsonBody } from "../_shared/authz.ts";
import { identify } from "../_shared/entitlements.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);
const REFUSALS_403 = ["not_authorized_for_workspace", "self_grant_refused", "own_account_refused", "second_person_required", "own_grant_needs_another_reviewer"];
const KNOWN = [...REFUSALS_403, "unknown_role", "unknown_account", "reason_required", "scope_not_enforced_yet", "end_date_in_the_past", "last_administrator_cannot_expire",
  "already_covered", "multi_grant_disabled", "scope_type_not_allowed_for_role", "unknown_unit", "unknown_pillar", "unknown_healthcare_goal", "not_an_open_grant",
  "last_administrator", "not_pending", "review_not_open", "not_in_review", "unknown_decision", "undecided_items_remain", "unknown_setting", "second_administrator_needed"];

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const who = await identify(req);
  if (who instanceof Response) return who;
  const parsed = await readJsonBody(req, 8_000);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body ?? {};

  if (b.action === "me") {
    const { data, error } = await who.asCaller.rpc("access_my_entitlements");
    return error ? jsonResponse({ error: "Access denied" }, 403) : jsonResponse(data, 200);
  }
  // The caller's own session and credential state, checked as the caller before anything is attempted.
  const { data: ok } = await who.asCaller.rpc("access_self_ok");
  if (ok !== true) return jsonResponse({ error: "Access denied" }, 403);

  let fn: string; let args: Record<string, unknown>;
  switch (b.action) {
    case "grant": {
      const target = uuid(b.target), role = text(b.role, 60), scopeType = text(b.scope_type, 20), reason = text(b.reason, 500);
      const scopeId = b.scope_id == null ? null : text(b.scope_id, 60);
      const until = b.valid_until == null ? null : text(b.valid_until, 40);
      if (!target || !role || !scopeType || reason === null || (b.scope_id != null && !scopeId) || (until && Number.isNaN(Date.parse(until)))) return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_grant"; args = { _actor: who.userId, _target: target, _role: role, _scope_type: scopeType, _scope_id: scopeId, _valid_until: until, _reason: reason };
      break;
    }
    case "revoke": {
      const grant = uuid(b.grant_id), reason = text(b.reason, 500);
      if (!grant || reason === null) return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_revoke"; args = { _actor: who.userId, _grant: grant, _reason: reason }; break;
    }
    case "suspend": case "reactivate": {
      const target = uuid(b.target), reason = text(b.reason, 500);
      if (!target || reason === null) return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_set_suspended"; args = { _actor: who.userId, _target: target, _suspended: b.action === "suspend", _reason: reason }; break;
    }
    case "decide_pending": {
      const pending = uuid(b.pending_id);
      if (!pending || typeof b.approve !== "boolean") return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_decide_pending"; args = { _actor: who.userId, _pending: pending, _approve: b.approve }; break;
    }
    case "review_open": {
      const ws = text(b.workspace, 20), title = text(b.title ?? "", 200);
      if (!ws || !["platform", "university", "healthcare"].includes(ws) || title === null) return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_review_open"; args = { _actor: who.userId, _workspace: ws, _title: title, _due_at: null }; break;
    }
    case "review_decide": {
      const review = uuid(b.review_id), grant = uuid(b.grant_id), note = text(b.note ?? "", 500);
      if (!review || !grant || note === null || !["keep", "revoke"].includes(b.decision)) return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_review_decide"; args = { _actor: who.userId, _review: review, _grant: grant, _decision: b.decision, _note: note }; break;
    }
    case "review_close": {
      const review = uuid(b.review_id);
      if (!review) return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_review_close"; args = { _actor: who.userId, _review: review }; break;
    }
    case "set_setting": {
      const key = text(b.key, 40);
      if (!key || typeof b.on !== "boolean") return jsonResponse({ error: "Invalid request" }, 400);
      fn = "access_set_setting"; args = { _actor: who.userId, _key: key, _on: b.on }; break;
    }
    default: return jsonResponse({ error: "Invalid request" }, 400);
  }
  const { data, error } = await who.service.rpc(fn, args);
  if (error) {
    const code = KNOWN.find((k) => error.message?.includes(k));
    if (!code) { console.error("access-admin failed", fn, error.code); return jsonResponse({ error: "Request failed" }, 500); }
    return jsonResponse({ error: "Refused", code }, REFUSALS_403.includes(code) ? 403 : 409);
  }
  return jsonResponse({ result: data }, 200);
});

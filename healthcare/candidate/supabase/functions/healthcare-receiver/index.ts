/**
 * Healthcare Publication Receiver Edge Function — CANDIDATE, NOT DEPLOYED.
 * Server-to-server endpoint for receiving signed Contract 2.1.0 publications from the Healthcare Reporting Studio.
 * Verification order, headers, environment checks and responses match technical handover of 6 Dec 2026.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

async function verifyStandardWebhook(
  secret: string,
  id: string,
  timestamp: string,
  rawBody: string,
  signatureHeader: string
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.startsWith("v1,")) return false;
  const providedSig = signatureHeader.slice(3).trim();
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signedData = encoder.encode(`${id}.${timestamp}.${rawBody}`);
  const sigBuffer = await crypto.subtle.sign("HMAC", key, signedData);
  const computedSig = btoa(String.fromCharCode(...new Uint8Array(sigBuffer)));
  return computedSig === providedSig;
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalStringify).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalStringify(obj[k])).join(",") + "}";
}

function isCanonicalJson(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw);
    return canonicalStringify(parsed) === raw;
  } catch {
    return false;
  }
}

const WITHHELD_FIELDS = ["originalText", "originalWording", "origin"] as const;
function unauthorizedFields(x: unknown, path = "", found: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => unauthorizedFields(v, path + "[]", found));
  else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) {
    if ((WITHHELD_FIELDS as readonly string[]).includes(k)) {
      if (v !== null && v !== undefined) found.push(`${path}.${k}`);
    } else unauthorizedFields(v, `${path}.${k}`, found);
  }
  return found;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ status: "refused", code: "method_not_allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 1. Raw body (5MB limit)
  const rawBody = await req.text();
  if (new TextEncoder().encode(rawBody).length > 5 * 1024 * 1024) {
    return new Response(JSON.stringify({ status: "refused", code: "too_large" }), {
      status: 413,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 2. Headers & signature verification
  const wid = req.headers.get("webhook-id") || req.headers.get("Webhook-Id");
  const wts = req.headers.get("webhook-timestamp") || req.headers.get("Webhook-Timestamp");
  const wsig = req.headers.get("webhook-signature") || req.headers.get("Webhook-Signature");
  if (!wid || !wts || !wsig) {
    return new Response(JSON.stringify({ status: "refused", code: "malformed" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const secret = Deno.env.get("HS_HUB_SIGNING_SECRET");
  if (!secret) {
    return new Response(JSON.stringify({ status: "refused", code: "misconfigured_secret" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const ts = parseInt(wts, 10);
  if (Number.isNaN(ts) || Math.abs(nowSec - ts) > 300) {
    return new Response(JSON.stringify({ status: "refused", code: "invalid_signature" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const validSig = await verifyStandardWebhook(secret, wid, wts, rawBody, wsig);
  if (!validSig) {
    return new Response(JSON.stringify({ status: "refused", code: "invalid_signature" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 3. Parse JSON
  let envelope: any;
  try {
    envelope = JSON.parse(rawBody);
  } catch {
    return new Response(JSON.stringify({ status: "refused", code: "malformed" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 4. Header vs envelope matching & source/class check
  if (
    wid !== envelope?.publication?.idempotencyKey ||
    envelope?.source !== "reporting-studio" ||
    envelope?.dataClass !== "official"
  ) {
    return new Response(JSON.stringify({ status: "refused", code: "invalid_publication" }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 5. Environment check
  const receiverEnv = Deno.env.get("HS_PUBLICATION_ENVIRONMENT") || "production";
  if (envelope?.environment !== receiverEnv) {
    if (receiverEnv === "production" && envelope?.environment === "test") {
      return new Response(JSON.stringify({ status: "refused", code: "test_publication" }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ status: "refused", code: "environment_mismatch" }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 6. Canonical JSON & Contract validation
  const problems: string[] = [];
  if (!isCanonicalJson(rawBody)) {
    problems.push("payload keys are not in canonical JSON order");
  }
  if (envelope?.contractVersion !== 2) problems.push("unknown contract version");
  if (envelope?.schemaVersion !== "2.1.0") problems.push("unknown schema version");
  if (envelope?.scenario !== null) problems.push("scenario must be null in an official payload");
  const expectedChecksum = await sha256Hex(canonicalStringify(envelope?.body));
  if (envelope?.checksum?.value !== expectedChecksum) {
    problems.push("checksum does not match the payload");
  }
  if (problems.length > 0) {
    return new Response(JSON.stringify({ status: "refused", code: "invalid_publication", problems }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 7. Withheld fields check
  const withheld = unauthorizedFields(envelope);
  if (withheld.length > 0) {
    return new Response(
      JSON.stringify({
        status: "refused",
        code: "withheld_field",
        problems: withheld.map((f) => `withheld field carries a value: ${f}`),
      }),
      { status: 422, headers: { "Content-Type": "application/json" } }
    );
  }

  // 8. Atomic transactional execution via PostgreSQL RPC
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data: dbRes, error: dbErr } = await supabase.rpc("hc_receive_official_publication", {
    p_idempotency_key: wid,
    p_period_key: envelope.period.key,
    p_version: envelope.publication.version,
    p_checksum: envelope.checksum.value,
    p_environment: envelope.environment,
    p_published_at: envelope.publication.publishedAt,
    p_published_by: envelope.publication.publishedBy,
    p_reissue_reason: envelope.publication.reissueReason,
    p_payload: envelope,
    p_raw_body: rawBody,
  });

  if (dbErr) {
    return new Response(JSON.stringify({ status: "refused", code: "database_error", error: dbErr.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const httpStatus = dbRes?.status === "refused" ? 409 : 200;
  return new Response(JSON.stringify(dbRes), {
    status: httpStatus,
    headers: { "Content-Type": "application/json" },
  });
});
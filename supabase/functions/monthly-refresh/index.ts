/**
 * Monthly Refresh Orchestrator (HTTP entry point)
 * -----------------------------------------------
 * Triggered by pg_cron on the 1st of each month, by the 30-minute recovery job,
 * and by an admin from the Snapshot Monitor.
 *
 * The run itself lives in ./orchestrator.ts:
 *   lease -> staged (invisible) publication -> one unit per write -> validation
 *   against the unit registry -> atomic promotion. Any failure leaves the
 *   previous published snapshot active and schedules a retry.
 *
 * This function never writes snapshot tables directly: every write goes through
 * lease-checked database functions, so a second or obsolete execution cannot
 * publish or alter anything.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { runMonthlyRefresh, SourceError, type FetchedPayload, type OrchestratorDeps } from "./orchestrator.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-internal-service',
};

async function callInternal(fnName: string, body: any, baseUrl: string, serviceKey: string, timeoutMs = 90000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const resp = await fetch(`${baseUrl}/functions/v1/${fnName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-service': serviceKey,
        'Authorization': `Bearer ${serviceKey}`,
      },
      body: JSON.stringify(body ?? {}),
      signal: ctl.signal,
    });
    const text = await resp.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
    const retryAfter = Number.parseInt(resp.headers.get('retry-after') ?? '', 10);
    return {
      ok: resp.ok, status: resp.status, json, bytes: new TextEncoder().encode(text).length,
      retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    };
  } finally {
    clearTimeout(timer);
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

  // AuthN/AuthZ: allow either the internal service-role bearer (used by pg_cron
  // & internal callInternal) OR an authenticated admin user.
  const authHeader = req.headers.get('Authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const internalHeader = req.headers.get('x-internal-service') ?? '';
  let authorized = false;
  if (bearer && bearer === SERVICE_KEY) {
    authorized = true;
  } else if (internalHeader) {
    // pg_cron sends the job token stored in public.internal_job_tokens.
    const tokenClient = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: tokenRow } = await tokenClient
      .from('internal_job_tokens')
      .select('token')
      .eq('name', 'monthly-refresh')
      .maybeSingle();
    if (tokenRow?.token && tokenRow.token === internalHeader) authorized = true;
  }
  if (!authorized && bearer) {
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    if (userData?.user) {
      const { data: isAdmin } = await userClient.rpc('has_role', {
        _user_id: userData.user.id, _role: 'admin',
      });
      if (isAdmin === true) authorized = true;
    }
  }
  if (!authorized) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Optional body: who triggered the run. `force` is accepted for compatibility but a
  // month that is already published is never re-published.
  let triggeredBy = 'cron';
  try {
    if (req.method === 'POST') {
      const body = await req.json();
      if (typeof body?.triggeredBy === 'string' && /^[a-z0-9_-]{1,40}$/i.test(body.triggeredBy)) {
        triggeredBy = body.triggeredBy;
      }
    }
  } catch { /* empty or invalid body: defaults apply */ }

  // Run measurements (reported in the log and in the response; they change nothing in the run).
  const sourceResponses: Record<string, number> = {};
  const count = (key: string) => { sourceResponses[key] = (sourceResponses[key] ?? 0) + 1; };
  const memory = { peakRssBytes: 0, peakHeapUsedBytes: 0 };
  const sampleMemory = () => {
    try {
      const m = Deno.memoryUsage();
      memory.peakRssBytes = Math.max(memory.peakRssBytes, m.rss);
      memory.peakHeapUsedBytes = Math.max(memory.peakHeapUsedBytes, m.heapUsed);
    } catch { /* not measurable in this runtime */ }
  };

  /** Fetches one source payload through the existing fetcher functions (unchanged). */
  async function fetchSource(fnName: string, body: unknown): Promise<FetchedPayload> {
    let r: Awaited<ReturnType<typeof callInternal>>;
    try {
      r = await callInternal(fnName, body, SUPABASE_URL, SERVICE_KEY);
    } catch (err) {
      count(err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network_error');
      throw err;
    }
    sampleMemory();
    count(r.json?.code ? `${r.status} ${r.json.code}` : r.json?.error ? `${r.status} error` : String(r.status));
    if (!r.ok || !r.json || r.json.error) {
      const seconds = Number(r.json?.retryAfterSeconds ?? r.retryAfterSeconds);
      throw new SourceError(r.json?.error ?? `HTTP ${r.status}`, {
        rateLimited: r.status === 429 || r.json?.code === 'RATE_LIMITED',
        retryAfterMs: Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) * 1000 : undefined,
      });
    }
    return { payload: r.json, bytes: r.bytes };
  }

  const deps: OrchestratorDeps = {
    rpc: async (fn, args) => {
      const { data, error } = await admin.rpc(fn, args);
      return { data, error: error ? { message: error.message, code: error.code } : null };
    },
    fetchUnit: (unitId) => fetchSource('fetch-gsr-data', { unitId }),
    fetchBudget: () => fetchSource('fetch-budget-data', {}),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    log: (message) => console.log(`[monthly-refresh] ${message}`),
    diagnostics: () => { sampleMemory(); return { sourceResponses: { ...sourceResponses }, ...memory }; },
  };

  try {
    const result = await runMonthlyRefresh(deps, { triggeredBy });
    if (!result.ok) console.error(`[monthly-refresh] not published: ${result.error}`);
    sampleMemory();
    const measurements = { sourceResponses, ...memory };
    console.log(`[monthly-refresh] measurements ${JSON.stringify({ ok: result.ok, skipped: result.skipped ?? false, month: result.month, attemptId: result.attemptId, units: result.units, stats: result.stats, ...measurements })}`);
    return new Response(JSON.stringify({ ...result, measurements }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[monthly-refresh] unexpected error: ${msg}`);
    return new Response(JSON.stringify({ ok: false, error: msg }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

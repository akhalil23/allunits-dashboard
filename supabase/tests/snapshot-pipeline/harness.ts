// Shared helpers for the snapshot pipeline tests. Everything here talks to the
// isolated local database (127.0.0.1:55432) and its PostgREST (55433+), never production.
import postgres from "npm:postgres@3.4.5";
import { PostgrestClient } from "npm:@supabase/postgrest-js@1.19.4";
import type { FetchedPayload, OrchestratorDeps, RpcResult } from "../../functions/monthly-refresh/orchestrator.ts";

export const JWT_SECRET = Deno.env.get("ISO_JWT_SECRET") ?? "isolated-test-secret-isolated-test-secret-0123456789";

export function sqlFor(database: string) {
  return postgres({ host: "127.0.0.1", port: 55432, user: "postgres", password: "", database, ssl: false, max: 4, onnotice: () => {}, connect_timeout: 5 });
}

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export async function jwtFor(role: string): Promise<string> {
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ role, exp: Math.floor(Date.now() / 1000) + 3600 }));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(JWT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}
export async function restFor(port: number, role: string | null) {
  const headers: Record<string, string> = {};
  if (role) headers.Authorization = `Bearer ${await jwtFor(role)}`;
  return new PostgrestClient(`http://127.0.0.1:${port}`, { headers });
}
// deno-lint-ignore no-explicit-any
export function rpcOf(rest: any) {
  return async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => {
    const { data, error } = await rest.rpc(fn, args);
    return { data, error: error ? { message: error.message, code: error.code } : null };
  };
}

export const UNITS = ["GSR","SON","SArD","SOP","SOM","AKSOB","SOE","SAS","DIRA","CIL","Libraries","BDGA","SDEM","IT","Facilities","Finance","UGRC","StratCom_Alumni","Advancement","Provost","PwD","OfS","HR","Procurement","ADM","GC"];

export function unitPayload(unitId: string, approxBytes = 4000): FetchedPayload {
  const filler = "x".repeat(Math.max(1, approxBytes - 200));
  const payload = { data: [{ unit: unitId, fresh: true, filler }], observedAt: new Date().toISOString(), dataQuality: {} };
  return { payload, bytes: JSON.stringify(payload).length };
}
export function budgetPayload(mutate?: (p: any) => void): FetchedPayload {
  const pillars: Record<string, unknown> = {};
  for (const p of ["I", "II", "III", "IV", "V"]) pillars[p] = { allocation: 1000, spent: 100, unspent: 50, committed: 150, available: 850, year4: 500, year5: 500 };
  const payload: any = { pillars, actionStepBudgets: [{ pillar: "I", allocation: 1000, spent: 100 }], observedAt: new Date().toISOString(), validationErrors: [] };
  mutate?.(payload);
  return { payload, bytes: JSON.stringify(payload).length };
}

export interface DepOverrides {
  fetchUnit?: (unitId: string, call: number) => Promise<FetchedPayload>;
  fetchBudget?: (call: number) => Promise<FetchedPayload>;
  rpc?: OrchestratorDeps["rpc"];
}
export function makeDeps(rpc: OrchestratorDeps["rpc"], o: DepOverrides = {}) {
  const unitCalls: Record<string, number> = {};
  let budgetCalls = 0;
  const logs: string[] = [];
  const deps: OrchestratorDeps = {
    rpc: o.rpc ?? rpc,
    fetchUnit: (unitId) => { unitCalls[unitId] = (unitCalls[unitId] ?? 0) + 1; return o.fetchUnit ? o.fetchUnit(unitId, unitCalls[unitId]) : Promise.resolve(unitPayload(unitId)); },
    fetchBudget: () => { budgetCalls++; return o.fetchBudget ? o.fetchBudget(budgetCalls) : Promise.resolve(budgetPayload()); },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => Date.now(),
    log: (m) => { logs.push(m); },
  };
  return { deps, unitCalls, logs, budgetCalls: () => budgetCalls };
}
/** Fast retry settings for tests (same logic, shorter waits). */
export const FAST = { backoffBaseMs: 40, backoffMaxMs: 400, rateLimitBackoffMs: 150, rateLimitMaxMs: 1200, fetchSpacingMs: 0, heartbeatMs: 0, deadlineMs: 60000 };
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Failure simulations for the monthly snapshot pipeline.
// Run against the isolated local database only — see README.md in this folder.
import { assert, assertEquals, assertMatch, assertNotEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { runMonthlyRefresh, SourceError } from "../../functions/monthly-refresh/orchestrator.ts";
import { resolveActivePublication } from "../../functions/get-snapshot/publication.ts";
import { budgetPayload, FAST, makeDeps, restFor, rpcOf, sleep, sqlFor, unitPayload, UNITS } from "./harness.ts";

const sql = sqlFor("scn");
const rest = await restFor(55433, "service_role");
const rpc = rpcOf(rest);
const opts = { sanitizeOps: false, sanitizeResources: false };

// deno-lint-ignore no-explicit-any
async function q<T = any>(fn: () => Promise<T>, tries = 40): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) { try { return await fn(); } catch (e) { last = e; await sleep(250); } }
  throw last;
}
const reset = () => q(() => sql`select public.test_reset()`);
const currentMonth = async () => (await q(() => sql`select public.snapshot_current_month() m`))[0].m as string;
const state = async () => (await q(() => sql`select * from public.monthly_refresh_state where id = 'singleton'`))[0];
const pubs = async (month: string) => await q(() => sql`
  select p.id, p.status, p.total_units, p.succeeded_units, p.budget_included, p.invalidation_reason, p.validation_details,
         (select count(*)::int from public.monthly_unit_snapshots u where u.publication_id = p.id) as unit_rows,
         (select count(*)::int from public.monthly_budget_snapshots b where b.publication_id = p.id) as budget_rows
  from public.monthly_snapshot_publications p where p.month = ${month} order by p.created_at`);
const attempts = async (month: string) => await q(() => sql`select * from public.monthly_refresh_attempts where month = ${month} order by attempt_number`);
const tick = async () => (await q(() => sql`select public.snapshot_recovery_tick() t`))[0].t as boolean;

/** What a dashboard would receive right now, through the real reader code. */
async function served() {
  const pub = await q(() => resolveActivePublication(rest));
  const { data: units } = await rest.from("monthly_unit_snapshots").select("unit_id, payload").eq("publication_id", pub!.id).eq("view_type", "all");
  const { data: budget } = await rest.from("monthly_budget_snapshots").select("payload").eq("publication_id", pub!.id);
  return { pub: pub!, units: units ?? [], budget: budget ?? [] };
}
async function assertPreviousSnapshotServed(label: string) {
  const s = await served();
  const cur = await currentMonth();
  assertNotEquals(s.pub.month, cur, `${label}: current month must not be served`);
  assertEquals(s.pub.id, "00000000-0000-4000-8000-000000000001", `${label}: previous snapshot must stay active`);
  assertEquals(s.units.length, 26, `${label}: 26 units served`);
  // deno-lint-ignore no-explicit-any
  assert(s.units.every((u: any) => u.payload.data[0].previous === true), `${label}: payloads are the previous snapshot's`);
  assertEquals(s.budget.length, 1, `${label}: budget served`);
  assertEquals(s.pub.is_current, false);
}
async function assertPublishedCurrent(label: string) {
  const cur = await currentMonth();
  const s = await served();
  assertEquals(s.pub.month, cur, `${label}: current month served`);
  assertEquals(s.units.length, 26);
  // deno-lint-ignore no-explicit-any
  assertEquals(new Set(s.units.map((u: any) => u.unit_id)).size, 26, `${label}: 26 distinct units`);
  // deno-lint-ignore no-explicit-any
  assertEquals([...s.units.map((u: any) => u.unit_id)].sort(), [...UNITS].sort(), `${label}: exactly the registered units`);
  assertEquals(s.budget.length, 1);
  const st = await state();
  assertEquals(st.current_status, "success");
  assertEquals(st.active_publication_id, s.pub.id);
  assertEquals(st.lease_token, null);
  const live = (await pubs(cur)).filter((p) => p.status === "published");
  assertEquals(live.length, 1, `${label}: exactly one published record for the month`);
  return s;
}

Deno.test("01 successful synchronization: 26 units (27 MB) + budget, bounded memory, atomic publication", opts, async () => {
  await reset();
  const { deps } = makeDeps(rpc, { fetchUnit: async (u) => { await sleep(5); return unitPayload(u, 1_035_000); } });
  const r = await runMonthlyRefresh(deps, { ...FAST });
  assertEquals(r.ok, true, r.error);
  assertEquals(r.units, 26);
  assert(r.unitPayloadBytes! > 26_000_000, `total payload ${r.unitPayloadBytes}`);
  assert(r.stats.peakHeldPayloads <= 3, `held at most 3 payloads at once, saw ${r.stats.peakHeldPayloads}`);
  assert(r.stats.peakInflightBytes <= 6 * 1024 * 1024, `in-flight bytes ${r.stats.peakInflightBytes}`);
  await assertPublishedCurrent("01");
  const a = await attempts(await currentMonth());
  assertEquals(a.length, 1); assertEquals(a[0].status, "success"); assertEquals(a[0].units_succeeded, 26); assertEquals(a[0].budget_status, "ok");
  assert(a[0].completed_at !== null);
  console.log(`   measured: ${r.unitPayloadBytes} payload bytes, peak ${r.stats.peakHeldPayloads} payloads held, peak ${r.stats.peakInflightBytes} bytes being written, ${r.stats.durationMs} ms`);
});

Deno.test("02 payload-aware batching: large units are written fewer at a time", opts, async () => {
  await reset();
  const { deps } = makeDeps(rpc, { fetchUnit: async (u) => unitPayload(u, 2_600_000) });
  const r = await runMonthlyRefresh(deps, { ...FAST, fetchConcurrency: 3, maxInflightBytes: 6 * 1024 * 1024 });
  assertEquals(r.ok, true, r.error);
  assert(r.stats.peakInflightBytes <= 6 * 1024 * 1024, `in-flight ${r.stats.peakInflightBytes}`);
  assert(r.stats.peakInflightBytes < 3 * 2_600_000, "three 2.6 MB units were never written at the same time");
});

Deno.test("03 failure right after publication preparation: nothing visible, retry scheduled", opts, async () => {
  await reset();
  const { deps } = makeDeps(rpc, { fetchBudget: () => Promise.reject(new Error("boom right after begin")) });
  const r = await runMonthlyRefresh(deps, { ...FAST });
  assertEquals(r.ok, false);
  await assertPreviousSnapshotServed("03");
  const cur = await currentMonth();
  const p = await pubs(cur);
  assertEquals(p.length, 1); assertEquals(p[0].status, "invalidated"); assertEquals(p[0].unit_rows, 0);
  const st = await state();
  assertEquals(st.current_status, "pending_retry"); assertEquals(st.lease_token, null);
  const mins = (new Date(st.next_retry_at).getTime() - Date.now()) / 60000;
  assert(mins > 28 && mins < 31, `first retry in ~30 minutes, got ${mins}`);
  const a = await attempts(cur);
  assertEquals(a[0].status, "failed"); assertMatch(a[0].error_message, /boom right after begin/); assert(a[0].completed_at !== null);
});

Deno.test("04 failure halfway through unit ingestion: partial data never served, evidence kept", opts, async () => {
  await reset();
  // Units are requested in the registry's order; the 14th one fails after 13 have been staged.
  let order: string[] = [];
  const spy: typeof rpc = async (fn, args) => { const out = await rpc(fn, args); if (fn === "snapshot_begin_run") order = out.data?.expected_units ?? []; return out; };
  const { deps } = makeDeps(rpc, { rpc: spy, fetchUnit: (u) => u === order[13] ? Promise.reject(new Error("sheet unreachable")) : Promise.resolve(unitPayload(u)) });
  const r = await runMonthlyRefresh(deps, { ...FAST, fetchConcurrency: 1 });
  assertEquals(r.ok, false);
  await assertPreviousSnapshotServed("04");
  const cur = await currentMonth();
  const p = await pubs(cur);
  assertEquals(p[0].status, "invalidated");
  assertEquals(p[0].unit_rows, 0, "partial payloads are removed");
  assertEquals(p[0].validation_details.staged_units_at_failure, 13, "manifest records the 13 units staged before the failure");
  assertEquals(p[0].validation_details.staged_manifest.length, 13);
  const a = await attempts(cur);
  assertEquals(a[0].status, "failed"); assertEquals(a[0].units_succeeded, 13); assertMatch(a[0].error_message, /sheet unreachable/);
  assertEquals((await state()).current_status, "pending_retry");
});

Deno.test("05 Google Sheets rate limiting: transient limits are retried, persistent limits fail safely", opts, async () => {
  await reset();
  const limited = new Set([UNITS[2], UNITS[9]]);
  let t = makeDeps(rpc, { fetchUnit: (u, call) => limited.has(u) && call <= 2 ? Promise.reject(new Error("Data source is temporarily rate-limited.")) : Promise.resolve(unitPayload(u)) });
  let r = await runMonthlyRefresh(t.deps, { ...FAST });
  assertEquals(r.ok, true, r.error);
  assertEquals(t.unitCalls[UNITS[2]], 3); assertEquals(r.stats.unitFetchRetries, 4);
  assertEquals(r.stats.rateLimitWaits, 4, "rate limits use the longer shared wait");
  await assertPublishedCurrent("05a");

  // The December production case: the per-minute quota runs out near the end of the run and
  // only clears after a real wait. Every fetch pauses, then the run completes.
  await reset();
  let quotaResetsAt = 0; let callsDuringPause = 0; let served = 0;
  t = makeDeps(rpc, { fetchUnit: (u) => {
    if (served >= 23 && quotaResetsAt === 0) quotaResetsAt = Date.now() + 250;
    if (quotaResetsAt && Date.now() < quotaResetsAt) { callsDuringPause++; return Promise.reject(new Error("Data source is temporarily rate-limited. Please retry in about a minute.")); }
    served++; return Promise.resolve(unitPayload(u));
  } });
  r = await runMonthlyRefresh(t.deps, { ...FAST, rateLimitBackoffMs: 300 });
  assertEquals(r.ok, true, r.error);
  assert(callsDuringPause <= 3, `fetches stop while the source is limited (saw ${callsDuringPause} calls)`);
  await assertPublishedCurrent("05 quota exhausted near the end");

  await reset();
  t = makeDeps(rpc, { fetchUnit: (u) => u === UNITS[4] ? Promise.reject(new Error("Data source is temporarily unavailable.")) : Promise.resolve(unitPayload(u)) });
  r = await runMonthlyRefresh(t.deps, { ...FAST });
  assertEquals(r.ok, false);
  assertEquals(t.unitCalls[UNITS[4]], 3, "bounded: exactly 3 tries");
  await assertPreviousSnapshotServed("05b");

  await reset();
  t = makeDeps(rpc, { fetchUnit: (u) => Promise.resolve(u === UNITS[7] ? { payload: { ...(unitPayload(u).payload as object), stale: true }, bytes: 5000 } : unitPayload(u)) });
  r = await runMonthlyRefresh(t.deps, { ...FAST });
  assertEquals(r.ok, false); assertMatch(r.error!, /cached copy/);
  await assertPreviousSnapshotServed("05c cached (stale) unit payload");
});

Deno.test("05d request pacing keeps a run under the source quota", opts, async () => {
  await reset();
  const starts: number[] = [];
  const t = makeDeps(rpc, {
    fetchBudget: () => { starts.push(Date.now()); return Promise.resolve(budgetPayload()); },
    fetchUnit: (u) => { starts.push(Date.now()); return Promise.resolve(unitPayload(u)); },
  });
  const r = await runMonthlyRefresh(t.deps, { ...FAST, fetchSpacingMs: 40, fetchConcurrency: 3 });
  assertEquals(r.ok, true, r.error);
  assertEquals(starts.length, 27); assertEquals(r.stats.sourceRequests, 27, "one request per unit plus the budget, no repeats");
  const gaps = starts.slice(1).map((s, i) => s - starts[i]);
  assert(Math.min(...gaps) >= 35, `fetches start at least one spacing apart even with 3 workers (smallest gap ${Math.min(...gaps)} ms)`);
  // Busiest 1-second window: at most 1000/40 = 25 starts (plus one at the edge).
  const busiest = Math.max(...starts.map((s) => starts.filter((x) => x >= s && x < s + 1000).length));
  assert(busiest <= 26, `request rate is capped (busiest second had ${busiest} starts)`);
  await assertPublishedCurrent("05d");
});

Deno.test("05e Retry-After is respected, backoff is exponential, jittered and bounded", opts, async () => {
  // The source asks for 600 ms: no fetch of any unit starts before that, although the configured backoff is far shorter.
  await reset();
  let limitedAt = 0; let earliestAfter = Infinity;
  let t = makeDeps(rpc, { fetchUnit: (u, call) => {
    if (u === UNITS[5] && call === 1) { limitedAt = Date.now(); return Promise.reject(new SourceError("Data source is temporarily rate-limited.", { rateLimited: true, retryAfterMs: 600 })); }
    if (limitedAt) earliestAfter = Math.min(earliestAfter, Date.now() - limitedAt);
    return Promise.resolve(unitPayload(u));
  } });
  let r = await runMonthlyRefresh(t.deps, { ...FAST, rateLimitBackoffMs: 20, fetchConcurrency: 1 });
  assertEquals(r.ok, true, r.error);
  assert(earliestAfter >= 595, `no fetch before Retry-After elapsed (first one after ${earliestAfter} ms)`);
  assertEquals(r.stats.retryAfterHonored, 1); assertEquals(t.unitCalls[UNITS[5]], 2);
  await assertPublishedCurrent("05e retry-after");

  // A Retry-After that does not fit in the run's time budget: the run fails at once instead of retrying early.
  await reset();
  t = makeDeps(rpc, { fetchUnit: (u) => u === UNITS[5] ? Promise.reject(new SourceError("Data source is temporarily rate-limited.", { rateLimited: true, retryAfterMs: 3_600_000 })) : Promise.resolve(unitPayload(u)) });
  const began = Date.now();
  r = await runMonthlyRefresh(t.deps, { ...FAST, fetchConcurrency: 1 });
  assertEquals(r.ok, false); assertMatch(r.error!, /does not fit in this run/);
  assertEquals(t.unitCalls[UNITS[5]], 1, "not retried before the requested time");
  assert(Date.now() - began < 5000, "the run does not sit waiting");
  await assertPreviousSnapshotServed("05e retry-after too long");

  // Jitter and ceiling: with jitter 0 the wait is half of min(max, base * 2^(n-1)); with jitter ~1 it is all of it.
  for (const [jitter, expected] of [[0, [50, 100, 150, 150]], [0.999999, [100, 200, 300, 300]]] as const) {
    await reset();
    const calls: number[] = [];
    t = makeDeps(rpc, { fetchUnit: (u) => { if (u !== UNITS[0]) return Promise.resolve(unitPayload(u)); calls.push(Date.now()); return Promise.reject(new SourceError("rate-limited", { rateLimited: true })); } });
    t.deps.random = () => jitter;
    r = await runMonthlyRefresh(t.deps, { ...FAST, fetchConcurrency: 1, fetchAttempts: 5, rateLimitBackoffMs: 100, rateLimitMaxMs: 300 });
    assertEquals(r.ok, false);
    assertEquals(calls.length, 5, "bounded: exactly 5 tries");
    const waits = calls.slice(1).map((c, i) => c - calls[i]);
    waits.forEach((w, i) => assert(w >= expected[i] - 5 && w <= expected[i] + 120, `jitter ${jitter}: wait ${i + 1} was ${w} ms, expected about ${expected[i]} ms`));
  }
  await assertPreviousSnapshotServed("05e bounded backoff");
});

Deno.test("05f a source that stays rate-limited cannot cause a request loop", opts, async () => {
  await reset();
  const cur = await currentMonth();
  // Every unit is refused. One run makes: 1 budget request + at most fetchAttempts per unit that was started.
  const t = makeDeps(rpc, { fetchUnit: () => Promise.reject(new SourceError("Data source is temporarily rate-limited.", { rateLimited: true })) });
  const r = await runMonthlyRefresh(t.deps, { ...FAST, fetchConcurrency: 3 });
  assertEquals(r.ok, false);
  const unitRequests = Object.values(t.unitCalls).reduce((a, b) => a + b, 0);
  assert(unitRequests <= 9, `at most 3 units x 3 tries before the run stops (made ${unitRequests})`);
  assertEquals(r.stats.sourceRequests, unitRequests + 1);
  assert(Object.keys(t.unitCalls).length <= 3, "the remaining 23 units are never requested once one unit has failed");
  const recorded = (await attempts(cur))[0].details.failure;
  assertEquals(recorded.stats.sourceRequests, r.stats.sourceRequests, "request count is stored with the failed attempt");
  assert(recorded.stats.durationMs > 0 && recorded.stats.rateLimitWaits >= 1, "duration and rate-limit waits are stored with the failed attempt");
  // Nothing starts another run until the scheduled retry time, however often the recovery check runs.
  const st = await state();
  assertEquals(st.current_status, "pending_retry");
  const minutes = (new Date(st.next_retry_at).getTime() - Date.now()) / 60000;
  assert(minutes > 29 && minutes < 31, `next retry is 30 minutes away, got ${minutes}`);
  for (let i = 0; i < 5; i++) assertEquals(await tick(), false, "recovery check does not start a run before the retry time");
  // A duplicate trigger while a run holds the lease makes no source request at all.
  await reset();
  let release: () => void = () => {}; const gate = new Promise<void>((res) => { release = res; });
  const first = makeDeps(rpc, { fetchUnit: async (u) => { await gate; return unitPayload(u); } });
  const running = runMonthlyRefresh(first.deps, { ...FAST });
  await sleep(300);
  const dup = makeDeps(rpc);
  const d = await runMonthlyRefresh(dup.deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(d.skipped, true); assertEquals(d.stats.sourceRequests, 0); assertEquals(dup.budgetCalls(), 0);
  release();
  assertEquals((await running).ok, true);
  // Once the month is published, later triggers make no source request either.
  const again = makeDeps(rpc);
  const a = await runMonthlyRefresh(again.deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(a.skipped, true); assertEquals(a.stats.sourceRequests, 0);
  assertEquals(await tick(), false);
  assertEquals((await attempts(cur)).length, 1, "skipped triggers are not recorded as attempts");
});

Deno.test("06 missing or invalid budget: no budget-less publication", opts, async () => {
  const cases: Array<[string, () => Promise<ReturnType<typeof budgetPayload>>, RegExp]> = [
    ["rate limited", () => Promise.reject(new Error("Data source is temporarily rate-limited. Please retry in about a minute.")), /rate-limited/],
    ["pillar missing", () => Promise.resolve(budgetPayload((p) => { delete p.pillars.V; })), /pillar V is missing/],
    ["non-numeric amount", () => Promise.resolve(budgetPayload((p) => { p.pillars.II.spent = "n/a"; })), /pillar II has no numeric spent/],
    ["no action steps", () => Promise.resolve(budgetPayload((p) => { p.actionStepBudgets = []; })), /actionStepBudgets is empty/],
    ["flagged unavailable", () => Promise.resolve(budgetPayload((p) => { p.budgetUnavailable = true; })), /flagged unavailable/],
    ["cached copy", () => Promise.resolve(budgetPayload((p) => { p.stale = true; })), /cached copy/],
  ];
  for (const [name, fetchBudget, expected] of cases) {
    await reset();
    const { deps, unitCalls } = makeDeps(rpc, { fetchBudget });
    const r = await runMonthlyRefresh(deps, { ...FAST });
    assertEquals(r.ok, false, name);
    assertMatch(r.error!, expected, name);
    assertEquals(Object.keys(unitCalls).length, 0, `${name}: no unit is fetched when the budget is unusable`);
    await assertPreviousSnapshotServed(`06 ${name}`);
    assertEquals((await state()).current_status, "pending_retry", name);
  }
});

Deno.test("07 abrupt termination (process killed mid-ingestion) and automatic recovery", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const child = new Deno.Command(Deno.execPath(), { args: ["run", "-A", new URL("./crash_runner.ts", import.meta.url).pathname, "2"], stdout: "null", stderr: "null" }).spawn();
  let staged = 0;
  for (let i = 0; i < 200 && staged < 8; i++) { await sleep(50); staged = (await pubs(cur))[0]?.unit_rows ?? 0; }
  assert(staged >= 8, `process reached ingestion (staged ${staged})`);
  child.kill("SIGKILL"); await child.status;
  let st = await state();
  assertEquals(st.current_status, "in_progress", "state is stranded exactly like the December incident");
  await assertPreviousSnapshotServed("07 while stranded");
  assertEquals(await tick(), false, "lease still valid: recovery does not start a second run");
  await sleep(2300); // lease TTL in this test is 2 s
  assertEquals(await tick(), true, "expired lease detected: recovery asks for a new run");
  st = await state();
  assertEquals(st.current_status, "pending_retry"); assertEquals(st.lease_token, null);
  const a = await attempts(cur);
  assertEquals(a[0].status, "failed"); assertMatch(a[0].error_message, /Abandoned/); assert(a[0].completed_at !== null);
  const p = await pubs(cur);
  assertEquals(p[0].status, "invalidated"); assertEquals(p[0].unit_rows, 0);
  assert(p[0].validation_details.staged_units_at_failure >= 8);
  await assertPreviousSnapshotServed("07 after reaping");
  const r = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(r.ok, true, r.error);
  await assertPublishedCurrent("07 recovered");
  assertEquals((await attempts(cur)).map((x) => x.status), ["failed", "success"]);
  assertEquals(await tick(), false, "nothing left to do");
});

Deno.test("08 database restart during ingestion", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const { deps } = makeDeps(rpc, { fetchUnit: async (u) => { await sleep(150); return unitPayload(u); } });
  const run = runMonthlyRefresh(deps, { ...FAST, fetchConcurrency: 2, backoffBaseMs: 400, rpcAttempts: 4, ttlSeconds: 3 });
  let staged = 0;
  for (let i = 0; i < 200 && staged < 6; i++) { await sleep(50); staged = (await pubs(cur))[0]?.unit_rows ?? 0; }
  assert(staged >= 6);
  const restart = await new Deno.Command("/tmp/isopg/run.sh", { args: ["pg_ctl", "-D", "/tmp/isopg/data", "restart", "-m", "immediate", "-w"], stdout: "null", stderr: "null" }).output();
  assertEquals(restart.code, 0, "database restarted");
  const r = await run;
  console.log(`   outcome of the interrupted run: ${r.ok ? "completed after reconnecting" : "failed safely: " + r.error} (database-call retries: ${r.stats.rpcRetries})`);
  if (!r.ok) {
    await assertPreviousSnapshotServed("08 after restart");
    let should = await tick();
    if (!should) { await sleep(3200); should = await tick(); } // failure could not be recorded: wait for the lease to expire
    const st = await state();
    assert(should || st.current_status === "pending_retry", "a retry is scheduled or requested");
    assertEquals((await pubs(cur)).filter((p) => p.status === "published").length, 0);
    await q(() => sql`update public.monthly_refresh_state set next_retry_at = clock_timestamp() where id = 'singleton' and current_status = 'pending_retry'`);
    assertEquals(await tick(), true);
    const again = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "cron-retry" });
    assertEquals(again.ok, true, again.error);
  }
  await assertPublishedCurrent("08");
  const all = await pubs(cur);
  assertEquals(all.filter((p) => p.status === "staged").length, 0, "no staged leftovers");
});

Deno.test("08b database unavailable for longer than the retry budget: run fails, lease expires, recovery completes", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const { deps } = makeDeps(rpc, { fetchUnit: async (u) => { await sleep(120); return unitPayload(u); } });
  const run = runMonthlyRefresh(deps, { ...FAST, fetchConcurrency: 1, backoffBaseMs: 100, rpcAttempts: 2, ttlSeconds: 2 });
  let staged = 0;
  for (let i = 0; i < 200 && staged < 5; i++) { await sleep(50); staged = (await pubs(cur))[0]?.unit_rows ?? 0; }
  assert(staged >= 5);
  const pg = (...args: string[]) => new Deno.Command("/tmp/isopg/run.sh", { args: ["pg_ctl", "-D", "/tmp/isopg/data", ...args], stdout: "null", stderr: "null" }).output();
  assertEquals((await pg("stop", "-m", "immediate", "-w")).code, 0, "database stopped");
  const r = await run;
  assertEquals(r.ok, false);
  assertMatch(r.error!, /failure not recorded/, "the run could not even report its failure");
  await sleep(1500);
  assertEquals((await pg("start", "-w", "-l", "/tmp/isopg/log", "-o", "-p 55432 -k /tmp/isopg -c listen_addresses=127.0.0.1 -c fsync=off")).code, 0, "database started again");
  await assertPreviousSnapshotServed("08b after outage");
  const st = await state();
  assertEquals(st.current_status, "in_progress", "stranded, as after an abrupt termination");
  assert(new Date(st.lease_expires_at).getTime() < Date.now(), "its lease has expired");
  assertEquals((await pubs(cur))[0].status, "staged", "staged records survived the crash but are not visible");
  assertEquals(await tick(), true, "recovery detects the abandoned run");
  assertEquals((await pubs(cur))[0].status, "invalidated");
  const again = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(again.ok, true, again.error);
  await assertPublishedCurrent("08b");
});

Deno.test("08c a run that exceeds its time budget reports failure itself", opts, async () => {
  await reset();
  const { deps } = makeDeps(rpc, { fetchUnit: async (u) => { await sleep(80); return unitPayload(u); } });
  const r = await runMonthlyRefresh(deps, { ...FAST, fetchConcurrency: 1, deadlineMs: 400 });
  assertEquals(r.ok, false); assertMatch(r.error!, /time budget/);
  assertEquals((await state()).current_status, "pending_retry");
  await assertPreviousSnapshotServed("08c");
});

Deno.test("09 automatic recovery of a stale in_progress attempt left by the old pipeline (the December state)", opts, async () => {
  await reset();
  const cur = await currentMonth();
  // Reproduce production as found on 2 Dec: state in_progress with no owner, an unfinished attempt,
  // and a publication row with no records behind it.
  await q(() => sql.begin(async (t) => {
    await t`select set_config('app.snapshot_maintenance', 'on', true)`;
    await t`insert into public.monthly_snapshot_publications (month, total_units, succeeded_units, budget_included, status, invalidated_at, invalidation_reason)
            values (${cur}, 26, 26, true, 'invalidated', now(), 'ghost')`;
    await t`insert into public.monthly_refresh_attempts (month, attempt_number, status, triggered_by) values (${cur}, 1, 'in_progress', 'cron')`;
    await t`update public.monthly_refresh_state set current_status = 'in_progress', last_attempt_at = now() - interval '34 hours' where id = 'singleton'`;
  }));
  await assertPreviousSnapshotServed("09 ghost present");
  assertEquals(await tick(), true, "stale in_progress detected and a run requested");
  let st = await state();
  assertEquals(st.current_status, "pending_retry");
  let a = await attempts(cur);
  assertEquals(a[0].status, "failed"); assertMatch(a[0].error_message, /Abandoned/);
  const r = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(r.ok, true, r.error);
  await assertPublishedCurrent("09");
  const p = await pubs(cur);
  assertEquals(p.map((x) => x.status).sort(), ["invalidated", "published"], "the ghost record is kept and no longer blocks the month");
  a = await attempts(cur);
  assertEquals(a.map((x) => [x.attempt_number, x.status]), [[1, "failed"], [2, "success"]]);
  st = await state();
  assertEquals(st.attempts_this_month, 2);
});

Deno.test("10 concurrent and duplicate synchronization requests", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const slow = () => makeDeps(rpc, { fetchUnit: async (u) => { await sleep(20); return unitPayload(u); } }).deps;
  const results = await Promise.all([runMonthlyRefresh(slow(), { ...FAST }), runMonthlyRefresh(slow(), { ...FAST }), runMonthlyRefresh(slow(), { ...FAST })]);
  assertEquals(results.filter((r) => r.ok && !r.skipped).length, 1, "exactly one run did the work");
  assertEquals(results.filter((r) => r.skipped && r.reason === "lease_held").length, 2, "the others were refused");
  await assertPublishedCurrent("10");
  assertEquals((await pubs(cur)).length, 1, "one publication record");
  assertEquals((await attempts(cur)).length, 1, "one attempt record");
  const again = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "admin" });
  assertEquals(again.skipped, true); assertEquals(again.reason, "already_published");
  assertEquals((await pubs(cur)).length, 1);
  assertEquals(await tick(), false);
});

Deno.test("11 lease expiry, then the obsolete execution resumes: it cannot interfere", opts, async () => {
  await reset();
  const cur = await currentMonth();
  let release!: () => void;
  const gate = new Promise<void>((res) => { release = res; });
  let tokenA = "";
  const rpcA: typeof rpc = async (fn, args) => { const out = await rpc(fn, args); if (fn === "snapshot_begin_run" && out.data?.lease_token) tokenA = out.data.lease_token; return out; };
  const a = makeDeps(rpc, { rpc: rpcA, fetchUnit: async (u) => { if (UNITS.indexOf(u) >= 0 && Object.keys(a.unitCalls).length > 5) await gate; return unitPayload(u); } });
  const runA = runMonthlyRefresh(a.deps, { ...FAST, ttlSeconds: 1, fetchConcurrency: 1 });
  await sleep(1500); // A is stuck; its 1-second lease has expired
  assertEquals(await tick(), true, "A's expired lease is reaped");
  const afterReap = await pubs(cur);
  assertEquals(afterReap[0].status, "invalidated");
  const b = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(b.ok, true, b.error);
  const before = await q(() => sql`select unit_id, md5(payload::text) h from public.monthly_unit_snapshots where publication_id = ${b.publicationId!} order by unit_id`);
  release(); // the obsolete execution wakes up
  const ra = await runA;
  assertEquals(ra.ok, false); assertEquals(ra.leaseLost, true, "A learns it lost the lease");
  for (const [fn, args] of [
    ["snapshot_stage_unit", { p_lease_token: tokenA, p_unit_id: "GSR", p_payload: unitPayload("GSR").payload }],
    ["snapshot_stage_budget", { p_lease_token: tokenA, p_payload: budgetPayload().payload }],
    ["snapshot_heartbeat", { p_lease_token: tokenA }],
    ["snapshot_fail_run", { p_lease_token: tokenA, p_error: "late failure report" }],
  ] as const) {
    const out = await rpc(fn, args as Record<string, unknown>);
    assertEquals(out.error?.code, "SN001", `${fn} with the old lease is refused`);
  }
  const promoteOld = await rpc("snapshot_promote", { p_lease_token: tokenA });
  assertEquals(promoteOld.error?.code, "SN001", "the old lease cannot publish");
  const after = await q(() => sql`select unit_id, md5(payload::text) h from public.monthly_unit_snapshots where publication_id = ${b.publicationId!} order by unit_id`);
  assertEquals(after, before, "B's published records are untouched");
  const s = await assertPublishedCurrent("11");
  assertEquals(s.pub.id, b.publicationId);
  assert(b.leaseEpoch! > ra.leaseEpoch!, "fencing: the newer run has the higher epoch");
  assertEquals((await pubs(cur)).map((p) => p.status), ["invalidated", "published"]);
});

Deno.test("12 expired lease not yet reaped: the execution cannot continue, only close itself", opts, async () => {
  await reset();
  const begin = await rpc("snapshot_begin_run", { p_triggered_by: "cron", p_ttl_seconds: 1 });
  const token = begin.data.lease_token;
  await rpc("snapshot_stage_budget", { p_lease_token: token, p_payload: budgetPayload().payload });
  await sleep(1300);
  assertEquals((await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: "GSR", p_payload: unitPayload("GSR").payload })).error?.code, "SN002");
  assertEquals((await rpc("snapshot_heartbeat", { p_lease_token: token })).error?.code, "SN002");
  assertEquals((await rpc("snapshot_promote", { p_lease_token: token })).error?.code, "SN002");
  const closed = await rpc("snapshot_fail_run", { p_lease_token: token, p_error: "closing after expiry" });
  assertEquals(closed.error, null); assertEquals(closed.data.status, "pending_retry");
  await assertPreviousSnapshotServed("12");
});

Deno.test("13 failed and repeated atomic promotion", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const begin = await rpc("snapshot_begin_run", { p_triggered_by: "admin", p_ttl_seconds: 60 });
  const token = begin.data.lease_token;
  assertEquals((await rpc("snapshot_stage_budget", { p_lease_token: token, p_payload: budgetPayload().payload })).error, null);
  for (const u of UNITS.slice(0, 25)) assertEquals((await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: u, p_payload: unitPayload(u).payload })).error, null);
  const early = await rpc("snapshot_promote", { p_lease_token: token });
  assertEquals(early.error, null); assertEquals(early.data.ok, false);
  assertEquals(early.data.problems[0].check, "missing_units"); assertEquals(early.data.problems[0].units, [UNITS[25]]);
  await assertPreviousSnapshotServed("13 after refused promotion");
  assertEquals((await pubs(cur))[0].status, "staged", "a refused promotion changes nothing");
  assertEquals((await state()).lease_token, token);
  await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: UNITS[25], p_payload: unitPayload(UNITS[25]).payload });
  const ok = await rpc("snapshot_promote", { p_lease_token: token });
  assertEquals(ok.data.ok, true); assertEquals(ok.data.already_promoted, false);
  const repeat = await rpc("snapshot_promote", { p_lease_token: token });
  assertEquals(repeat.error, null); assertEquals(repeat.data.already_promoted, true); assertEquals(repeat.data.publication_id, ok.data.publication_id);
  await assertPublishedCurrent("13");
  assertEquals((await pubs(cur)).length, 1);
  // Promotion is one transaction: an error in its last step leaves nothing published.
  await reset();
  const b2 = await rpc("snapshot_begin_run", { p_triggered_by: "admin", p_ttl_seconds: 60 });
  await rpc("snapshot_stage_budget", { p_lease_token: b2.data.lease_token, p_payload: budgetPayload().payload });
  for (const u of UNITS) await rpc("snapshot_stage_unit", { p_lease_token: b2.data.lease_token, p_unit_id: u, p_payload: unitPayload(u).payload });
  await q(() => sql`create function public.test_break_state() returns trigger language plpgsql as $$ begin if new.current_status = 'success' then raise exception 'simulated failure in the last step of promotion'; end if; return new; end $$`);
  await q(() => sql`create trigger test_break_state before update on public.monthly_refresh_state for each row execute function public.test_break_state()`);
  const broken = await rpc("snapshot_promote", { p_lease_token: b2.data.lease_token });
  await q(() => sql`drop trigger test_break_state on public.monthly_refresh_state`);
  await q(() => sql`drop function public.test_break_state()`);
  assertMatch(broken.error!.message, /simulated failure/);
  assertEquals((await pubs(cur))[0].status, "staged", "the publication step was rolled back with the rest");
  await assertPreviousSnapshotServed("13 after a failed promotion");
  const retry = await rpc("snapshot_promote", { p_lease_token: b2.data.lease_token });
  assertEquals(retry.data.ok, true, "the same run can promote once the fault is gone");
  await assertPublishedCurrent("13 retry");
});

Deno.test("14 same-month retries coexist with invalidated records; retry schedule is bounded", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const failing = () => makeDeps(rpc, { fetchUnit: (u) => u === UNITS[3] ? Promise.reject(new Error("down")) : Promise.resolve(unitPayload(u)) }).deps;
  assertEquals((await runMonthlyRefresh(failing(), { ...FAST })).ok, false);
  assertEquals((await runMonthlyRefresh(failing(), { ...FAST, triggeredBy: "cron-retry" })).ok, false);
  const ok = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(ok.ok, true, ok.error);
  assertEquals((await pubs(cur)).map((p) => p.status), ["invalidated", "invalidated", "published"]);
  assertEquals((await attempts(cur)).map((a) => [a.attempt_number, a.status]), [[1, "failed"], [2, "failed"], [3, "success"]]);
  await assertPublishedCurrent("14");

  await reset();
  await q(() => sql`insert into public.monthly_refresh_attempts (month, attempt_number, status, triggered_by, completed_at) select ${cur}, g, 'failed', 'cron-retry', now() from generate_series(1, 12) g`);
  assertEquals((await runMonthlyRefresh(failing(), { ...FAST, triggeredBy: "cron-retry" })).ok, false);
  const hours = (new Date((await state()).next_retry_at).getTime() - Date.now()) / 3600000;
  assert(hours > 2.9 && hours < 3.1, `after 12 attempts retries are 3 hours apart, got ${hours}`);
  await q(() => sql`insert into public.monthly_refresh_attempts (month, attempt_number, status, triggered_by, completed_at) select ${cur}, g, 'failed', 'cron-retry', now() from generate_series(14, 60) g`);
  const capped = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(capped.skipped, true); assertEquals(capped.reason, "retry_limit");
  assertEquals((await state()).current_status, "failed");
  assertEquals(await tick(), false, "automatic retries stop at the limit");
  await assertPreviousSnapshotServed("14 at the retry limit");
  const manual = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST, triggeredBy: "admin" });
  assertEquals(manual.ok, true, "an admin can still start a run");
  await assertPublishedCurrent("14 manual");
});

Deno.test("15 incorrect or duplicated unit identities", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const begin = await rpc("snapshot_begin_run", { p_triggered_by: "admin", p_ttl_seconds: 60 });
  const token = begin.data.lease_token;
  assertEquals(begin.data.expected_units.length, 26);
  const bogus = await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: "NOT_A_UNIT", p_payload: unitPayload("NOT_A_UNIT").payload });
  assertEquals(bogus.error?.code, "SN003");
  assertEquals((await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: "gsr", p_payload: unitPayload("gsr").payload })).error?.code, "SN003", "identity match is exact");
  await rpc("snapshot_stage_budget", { p_lease_token: token, p_payload: budgetPayload().payload });
  for (const u of UNITS) await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: u, p_payload: unitPayload(u).payload });
  const twice = await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: "GSR", p_payload: unitPayload("GSR").payload });
  assertEquals(twice.error, null); assertEquals(twice.data.staged_units, 26, "staging a unit twice replaces it, never duplicates it");
  // A stray record smuggled in beside the 26 (only possible with direct database access) blocks promotion.
  await q(() => sql`insert into public.monthly_unit_snapshots (publication_id, month, unit_id, view_type, payload) values (${begin.data.publication_id}, ${cur}, 'GSR', 'cumulative', '{"data":[1]}')`);
  const p = await rpc("snapshot_promote", { p_lease_token: token });
  assertEquals(p.data.ok, false);
  assertEquals(p.data.problems.map((x: { check: string }) => x.check), ["unexpected_units", "duplicate_units"]);
  await assertPreviousSnapshotServed("15");
  // A unit removed from the registry is not accepted; a unit added to it becomes required.
  await q(() => sql`delete from public.monthly_unit_snapshots where publication_id = ${begin.data.publication_id} and view_type = 'cumulative'`);
  await q(() => sql`insert into public.snapshot_unit_registry (unit_id) values ('NEWUNIT')`);
  const p2 = await rpc("snapshot_promote", { p_lease_token: token });
  await q(() => sql`delete from public.snapshot_unit_registry where unit_id = 'NEWUNIT'`);
  assertEquals(p2.data.problems[0], { check: "missing_units", units: ["NEWUNIT"] });
  // A fetcher that returns the wrong unit's data for a caller-chosen id cannot add identities: only registry ids are requested.
  const fresh = makeDeps(rpc);
  await rpc("snapshot_fail_run", { p_lease_token: token, p_error: "test cleanup" });
  const r = await runMonthlyRefresh(fresh.deps, { ...FAST, triggeredBy: "admin" });
  assertEquals(r.ok, true); assertEquals(Object.keys(fresh.unitCalls).sort(), [...UNITS].sort(), "the run asks for exactly the registry's units");
});

Deno.test("16 oversized or malformed unit payloads", opts, async () => {
  await reset();
  const t = makeDeps(rpc, { fetchUnit: (u) => Promise.resolve(unitPayload(u, u === UNITS[5] ? 9_000_000 : 4000)) });
  const r = await runMonthlyRefresh(t.deps, { ...FAST });
  assertEquals(r.ok, false); assertMatch(r.error!, /above the 8388608-byte per-unit limit/);
  assertEquals(t.unitCalls[UNITS[5]], 1, "an oversized payload is not retried");
  await assertPreviousSnapshotServed("16 oversized");
  await reset();
  const begin = await rpc("snapshot_begin_run", { p_triggered_by: "admin", p_ttl_seconds: 60 });
  const token = begin.data.lease_token;
  const big = await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: "GSR", p_payload: unitPayload("GSR", 9_000_000).payload });
  assertEquals(big.error?.code, "SN004"); assertMatch(big.error!.message, /8 MB per-unit limit/);
  for (const [bad, why] of [[{ data: [] }, /data array is empty/], [{ rows: [1] }, /no data array/], [{ error: "x", data: [1] }, /source returned an error/], [[1, 2], /not an object/]] as const) {
    const out = await rpc("snapshot_stage_unit", { p_lease_token: token, p_unit_id: "GSR", p_payload: bad });
    assertEquals(out.error?.code, "SN004"); assertMatch(out.error!.message, why);
  }
  await rpc("snapshot_fail_run", { p_lease_token: token, p_error: "test cleanup" });
});

Deno.test("17 published snapshots are immutable and only the promotion function can publish", opts, async () => {
  await reset();
  const cur = await currentMonth();
  const r = await runMonthlyRefresh(makeDeps(rpc).deps, { ...FAST });
  assertEquals(r.ok, true);
  const pid = r.publicationId!;
  // Through the backend key (what an edge function has): no direct write is possible at all.
  for (const attempt of [
    () => rest.from("monthly_unit_snapshots").update({ payload: { data: [] } }).eq("publication_id", pid),
    () => rest.from("monthly_unit_snapshots").delete().eq("publication_id", pid),
    () => rest.from("monthly_budget_snapshots").delete().eq("publication_id", pid),
    () => rest.from("monthly_snapshot_publications").update({ status: "invalidated" }).eq("id", pid),
    () => rest.from("monthly_snapshot_publications").insert({ month: "2099-01", total_units: 26, succeeded_units: 26, budget_included: true, status: "published" }),
    () => rest.from("monthly_refresh_state").update({ active_publication_id: null }).eq("id", "singleton"),
    () => rest.from("monthly_refresh_attempts").delete().eq("month", cur),
  ]) {
    const out = await attempt();
    assertEquals(out.error?.code, "42501", "permission denied for direct writes");
  }
  // Even with full database rights, the guards refuse unless maintenance mode is declared.
  const guarded = async (fn: () => Promise<unknown>) => { try { await fn(); return "allowed"; } catch (e) { return (e as Error).message; } };
  assertMatch(await guarded(() => sql`update public.monthly_unit_snapshots set payload = '{"data":[1]}' where publication_id = ${pid}`), /SNAPSHOT_GUARD/);
  assertMatch(await guarded(() => sql`delete from public.monthly_budget_snapshots where publication_id = ${pid}`), /SNAPSHOT_GUARD/);
  assertMatch(await guarded(() => sql`delete from public.monthly_snapshot_publications where id = ${pid}`), /SNAPSHOT_GUARD/);
  assertMatch(await guarded(() => sql`update public.monthly_snapshot_publications set status = 'staged' where id = ${pid}`), /SNAPSHOT_GUARD/);
  assertMatch(await guarded(() => sql`insert into public.monthly_snapshot_publications (month, total_units, succeeded_units, status) values ('2099-01', 26, 26, 'published')`), /only be created as staged/);
  const def = await q(() => sql`insert into public.monthly_snapshot_publications (month, total_units, succeeded_units) values ('2099-02', 26, 0) returning status`);
  assertEquals(def[0].status, "staged", "the default status is staged");
  assertMatch(await guarded(() => sql`update public.monthly_snapshot_publications set status = 'published' where month = '2099-02'`), /only the validation and promotion function/);
  assertMatch(await guarded(() => sql`update public.monthly_refresh_state set active_publication_id = (select id from public.monthly_snapshot_publications where month = '2099-02') where id = 'singleton'`), /must be a published one/);
  assertMatch(await guarded(() => sql`update public.monthly_refresh_state set lease_epoch = lease_epoch - 1 where id = 'singleton'`), /never goes backwards/);
  // A declared maintenance transaction can still make a deliberate correction.
  await q(() => sql.begin(async (t) => {
    await t`select set_config('app.snapshot_maintenance', 'on', true)`;
    await t`update public.monthly_unit_snapshots set observed_at = observed_at where publication_id = ${pid} and unit_id = 'GSR'`;
  }));
  await assertPublishedCurrent("17");
});

Deno.test("18 privileged functions are backend-only", opts, async () => {
  await reset();
  for (const role of [null, "anon", "authenticated"]) {
    const r = await restFor(55433, role);
    for (const [fn, args] of [
      ["snapshot_begin_run", {}], ["snapshot_promote", { p_lease_token: crypto.randomUUID() }],
      ["snapshot_fail_run", { p_lease_token: crypto.randomUUID(), p_error: "x" }], ["snapshot_recovery_tick", {}],
      ["snapshot_internal_reap", {}], ["snapshot_active_publication", {}], ["snapshot_heartbeat", { p_lease_token: crypto.randomUUID() }],
      ["snapshot_stage_unit", { p_lease_token: crypto.randomUUID(), p_unit_id: "GSR", p_payload: {} }],
    ] as const) {
      const out = await r.rpc(fn, args);
      assertEquals(out.error?.code, "42501", `${role ?? "no token"} cannot call ${fn}`);
    }
  }
  for (const fn of ["snapshot_recovery_tick", "snapshot_internal_reap", "snapshot_internal_schedule_retry", "snapshot_internal_close_failed"]) {
    const out = await rest.rpc(fn, fn.endsWith("retry") ? { p_month: "2026-12", p_error: "x", p_retry_now: true } : fn.endsWith("failed") ? { p_attempt_id: null, p_publication_id: null, p_error: "x", p_details: {} } : {});
    assertEquals(out.error?.code, "42501", `the backend key cannot call internal function ${fn}`);
  }
  assertEquals((await rpc("snapshot_promote", { p_lease_token: crypto.randomUUID() })).error?.code, "SN001", "a made-up lease is refused");
});

Deno.test("19 one reporting period for every reader; recovery covers a scheduled run that never started", opts, async () => {
  await reset();
  const a = await resolveActivePublication(rest);
  const b = (await rest.rpc("snapshot_active_publication")).data;
  assertEquals(a!.id, b.id);
  assertEquals(a!.is_current, false);
  // Pointer cleared: the same function falls back to the newest published record, for every reader alike.
  await q(() => sql`update public.monthly_refresh_state set active_publication_id = null where id = 'singleton'`);
  assertEquals((await resolveActivePublication(rest))!.id, a!.id);
  await reset();
  const now = new Date();
  const afterGrace = now.getUTCDate() > 1 || now.getUTCHours() * 60 + now.getUTCMinutes() >= 140;
  assertEquals(await tick(), afterGrace, "no attempt recorded for this month after the grace period: recovery starts one");
  // While a healthy run holds the lease, recovery stays out of the way.
  const begin = await rpc("snapshot_begin_run", { p_triggered_by: "cron", p_ttl_seconds: 60 });
  assertEquals(await tick(), false);
  assertEquals((await pubs(await currentMonth()))[0].status, "staged", "the live run was not reaped");
  await rpc("snapshot_fail_run", { p_lease_token: begin.data.lease_token, p_error: "test cleanup" });
});

Deno.test("20 historical snapshots: production copy is unchanged by the migration and the pending month can be published", opts, async () => {
  const msql = sqlFor("migtest");
  const mrest = await restFor(55435, "service_role");
  const unitMd5 = (await msql`select unit_id || '|' || month || '|' || md5(payload::text) l from public.monthly_unit_snapshots`).map((r) => r.l).sort();
  const expectedUnits = (await Deno.readTextFile("/tmp/isotest/prodcopy_unit_md5.txt")).trim().split("\n").sort();
  assertEquals(unitMd5, expectedUnits, "all 128 historical unit payloads are byte-identical to the backup");
  const budgetMd5 = (await msql`select month || '|' || md5(payload::text) l from public.monthly_budget_snapshots`).map((r) => r.l).sort();
  assertEquals(budgetMd5, (await Deno.readTextFile("/tmp/isotest/prodcopy_budget_md5.txt")).trim().split("\n").sort());
  const hist = await msql`select month, status from public.monthly_snapshot_publications order by month`;
  assertEquals(hist.map((h) => `${h.month}:${h.status}`), ["2026-05:published", "2026-06:published", "2026-09:published", "2026-10:published", "2026-11:incomplete", "2026-12:invalidated"]);
  const active = await resolveActivePublication(mrest);
  assertEquals(active!.month, "2026-10"); assertEquals(active!.id, "80a475f1-0fe8-422d-95ef-2f557bc450eb");
  const { data: units } = await mrest.from("monthly_unit_snapshots").select("unit_id").eq("publication_id", active!.id).eq("view_type", "all");
  assertEquals(units!.length, 26);
  for (const h of await msql`select id, total_units from public.monthly_snapshot_publications where status = 'published'`) {
    const { count } = await mrest.from("monthly_unit_snapshots").select("unit_id", { count: "exact", head: true }).eq("publication_id", h.id);
    assertEquals(count, h.total_units, "every historical published snapshot still reads in full");
  }
  // The production state as found (stranded in_progress + empty December record) recovers and publishes.
  const before = (await msql`select current_status, active_month from public.monthly_refresh_state`)[0];
  assertEquals(before.current_status, "in_progress"); assertEquals(before.active_month, "2026-10");
  assertEquals((await msql`select public.snapshot_recovery_tick() t`)[0].t, true);
  const stranded = (await msql`select status, error_message from public.monthly_refresh_attempts where id = '5d8dbb2a-e4cc-4388-9cd6-43b1cfcce5e7'`)[0];
  assertEquals(stranded.status, "failed"); assertMatch(stranded.error_message, /Abandoned/);
  const r = await runMonthlyRefresh(makeDeps(rpcOf(mrest)).deps, { ...FAST, triggeredBy: "cron-retry" });
  assertEquals(r.ok, true, r.error);
  const after = await msql`select month, status from public.monthly_snapshot_publications order by month, created_at`;
  assertEquals(after.map((h) => `${h.month}:${h.status}`), ["2026-05:published", "2026-06:published", "2026-09:published", "2026-10:published", "2026-11:incomplete", "2026-12:invalidated", "2026-12:published"]);
  assertEquals((await resolveActivePublication(mrest))!.month, r.month);
  assertEquals((await msql`select unit_id || '|' || month || '|' || md5(payload::text) l from public.monthly_unit_snapshots where month < '2026-12'`).map((x) => x.l).sort(), expectedUnits, "history still untouched after a new publication");
  await msql.end();
});

Deno.test("21 rollback never exposes an incomplete publication", opts, async () => {
  // (a) Database change rolled back (pre-migration schema, empty December record present): the reader verifies completeness itself.
  const prest = await restFor(55434, "service_role");
  const missing = await prest.rpc("snapshot_active_publication");
  assertEquals(missing.error?.code, "PGRST202", "the function does not exist in the rolled-back schema");
  const fallback = await resolveActivePublication(prest);
  assertEquals(fallback!.month, "2026-10", "October, not the empty December record and not budget-less November");
  // (b) New schema, a run in the middle of ingestion and one fully staged but not yet validated: neither is served.
  await reset();
  const begin = await rpc("snapshot_begin_run", { p_triggered_by: "admin", p_ttl_seconds: 60 });
  await rpc("snapshot_stage_budget", { p_lease_token: begin.data.lease_token, p_payload: budgetPayload().payload });
  for (const u of UNITS.slice(0, 13)) await rpc("snapshot_stage_unit", { p_lease_token: begin.data.lease_token, p_unit_id: u, p_payload: unitPayload(u).payload });
  await assertPreviousSnapshotServed("21 half staged");
  for (const u of UNITS.slice(13)) await rpc("snapshot_stage_unit", { p_lease_token: begin.data.lease_token, p_unit_id: u, p_payload: unitPayload(u).payload });
  await assertPreviousSnapshotServed("21 fully staged, not validated");
  const { resolveByCompleteness } = await import("../../functions/get-snapshot/publication.ts");
  assertEquals((await resolveByCompleteness(rest))!.id, "00000000-0000-4000-8000-000000000001", "the safety-net reader also ignores staged records");
  await rpc("snapshot_fail_run", { p_lease_token: begin.data.lease_token, p_error: "test cleanup" });
  // (c) The old orchestrator, if ever redeployed, can no longer write: its first insert is refused.
  const old = await rest.from("monthly_snapshot_publications").insert({ month: "2099-03", total_units: 26, succeeded_units: 26, budget_included: true });
  assertEquals(old.error?.code, "42501");
});

Deno.test("99 cleanup", opts, async () => { await sql.end(); });

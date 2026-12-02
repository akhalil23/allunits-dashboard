/**
 * Monthly snapshot orchestration (staged ingestion -> validation -> atomic publication).
 *
 * Every write goes through lease-checked database functions:
 *   snapshot_begin_run   acquire the lease, open a staged (invisible) publication
 *   snapshot_stage_unit  store one unit payload (idempotent), renews the lease
 *   snapshot_stage_budget
 *   snapshot_heartbeat
 *   snapshot_promote     validate against the unit registry and publish, all or nothing
 *   snapshot_fail_run    invalidate the staged publication and schedule a retry
 *
 * Dashboards keep reading the previous published snapshot until promotion succeeds.
 * This module has no Deno/Supabase imports so it can be exercised against a test database.
 */

export interface RpcError { message: string; code?: string }
export interface RpcResult { data: any; error: RpcError | null }

export interface FetchedPayload {
  payload: unknown;
  /** Serialized size of the payload in bytes, as received from the source. */
  bytes: number;
}

export interface OrchestratorDeps {
  rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult>;
  fetchUnit(unitId: string): Promise<FetchedPayload>;
  fetchBudget(): Promise<FetchedPayload>;
  sleep(ms: number): Promise<void>;
  now(): number;
  log(message: string): void;
}

export interface OrchestratorOptions {
  triggeredBy: string;
  /** Lease lifetime; renewed by every staged record and by the heartbeat. */
  ttlSeconds: number;
  /** How many unit payloads may be fetched/held at once. */
  fetchConcurrency: number;
  /** Upper bound on payload bytes being written to the database at once. */
  maxInflightBytes: number;
  /** Tries per unit / budget fetch and per database call (first try included). */
  fetchAttempts: number;
  rpcAttempts: number;
  /** Base delay for exponential backoff between tries. */
  backoffBaseMs: number;
  /**
   * Wait after a source rate limit (multiplied by the try number). The source quota is
   * counted per minute, so these waits are much longer than ordinary backoff and pause
   * every fetch, not only the one that was limited.
   */
  rateLimitBackoffMs: number;
  /** Heartbeat interval; 0 disables the timer (staging still renews the lease). */
  heartbeatMs: number;
  /** The run reports failure itself once this much time has passed. */
  deadlineMs: number;
}

export const DEFAULT_OPTIONS: OrchestratorOptions = {
  triggeredBy: 'cron',
  ttlSeconds: 600,
  fetchConcurrency: 3,
  maxInflightBytes: 6 * 1024 * 1024,
  fetchAttempts: 3,
  rpcAttempts: 3,
  backoffBaseMs: 2000,
  rateLimitBackoffMs: 20000,
  heartbeatMs: 20000,
  deadlineMs: 120000,
};

export interface RunResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  month?: string;
  publicationId?: string;
  attemptId?: string;
  leaseEpoch?: number;
  units?: number;
  unitPayloadBytes?: number;
  budget?: boolean;
  error?: string;
  /** True when this execution lost its lease and therefore changed nothing further. */
  leaseLost?: boolean;
  nextRetryAt?: string | null;
  stats: { peakHeldPayloads: number; peakInflightBytes: number; unitFetchRetries: number; rateLimitWaits: number; rpcRetries: number; durationMs: number };
}

class LeaseLostError extends Error {}
class FatalStageError extends Error {}

function isLeaseError(e: RpcError | null): boolean {
  if (!e) return false;
  return e.code === 'SN001' || e.code === 'SN002' || /^LEASE_(LOST|EXPIRED)/.test(e.message ?? '');
}

/** Errors raised deliberately by the database functions: retrying cannot help. */
function isDeterministicError(e: RpcError | null): boolean {
  if (!e) return false;
  return /^SN\d{3}$/.test(e.code ?? '') ||
    /^(LEASE_LOST|LEASE_EXPIRED|INVALID_UNIT|INVALID_PAYLOAD|CONFIG_ERROR|PROMOTION_FAILED|SNAPSHOT_GUARD)/.test(e.message ?? '');
}

export async function runMonthlyRefresh(deps: OrchestratorDeps, partial: Partial<OrchestratorOptions> = {}): Promise<RunResult> {
  const opts: OrchestratorOptions = { ...DEFAULT_OPTIONS, ...partial };
  const startedAt = deps.now();
  const stats = { peakHeldPayloads: 0, peakInflightBytes: 0, unitFetchRetries: 0, rateLimitWaits: 0, rpcRetries: 0, durationMs: 0 };
  const finish = (r: Omit<RunResult, 'stats'>): RunResult => {
    stats.durationMs = deps.now() - startedAt;
    return { ...r, stats };
  };

  /** Database call with bounded retries for transport/5xx problems only. */
  async function call(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
    let last: RpcResult = { data: null, error: { message: 'not attempted' } };
    for (let attempt = 1; attempt <= opts.rpcAttempts; attempt++) {
      try {
        last = await deps.rpc(fn, args);
      } catch (err) {
        last = { data: null, error: { message: err instanceof Error ? err.message : String(err), code: 'NETWORK' } };
      }
      if (!last.error || isDeterministicError(last.error)) return last;
      if (attempt < opts.rpcAttempts) {
        stats.rpcRetries++;
        await deps.sleep(opts.backoffBaseMs * 2 ** (attempt - 1));
      }
    }
    return last;
  }

  // 1. Acquire the lease and open a staged publication.
  const begin = await call('snapshot_begin_run', { p_triggered_by: opts.triggeredBy, p_ttl_seconds: opts.ttlSeconds });
  if (begin.error) return finish({ ok: false, error: `Could not start the run: ${begin.error.message}` });
  if (!begin.data?.acquired) {
    return finish({ ok: true, skipped: true, reason: begin.data?.reason ?? 'not_acquired', month: begin.data?.month, publicationId: begin.data?.publication_id });
  }
  const lease: string = begin.data.lease_token;
  const month: string = begin.data.month;
  const publicationId: string = begin.data.publication_id;
  const attemptId: string = begin.data.attempt_id;
  const leaseEpoch: number = begin.data.lease_epoch;
  const expectedUnits: string[] = begin.data.expected_units;
  const maxUnitBytes: number = begin.data.max_unit_bytes;
  deps.log(`run ${attemptId} epoch ${leaseEpoch}: staging ${expectedUnits.length} units for ${month}`);

  let leaseLost = false;
  let aborted = false;
  const deadlineAt = startedAt + opts.deadlineMs;
  const timeLeft = () => deadlineAt - deps.now();

  // 2. Heartbeat while the run is alive.
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  if (opts.heartbeatMs > 0) {
    heartbeatTimer = setInterval(async () => {
      if (leaseLost) return;
      try {
        const hb = await deps.rpc('snapshot_heartbeat', { p_lease_token: lease });
        if (isLeaseError(hb.error)) { leaseLost = true; aborted = true; }
      } catch { /* transient: the next beat or staged record renews the lease */ }
    }, opts.heartbeatMs);
  }
  const stopHeartbeat = () => { if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; } };

  async function reportFailure(error: string, details: Record<string, unknown>): Promise<RunResult> {
    stopHeartbeat();
    if (leaseLost) {
      deps.log(`run ${attemptId}: lease lost, leaving all records to the current owner`);
      return finish({ ok: false, leaseLost: true, month, publicationId, attemptId, leaseEpoch, error: `Lease lost: ${error}` });
    }
    const failed = await call('snapshot_fail_run', { p_lease_token: lease, p_error: error, p_details: details });
    if (isLeaseError(failed.error)) {
      return finish({ ok: false, leaseLost: true, month, publicationId, attemptId, leaseEpoch, error: `Lease lost: ${error}` });
    }
    if (failed.error) {
      // The failure could not be recorded; the recovery job closes the run once the lease expires.
      return finish({ ok: false, month, publicationId, attemptId, leaseEpoch, error: `${error} (failure not recorded: ${failed.error.message})` });
    }
    return finish({ ok: false, month, publicationId, attemptId, leaseEpoch, error, nextRetryAt: failed.data?.next_retry_at ?? null });
  }

  // Shared pause: when the source reports a rate limit, every fetch waits, so the
  // other workers do not keep the per-minute quota exhausted.
  let sourcePausedUntil = 0;
  const isRateLimit = (message: string) => /rate.?limit|RESOURCE_EXHAUSTED|\b429\b/i.test(message);

  /** Fetch with bounded retries: exponential backoff, longer shared waits for rate limits. */
  async function fetchWithRetry(label: string, fetcher: () => Promise<FetchedPayload>): Promise<FetchedPayload> {
    let lastError = 'unknown error';
    for (let attempt = 1; attempt <= opts.fetchAttempts; attempt++) {
      while (!aborted && deps.now() < sourcePausedUntil) {
        await deps.sleep(Math.min(250, Math.max(1, sourcePausedUntil - deps.now())));
      }
      if (aborted) throw new Error('run aborted');
      try {
        return await fetcher();
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
      if (attempt < opts.fetchAttempts) {
        const limited = isRateLimit(lastError);
        const wait = limited ? opts.rateLimitBackoffMs * attempt : opts.backoffBaseMs * 2 ** (attempt - 1);
        if (timeLeft() <= wait) break;
        stats.unitFetchRetries++;
        if (limited) {
          stats.rateLimitWaits++;
          sourcePausedUntil = Math.max(sourcePausedUntil, deps.now() + wait);
        } else {
          await deps.sleep(wait);
        }
      }
    }
    throw new Error(`${label}: ${lastError}`);
  }

  try {
    // 3. Budget first: it is small and required, so a missing budget fails the run before any unit is staged.
    let budgetBytes = 0;
    {
      const budget = await fetchWithRetry('budget', deps.fetchBudget);
      budgetBytes = budget.bytes;
      const staged = await call('snapshot_stage_budget', { p_lease_token: lease, p_payload: budget.payload });
      if (isLeaseError(staged.error)) { leaseLost = true; throw new LeaseLostError(staged.error!.message); }
      if (staged.error) throw new FatalStageError(`budget: ${staged.error.message}`);
    }

    // 4. Units: at most `fetchConcurrency` payloads held, at most `maxInflightBytes` being written.
    const queue = [...expectedUnits];
    const failures: Array<{ unitId: string; error: string }> = [];
    const stagedUnits: Array<{ unitId: string; bytes: number }> = [];
    let heldPayloads = 0;
    let inflightBytes = 0;
    const waiters: Array<() => void> = [];
    const acquireBytes = async (bytes: number) => {
      while (inflightBytes > 0 && inflightBytes + bytes > opts.maxInflightBytes) {
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
      inflightBytes += bytes;
      stats.peakInflightBytes = Math.max(stats.peakInflightBytes, inflightBytes);
    };
    const releaseBytes = (bytes: number) => {
      inflightBytes -= bytes;
      for (const w of waiters.splice(0)) w();
    };

    const worker = async () => {
      while (!aborted) {
        const unitId = queue.shift();
        if (unitId === undefined) return;
        if (timeLeft() <= 0) { aborted = true; failures.push({ unitId, error: 'run exceeded its time budget' }); return; }
        let fetched: FetchedPayload | null = null;
        try {
          fetched = await fetchWithRetry(unitId, () => deps.fetchUnit(unitId));
          heldPayloads++;
          stats.peakHeldPayloads = Math.max(stats.peakHeldPayloads, heldPayloads);
          if (fetched.bytes > maxUnitBytes) {
            throw new FatalStageError(`${unitId}: payload is ${fetched.bytes} bytes, above the ${maxUnitBytes}-byte per-unit limit`);
          }
          const bytes = fetched.bytes;
          await acquireBytes(bytes);
          let staged: RpcResult;
          try {
            staged = await call('snapshot_stage_unit', { p_lease_token: lease, p_unit_id: unitId, p_payload: fetched.payload });
          } finally {
            releaseBytes(bytes);
          }
          if (isLeaseError(staged.error)) { leaseLost = true; aborted = true; return; }
          if (staged.error) throw new FatalStageError(`${unitId}: ${staged.error.message}`);
          stagedUnits.push({ unitId, bytes });
        } catch (err) {
          if (!aborted || err instanceof FatalStageError) {
            failures.push({ unitId, error: err instanceof Error ? err.message : String(err) });
          }
          aborted = true; // one missing unit means nothing is published: stop fetching the rest
          return;
        } finally {
          if (fetched) { fetched = null; heldPayloads--; } // release the payload before taking the next unit
        }
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.fetchConcurrency, expectedUnits.length)) }, () => worker()));

    if (leaseLost) throw new LeaseLostError('lease lost during unit ingestion');
    if (failures.length > 0 || stagedUnits.length !== expectedUnits.length) {
      const summary = failures.map((f) => f.error).slice(0, 5).join(' | ') || 'not every unit was staged';
      return await reportFailure(
        `Validation failed: ${stagedUnits.length}/${expectedUnits.length} units staged. ${summary}`,
        { failedUnits: failures, stagedUnits: stagedUnits.length, budgetBytes },
      );
    }

    // 5. Validate and publish atomically.
    const promoted = await call('snapshot_promote', { p_lease_token: lease });
    if (isLeaseError(promoted.error)) { leaseLost = true; throw new LeaseLostError(promoted.error!.message); }
    if (promoted.error) return await reportFailure(`Promotion failed: ${promoted.error.message}`, { stage: 'promote' });
    if (!promoted.data?.ok) {
      return await reportFailure('Validation failed at promotion: the staged publication is not complete.', { problems: promoted.data?.problems ?? [] });
    }
    stopHeartbeat();
    deps.log(`run ${attemptId}: published ${month} (${promoted.data.units} units, ${promoted.data.unit_payload_bytes} bytes)`);
    return finish({
      ok: true, month, publicationId, attemptId, leaseEpoch,
      units: promoted.data.units ?? stagedUnits.length,
      unitPayloadBytes: promoted.data.unit_payload_bytes ?? stagedUnits.reduce((s, u) => s + u.bytes, 0),
      budget: true,
    });
  } catch (err) {
    if (err instanceof LeaseLostError) leaseLost = true;
    const message = err instanceof Error ? err.message : String(err);
    return await reportFailure(message, { stage: 'ingestion' });
  } finally {
    stopHeartbeat();
  }
}

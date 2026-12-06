/** Isolated machine receiver; no browser imports, session, clock override or role lookup. */
import { Webhook } from 'standardwebhooks';
import { isCanonicalJson } from '../../../src/lib/healthcare/contract/canonical';
import { validatePeriod } from '../../../src/lib/healthcare/contract/validate';
import type { PeriodEnvelope } from '../../../src/lib/healthcare/contract/types';
import { unauthorizedFields } from '../../../src/lib/healthcare/delivery/reader';
export interface ReceiverConfig { secret: string; environment: 'production' | 'test'; maxBytes?: number }
export interface ReceiverHeaders { [key: string]: string | undefined }
export interface ReceiverResult { http: number; body: Record<string, unknown> }
/** Atomic adapter: the only operation the receiver may request of storage. */
export interface PublicationStorage { accept(envelope: PeriodEnvelope, rawBody: string): Promise<Record<string, unknown>> }
export const refuse = (http: number, code: string, problems?: string[]): ReceiverResult => ({ http, body: { status: 'refused', code, ...(problems ? { problems } : {}) } });
export async function processPublicationRequest(rawBody: string, headers: ReceiverHeaders, config: ReceiverConfig, storage: PublicationStorage): Promise<ReceiverResult> {
  if (new TextEncoder().encode(rawBody).length > (config.maxBytes ?? 5 * 1024 * 1024)) return refuse(413, 'too_large');
  const normalized = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v ?? '']));
  if (!normalized['webhook-id'] || !normalized['webhook-timestamp'] || !normalized['webhook-signature']) return refuse(400, 'malformed');
  if (!/^\d+$/.test(normalized['webhook-timestamp'])) return refuse(401, 'invalid_signature');
  let parsed: unknown;
  try {
    // A raw binary string preserves UTF-8 bytes across Deno and the test runtime.
    parsed = new Webhook(Array.from(new TextEncoder().encode(config.secret), b => String.fromCharCode(b)).join(''), { format: 'raw' }).verify(rawBody, normalized);
  } catch (error) {
    // The mandated library parses only after successful signature verification.
    return error instanceof SyntaxError ? refuse(400, 'malformed') : refuse(401, 'invalid_signature');
  }
  const env = parsed as PeriodEnvelope | null;
  if (!env || normalized['webhook-id'] !== env.publication?.idempotencyKey || env.source !== 'reporting-studio' || env.dataClass !== 'official') return refuse(422, 'invalid_publication');
  if (env.environment !== config.environment) return refuse(422, config.environment === 'production' && env.environment === 'test' ? 'test_publication' : 'environment_mismatch');
  const problems = validatePeriod(env);
  if (!isCanonicalJson(rawBody)) problems.push('payload keys are not in canonical JSON order');
  if (problems.length) return refuse(422, 'invalid_publication', problems);
  if (unauthorizedFields(env).length) return refuse(422, 'withheld_field', ['withheld field carries a value']);
  try {
    const body = await storage.accept(env, rawBody);
    if (body.status === 'accepted' || body.status === 'replayed') return { http: 200, body };
    if (body.code === 'key_conflict' || body.code === 'superseded') return { http: 409, body };
    if (body.code === 'environment_mismatch' || body.code === 'invalid_publication') return { http: 422, body };
    return refuse(503, 'storage_unavailable');
  } catch { return refuse(503, 'storage_unavailable'); }
}
/** Limit raw bytes before decoding; no payload, credentials or DB errors are logged. */
export async function handlePublicationRequest(req: Request, config: ReceiverConfig, storage: PublicationStorage): Promise<Response> {
  const json = (r: ReceiverResult) => new Response(JSON.stringify(r.body), { status: r.http, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (req.method !== 'POST') return json(refuse(405, 'method_not_allowed'));
  if (req.headers.has('authorization')) return json(refuse(401, 'invalid_signature'));
  const max = config.maxBytes ?? 5 * 1024 * 1024;
  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > max) return json(refuse(413, 'too_large'));
  const reader = req.body?.getReader();
  if (!reader) return json(refuse(400, 'malformed'));
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      total += part.value.length;
      if (total > max) { await reader.cancel(); return json(refuse(413, 'too_large')); }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return json(await processPublicationRequest(raw, Object.fromEntries(req.headers), config, storage));
  } catch { return json(refuse(400, 'malformed')); }
}

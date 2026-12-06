/**
 * Healthcare Publication Receiver Logic (Contract V2, Schema 2.1.0).
 * Authoritative verification and processing order as defined in the technical handover.
 */
import { canonicalStringify, isCanonicalJson } from './canonical';
import { sha256Hex } from './sha256';
import type { PeriodEnvelope } from './types';
import { validatePeriod } from './validate';
import { unauthorizedFields } from '../delivery/reader';

export interface ReceiverHeaders {
  'content-type'?: string;
  'webhook-id'?: string;
  'webhook-timestamp'?: string;
  'webhook-signature'?: string;
  [key: string]: string | undefined;
}

export interface ReceiverConfig {
  secret: string;
  environment: 'production' | 'test';
  clock?: Date;
  maxBytes?: number;
  isActivated?: boolean;
}

export interface StorageRecord {
  idempotencyKey: string;
  periodKey: string;
  version: number;
  checksum: string;
  receivedAt: string;
  envelope: PeriodEnvelope;
}

export interface PublicationStorage {
  getByIdempotencyKey(key: string): Promise<StorageRecord | null> | StorageRecord | null;
  getMaxVersionForPeriod(periodKey: string): Promise<number> | number;
  savePublication(record: StorageRecord): Promise<void> | void;
}

export type ReceiverResult =
  | { http: 200; body: { status: 'accepted' | 'replayed'; idempotencyKey: string; checksum: string; version: number; activated: boolean; receivedAt: string } }
  | { http: 400; body: { status: 'refused'; code: 'malformed' } }
  | { http: 401; body: { status: 'refused'; code: 'invalid_signature' } }
  | { http: 409; body: { status: 'refused'; code: 'key_conflict' | 'superseded' } }
  | { http: 413; body: { status: 'refused'; code: 'too_large' } }
  | { http: 422; body: { status: 'refused'; code: 'invalid_publication' | 'withheld_field' | 'environment_mismatch' | 'test_publication'; problems?: string[] } };

export async function verifyWebhookSignature(
  secret: string,
  id: string,
  timestamp: string,
  rawBody: string,
  signatureHeader: string
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.startsWith('v1,')) return false;
  const providedSig = signatureHeader.slice(3).trim();
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signedData = encoder.encode(`${id}.${timestamp}.${rawBody}`);
  const sigBuffer = await crypto.subtle.sign('HMAC', key, signedData);
  const computedSig = btoa(String.fromCharCode(...new Uint8Array(sigBuffer)));
  return computedSig === providedSig;
}

export async function processPublicationRequest(
  rawBody: string,
  headers: ReceiverHeaders,
  config: ReceiverConfig,
  storage: PublicationStorage
): Promise<ReceiverResult> {
  const maxBytes = config.maxBytes ?? 5 * 1024 * 1024;
  const encoder = new TextEncoder();
  const bodyBytes = encoder.encode(rawBody).length;

  // 1. Body size limit
  if (bodyBytes > maxBytes) {
    return { http: 413, body: { status: 'refused', code: 'too_large' } };
  }

  // 2. Verify signature and timestamp
  const wid = headers['webhook-id'] || headers['Webhook-Id'];
  const wts = headers['webhook-timestamp'] || headers['Webhook-Timestamp'];
  const wsig = headers['webhook-signature'] || headers['Webhook-Signature'];

  if (!wid || !wts || !wsig) {
    return { http: 400, body: { status: 'refused', code: 'malformed' } };
  }

  const nowSec = Math.floor((config.clock ? config.clock.getTime() : Date.now()) / 1000);
  const ts = parseInt(wts, 10);
  if (Number.isNaN(ts) || Math.abs(nowSec - ts) > 300) {
    return { http: 401, body: { status: 'refused', code: 'invalid_signature' } };
  }

  const sigOk = await verifyWebhookSignature(config.secret, wid, wts, rawBody, wsig);
  if (!sigOk) {
    return { http: 401, body: { status: 'refused', code: 'invalid_signature' } };
  }

  // 3. Parse JSON
  let envelope: PeriodEnvelope;
  try {
    envelope = JSON.parse(rawBody);
  } catch {
    return { http: 400, body: { status: 'refused', code: 'malformed' } };
  }

  // 4. Header vs envelope matching & source/class check
  if (
    wid !== envelope.publication?.idempotencyKey ||
    envelope.source !== 'reporting-studio' ||
    envelope.dataClass !== 'official'
  ) {
    return { http: 422, body: { status: 'refused', code: 'invalid_publication' } };
  }

  // 5. Environment check
  if (envelope.environment !== config.environment) {
    if (config.environment === 'production' && envelope.environment === 'test') {
      return { http: 422, body: { status: 'refused', code: 'test_publication' } };
    }
    return { http: 422, body: { status: 'refused', code: 'environment_mismatch' } };
  }

  // 6. Contract V2 validation & canonical order check
  const problems = validatePeriod(envelope);
  if (!isCanonicalJson(rawBody)) {
    problems.push('payload keys are not in canonical JSON order');
  }
  if (problems.length > 0) {
    return { http: 422, body: { status: 'refused', code: 'invalid_publication', problems } };
  }

  // 7. Withheld fields check
  const withheld = unauthorizedFields(envelope);
  if (withheld.length > 0) {
    return {
      http: 422,
      body: {
        status: 'refused',
        code: 'withheld_field',
        problems: withheld.map((f) => `withheld field carries a value: ${f}`),
      },
    };
  }

  // 8. Database storage under transactional semantics
  const periodKey = envelope.period.key;
  const version = envelope.publication.version;
  const checksum = envelope.checksum.value;
  const activated = config.isActivated ?? false;
  const nowIso = config.clock ? config.clock.toISOString() : new Date().toISOString();

  const currentMax = await storage.getMaxVersionForPeriod(periodKey);
  if (currentMax > version) {
    return { http: 409, body: { status: 'refused', code: 'superseded' } };
  }

  const existing = await storage.getByIdempotencyKey(wid);
  if (existing) {
    if (existing.checksum === checksum) {
      return {
        http: 200,
        body: {
          status: 'replayed',
          idempotencyKey: wid,
          checksum,
          version: existing.version,
          activated,
          receivedAt: existing.receivedAt,
        },
      };
    } else {
      return { http: 409, body: { status: 'refused', code: 'key_conflict' } };
    }
  }

  await storage.savePublication({
    idempotencyKey: wid,
    periodKey,
    version,
    checksum,
    receivedAt: nowIso,
    envelope,
  });

  return {
    http: 200,
    body: {
      status: 'accepted',
      idempotencyKey: wid,
      checksum,
      version,
      activated,
      receivedAt: nowIso,
    },
  };
}
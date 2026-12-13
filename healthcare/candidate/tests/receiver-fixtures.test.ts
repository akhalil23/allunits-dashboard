import { describe, expect, it, beforeAll, afterAll, vi } from 'vitest';
import * as fs from 'fs';
import {
  processPublicationRequest,
  type PublicationStorage,
  type ReceiverConfig,
  
} from '../lib/receiver-logic';
import type { PeriodEnvelope } from '../../../src/lib/healthcare/contract/types';
import { resolve } from 'node:path';
import { Webhook } from 'standardwebhooks';

class MemoryPublicationStorage implements PublicationStorage {
  records = new Map<string, PeriodEnvelope>();
  async accept(env: PeriodEnvelope) {
    const max = Math.max(0, ...[...this.records.values()].filter(p => p.period.key === env.period.key).map(p => p.publication.version));
    if (max > env.publication.version) return { status: 'refused', code: 'superseded' };
    const old = this.records.get(env.publication.idempotencyKey);
    if (old && old.checksum.value !== env.checksum.value) return { status: 'refused', code: 'key_conflict' };
    this.records.set(env.publication.idempotencyKey, env);
    return { status: old ? 'replayed' : 'accepted', idempotencyKey: env.publication.idempotencyKey, checksum: env.checksum.value, version: env.publication.version, activated: false, receivedAt: new Date().toISOString() };
  }
}

describe('Healthcare Publication Receiver — 13 Authoritative Test Fixtures', () => {
  const fixturePath = resolve(__dirname, 'fixtures/receiver.json');
  const data = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

  const config: ReceiverConfig = {
    secret: data.signing.secret,
    environment: data.receiverUnderTest.environment,
  };

  beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(data.signing.clock)); });
  afterAll(() => vi.useRealTimers());
  const storage = new MemoryPublicationStorage();

  data.cases.forEach((c: any, index: number) => {
    it(`Case ${index + 1}: ${c.name}`, async () => {
      const rawBody = c.request.body;
      const headers = c.request.headers;
      const expected = c.expected;

      const res = await processPublicationRequest(rawBody, headers, config, storage);

      expect(res.http).toBe(expected.http);
      expect(res.body.status).toBe(expected.body.status);

      if (expected.body.code) {
        expect((res.body as any).code).toBe(expected.body.code);
      }
      if (expected.body.idempotencyKey) {
        expect((res.body as any).idempotencyKey).toBe(expected.body.idempotencyKey);
      }
      if (expected.body.checksum) {
        expect((res.body as any).checksum).toBe(expected.body.checksum);
      }
      if (expected.body.version !== undefined) {
        expect((res.body as any).version).toBe(expected.body.version);
      }
      if (expected.body.activated !== undefined) {
        expect((res.body as any).activated).toBe(expected.body.activated);
      }
    });
  });

  it('production receiver accepts production publication (Case 9 payload) and rejects test publication', async () => {
    const prodStorage = new MemoryPublicationStorage();
    const prodConfig: ReceiverConfig = {
      secret: data.signing.secret,
      environment: 'production',
      };

    // Case 9 is production payload
    const c9 = data.cases[8];
    const res9 = await processPublicationRequest(c9.request.body, c9.request.headers, prodConfig, prodStorage);
    expect(res9.http).toBe(200);
    expect(res9.body.status).toBe('accepted');
    expect((res9.body as any).activated).toBe(false);

    // Case 1 is test payload -> should be refused with 422 test_publication
    const c1 = data.cases[0];
    const res1 = await processPublicationRequest(c1.request.body, c1.request.headers, prodConfig, prodStorage);
    expect(res1.http).toBe(422);
    expect((res1.body as any).code).toBe('test_publication');
  });
  it('accepts a quarter still open for reporting and refuses one that has not opened (owner decision of 13 Dec 2026)', async () => {
    const send = async (state: string, n: number) => {
      const e = JSON.parse(data.cases[0].request.body); e.period.institutionalState = state;
      e.publication.version = n; e.publication.id = `studio:${e.period.key}:v${n}`; e.publication.idempotencyKey = `${e.period.key}#v${n}`;
      if (n > 1) e.publication.reissueReason = 'Progress update';
      const raw = JSON.stringify(e);
      const headers = { 'content-type': 'application/json', 'webhook-id': e.publication.idempotencyKey, 'webhook-timestamp': String(Math.floor(Date.now() / 1000)), 'webhook-signature': new Webhook(data.signing.secret, { format: 'raw' }).sign(e.publication.idempotencyKey, new Date(), raw) };
      return processPublicationRequest(raw, headers, config, new MemoryPublicationStorage());
    };
    const open = await send('open', 1);
    expect(open.http).toBe(200); expect(open.body.status).toBe('accepted');
    const closed = await send('closed', 2);
    expect(closed.http).toBe(200);
    const upcoming = await send('not_open', 1);
    expect(upcoming.http).toBe(422);
  });
});

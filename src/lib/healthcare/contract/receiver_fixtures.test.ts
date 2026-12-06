import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import {
  processPublicationRequest,
  type PublicationStorage,
  type ReceiverConfig,
  type StorageRecord,
} from './receiver-logic';

class MemoryPublicationStorage implements PublicationStorage {
  records = new Map<string, StorageRecord>();

  getByIdempotencyKey(key: string): StorageRecord | null {
    return this.records.get(key) ?? null;
  }

  getMaxVersionForPeriod(periodKey: string): number {
    let max = 0;
    for (const rec of this.records.values()) {
      if (rec.periodKey === periodKey && rec.version > max) {
        max = rec.version;
      }
    }
    return max;
  }

  savePublication(record: StorageRecord): void {
    this.records.set(record.idempotencyKey, record);
  }
}

describe('Healthcare Publication Receiver — 13 Authoritative Test Fixtures', () => {
  const fixturePath = '/mnt/user-uploads/projects/b75a8723-42b6-4a27-874d-3d30117dd677/Healthcare_Publication_Receiver_Fixtures_2026-12-06.json';
  const data = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

  const config: ReceiverConfig = {
    secret: data.signing.secret,
    environment: data.receiverUnderTest.environment,
    clock: new Date(data.signing.clock),
    isActivated: false,
  };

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
      clock: new Date(data.signing.clock),
      isActivated: true,
    };

    // Case 9 is production payload
    const c9 = data.cases[8];
    const res9 = await processPublicationRequest(c9.request.body, c9.request.headers, prodConfig, prodStorage);
    expect(res9.http).toBe(200);
    expect(res9.body.status).toBe('accepted');
    expect((res9.body as any).activated).toBe(true);

    // Case 1 is test payload -> should be refused with 422 test_publication
    const c1 = data.cases[0];
    const res1 = await processPublicationRequest(c1.request.body, c1.request.headers, prodConfig, prodStorage);
    expect(res1.http).toBe(422);
    expect((res1.body as any).code).toBe('test_publication');
  });
});
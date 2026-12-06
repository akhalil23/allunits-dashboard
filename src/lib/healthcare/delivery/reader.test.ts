import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../contract/sha256';
import { DATASET_TABLE, readDeliveredDataset, type DatasetClient } from './reader';

const file = (kind: string, data_class: string, body: unknown, over: Record<string, unknown> = {}) => {
  const content = JSON.stringify(body) + '\n';
  return { kind, data_class, release_label: 'r1', content, sha256: sha256Hex(content), ...over };
};
const S = file('institutional_structure', 'institutional', { goals: [1] });
const L = file('synthetic_scenario', 'synthetic', { scenario: 'x' });
const client = (data: unknown, error: { message: string } | null = null, seen: string[] = [], settingsData: unknown = [{ key: 'official_mode_active', value: 'false' }]): DatasetClient => ({
  from: (t) => ({
    select: (c) => ({
      eq: async (col, v) => {
        seen.push(`${t}|${c}|${col}=${v}`);
        if (t === 'hc_integration_settings') {
          return { data: settingsData, error: null };
        }
        return { data, error };
      },
    }),
  }),
});

describe('Healthcare V3 dataset delivery reader', () => {
  it('asks only for the active files of the delivery table', async () => {
    const seen: string[] = [];
    await readDeliveredDataset(client([S, L], null, seen));
    expect(seen).toEqual([
      `hc_integration_settings|key, value|key=official_mode_active`,
      `${DATASET_TABLE}|kind, data_class, release_label, content, sha256|is_active=true`,
    ]);
  });
  it('returns both files when the pair is complete and unaltered', async () => {
    const r = await readDeliveredDataset(client([L, S]));
    expect(r).toMatchObject({ state: 'ready', mode: 'demonstration', structure: { goals: [1] }, layer: { scenario: 'x' }, release: 'r1' });
  });
  it('shows nothing when no file is returned (not authorized or nothing published)', async () => {
    expect(await readDeliveredDataset(client([]))).toEqual({ state: 'unavailable' });
    expect(await readDeliveredDataset(client(null))).toEqual({ state: 'unavailable' });
  });
  it('reports a failed request without content', async () => {
    expect(await readDeliveredDataset(client(null, { message: 'permission denied' }))).toEqual({ state: 'error', message: 'permission denied' });
    const throwing = { from: () => { throw new Error('offline'); } } as unknown as DatasetClient;
    expect(await readDeliveredDataset(throwing)).toEqual({ state: 'error', message: 'offline' });
  });
  it('refuses a partial, altered, mislabelled or mixed delivery', async () => {
    const refused = async (rows: unknown[]) => (await readDeliveredDataset(client(rows))).state;
    expect(await refused([S])).toBe('refused');
    expect(await refused([S, L, L])).toBe('refused');
    expect(await refused([S, { ...L, content: L.content + ' ' }])).toBe('refused');
    expect(await refused([S, { ...L, data_class: 'institutional' }])).toBe('refused');
    expect(await refused([S, { ...L, release_label: 'r2' }])).toBe('refused');
    expect(await refused([S, L, file('other', 'synthetic', {})])).toBe('refused');
    const bad = '{not json'; expect(await refused([S, { ...L, content: bad, sha256: sha256Hex(bad) }])).toBe('refused');
  });
  it('refuses a delivery that still carries a withheld field, wherever it sits', async () => {
    for (const field of ['originalText', 'originalWording', 'origin']) {
      const dirty = file('institutional_structure', 'institutional', { data: { goals: [{ steps: [{ budget: [{ [field]: 'x' }] }] }] } });
      const r = await readDeliveredDataset(client([dirty, L]));
      expect(r.state).toBe('refused');
      expect(JSON.stringify(r)).toContain(field);
    }
    const clean = file('institutional_structure', 'institutional', { data: { goals: [{ budget: [{ originalText: null, origin: null }] }] } });
    expect((await readDeliveredDataset(client([clean, L]))).state).toBe('ready');
  });
});

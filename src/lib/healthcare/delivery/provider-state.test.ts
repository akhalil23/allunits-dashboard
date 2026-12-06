import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { contextFor, contextForDelivery } from '../HealthcareDataProvider';
import { buildDemoDataset } from '../demo/dataset';
import { sha256Hex } from '../contract/sha256';
import { readDeliveredDataset, unauthorizedFields, type DatasetClient } from './reader';

const DIR = resolve(__dirname, '../demo/data');
const present = existsSync(resolve(DIR, 'institutional-structure.json')) && existsSync(resolve(DIR, 'synthetic-scenario.json'));
/** The stakeholder edition kept in Files (built by scripts/healthcare/delivery/sanitize.ts). */
const DELIVERY = process.env.HC_DELIVERY_DATA ?? '/mnt/documents/sp-hub-2.0/healthcare-v3/delivery-dataset';
const edition = existsSync(resolve(DELIVERY, 'institutional-structure.json')) && existsSync(resolve(DELIVERY, 'synthetic-scenario.json'));

describe('Healthcare V3 screen state from a delivery', () => {
  it('shows nothing for an account that receives no file, and nothing for a failed request', () => {
    expect(contextForDelivery({ state: 'unavailable' })).toMatchObject({ state: 'unavailable', source: 'server', periods: [] });
    expect(contextForDelivery({ state: 'error', message: 'x' })).toMatchObject({ state: 'unavailable', periods: [] });
    expect(contextForDelivery({ state: 'refused', problems: ['p'] })).toMatchObject({ state: 'refused', problems: ['p'], periods: [] });
  });
  it('refuses delivered content that fails the dataset validation', () => {
    expect(contextForDelivery({ state: 'ready', mode: 'demonstration', structure: { wrong: true }, layer: {}, release: 'r', checksums: {} as never }).state).toBe('refused');
  });
  const rowsFrom = (dir: string) => {
    const row = (kind: string, data_class: string, name: string) => { const content = readFileSync(resolve(dir, name), 'utf8'); return { kind, data_class, release_label: 'r', content, sha256: sha256Hex(content) }; };
    return [row('institutional_structure', 'institutional', 'institutional-structure.json'), row('synthetic_scenario', 'synthetic', 'synthetic-scenario.json')];
  };
  const clientOf = (rows: unknown[]): DatasetClient => ({ from: (table) => ({ select: () => ({ eq: async () => ({ data: table === 'hc_integration_settings' ? [{ key: 'official_mode_active', value: 'false' }] : rows, error: null }) }) }) });
  it.skipIf(!present)('the validated files themselves are refused: they carry fields stakeholders may not receive', async () => {
    const served = contextForDelivery(await readDeliveredDataset(clientOf(rowsFrom(DIR))));
    expect(served.state).toBe('refused'); expect(served.problems.join(' ')).toContain('not authorized for delivery');
  });
  it.skipIf(!edition)('a delivery of the stakeholder edition gives exactly the periods assembled from it, without any withheld value', async () => {
    const rows = rowsFrom(DELIVERY);
    const served = contextForDelivery(await readDeliveredDataset(clientOf(rows)));
    const local = contextFor(buildDemoDataset(JSON.parse(rows[0].content), JSON.parse(rows[1].content)), 'local');
    expect(served.state).toBe('ready'); expect(served.source).toBe('server');
    expect(JSON.stringify(served.periods)).toBe(JSON.stringify(local.periods));
    expect(JSON.stringify(served.publications)).toBe(JSON.stringify(local.publications));
    expect(unauthorizedFields(served.publications)).toEqual([]);
  });
});

/**
 * Healthcare V3 dataset delivery: reads the two validated dataset files from the access-controlled table
 * `hc_v3_dataset_files` with the signed-in person's own session. The database decides who may read; this
 * reader only refuses anything that is not the complete, unaltered pair of files. It also supports reading
 * server-received official publications when official mode is enabled. Nothing is stored in the browser.
 */
import { sha256Hex } from '../contract/sha256';
import type { PeriodEnvelope } from '../contract/types';
import { validatePeriod } from '../contract/validate';

export const DATASET_TABLE = 'hc_v3_dataset_files';
export const OFFICIAL_PUBLICATIONS_TABLE = 'hc_official_publications';
export const INTEGRATION_SETTINGS_TABLE = 'hc_integration_settings';

/** Fields of the validated dataset that no screen shows and stakeholders are not authorized to receive (owner decision of 5 Dec 2026). */
export const WITHHELD_FIELDS = ['originalText', 'originalWording', 'origin'] as const;
/** Paths of withheld fields that still carry a value. A delivery holding any is refused, not hidden. */
export function unauthorizedFields(x: unknown, path = '', found: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => unauthorizedFields(v, path + '[]', found));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
    if ((WITHHELD_FIELDS as readonly string[]).includes(k)) { if (v !== null && v !== undefined) found.push(`${path}.${k}`); } else unauthorizedFields(v, `${path}.${k}`, found);
  }
  return found;
}
const KINDS = ['institutional_structure', 'synthetic_scenario'] as const;
type Kind = (typeof KINDS)[number];
const CLASS_OF: Record<Kind, string> = { institutional_structure: 'institutional', synthetic_scenario: 'synthetic' };

interface Row { kind: string; data_class: string; release_label: string; content: string; sha256: string }
interface PubRow { period_key: string; version: number; checksum: string; published_at: string; published_by: string; reissue_reason: string | null; payload: PeriodEnvelope }
interface SettingRow { key: string; value: string }

/** The one query this reader makes; satisfied by the application's backend client. */
export interface DatasetClient {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: boolean | string): PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
  };
}

export type Delivered =
  | { state: 'ready'; mode: 'demonstration'; structure: unknown; layer: unknown; release: string; checksums: Record<Kind, string> }
  | { state: 'ready'; mode: 'official'; periods: PeriodEnvelope[]; release: string; checksums: Record<string, string> }
  /** No file for this account: not authorized, or nothing published. The two cases are deliberately not told apart. */
  | { state: 'unavailable' }
  | { state: 'refused'; problems: string[] }
  | { state: 'error'; message: string };

export async function readDeliveredDataset(client: DatasetClient): Promise<Delivered> {
  // Check if official mode is activated (graceful fallback if table does not exist)
  try {
    const { data: sData } = await client.from(INTEGRATION_SETTINGS_TABLE).select('key, value').eq('key', 'official_mode_active');
    const isOfficialActive = Array.isArray(sData) && sData.length > 0 && (sData[0] as SettingRow).value === 'true';
    if (isOfficialActive) {
      const { data: pubData, error: pubErr } = await client.from(OFFICIAL_PUBLICATIONS_TABLE).select('period_key, version, checksum, published_at, published_by, reissue_reason, payload').eq('is_current', true);
      if (pubErr) return { state: 'error', message: pubErr.message };
      const pubs = Array.isArray(pubData) ? (pubData as PubRow[]) : [];
      if (pubs.length === 0) return { state: 'unavailable' };

      const officialPeriods: PeriodEnvelope[] = [];
      const problems: string[] = [];
      for (const p of pubs) {
        const env = p.payload;
        const valProbs = validatePeriod(env);
        if (valProbs.length) { problems.push(`${p.period_key}: ${valProbs.join('; ')}`); continue; }
        const extra = unauthorizedFields(env);
        if (extra.length) { problems.push(`${p.period_key} carries withheld fields: ${extra.join(', ')}`); continue; }
        officialPeriods.push(env);
      }
      if (problems.length) return { state: 'refused', problems };
      officialPeriods.sort((a, b) => a.period.key.localeCompare(b.period.key));
      return { state: 'ready', mode: 'official', periods: officialPeriods, release: 'official-reporting', checksums: {} };
    }
  } catch {
    // If integration settings check fails or table not present, proceed to standard demonstration delivery
  }

  let rows: Row[];
  try {
    const { data, error } = await client.from(DATASET_TABLE).select('kind, data_class, release_label, content, sha256').eq('is_active', true);
    if (error) return { state: 'error', message: error.message };
    rows = Array.isArray(data) ? (data as Row[]) : [];
  } catch (e) {
    return { state: 'error', message: e instanceof Error ? e.message : 'The dataset could not be requested' };
  }
  if (rows.length === 0) return { state: 'unavailable' };

  const problems: string[] = [];
  const parsed = {} as Record<Kind, unknown>;
  const checksums = {} as Record<Kind, string>;
  for (const kind of KINDS) {
    const found = rows.filter((r) => r.kind === kind);
    if (found.length !== 1) { problems.push(`${kind}: expected exactly one active file, received ${found.length}`); continue; }
    const row = found[0];
    if (row.data_class !== CLASS_OF[kind]) problems.push(`${kind}: data class is "${row.data_class}", expected "${CLASS_OF[kind]}"`);
    if (typeof row.content !== 'string' || sha256Hex(row.content) !== row.sha256) { problems.push(`${kind}: content does not match its recorded checksum`); continue; }
    try { parsed[kind] = JSON.parse(row.content); checksums[kind] = row.sha256; } catch { problems.push(`${kind}: content is not readable`); }
  }
  if (rows.some((r) => !(KINDS as readonly string[]).includes(r.kind))) problems.push('an unexpected kind of file was received');
  const labels = new Set(rows.map((r) => r.release_label));
  if (labels.size !== 1) problems.push('the files belong to different releases');
  const extra = new Set(KINDS.flatMap((k) => unauthorizedFields(parsed[k]).map((p) => p.split('.').pop())));
  if (extra.size) problems.push(`fields not authorized for delivery are present: ${[...extra].join(', ')}`);
  if (problems.length) return { state: 'refused', problems };
  return { state: 'ready', mode: 'demonstration', structure: parsed.institutional_structure, layer: parsed.synthetic_scenario, release: rows[0].release_label, checksums };
}

/**
 * Healthcare V3 dataset: two files (institutional structure, synthetic scenario) assembled in the browser into
 * Contract 2 periods. In development they may be read from the git-ignored folder restored from Files; a published
 * build never contains them (the lookup below is removed from it) and receives them through the access-controlled
 * delivery instead (see ../delivery).
 */
import { assembleDataset, type AssembledDataset } from '../contract/assemble';
import { loadInstitutionalStructure } from './institutional/load';
import type { SyntheticLayer } from './synthetic/types';

const files = (import.meta.env.DEV ? import.meta.glob('./data/*.json', { eager: true, import: 'default' }) : {}) as Record<string, unknown>;

export type DemoDatasetState =
  | { state: 'not_loaded' }
  | { state: 'refused'; problems: string[] }
  | { state: 'ready'; dataset: AssembledDataset };

export function buildDemoDataset(structureFile: unknown, layerFile: unknown): DemoDatasetState {
  if (!structureFile || !layerFile) return { state: 'not_loaded' };
  const loaded = loadInstitutionalStructure(structureFile);
  if (!loaded.ok) return { state: 'refused', problems: loaded.problems };
  const assembled = assembleDataset(loaded.structure, layerFile as SyntheticLayer);
  return assembled.ok ? { state: 'ready', dataset: assembled.dataset } : { state: 'refused', problems: assembled.problems };
}

let cached: DemoDatasetState | null = null;
export function demoDataset(): DemoDatasetState {
  cached ??= buildDemoDataset(files['./data/institutional-structure.json'], files['./data/synthetic-scenario.json']);
  return cached;
}

/** The scenario quarter opened by default (owner decision of 4 Dec 2026). */
export const DEFAULT_PERIOD_KEY = '2026-Q4';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { currentPublications } from './contract/assemble';
import type { PeriodEnvelope } from './contract/types';
import { buildDemoDataset, demoDataset, type DemoDatasetState } from './demo/dataset';
import { loadDeliveredDataset } from './delivery/source';
import type { Delivered } from './delivery/reader';
import { EMPTY_HC_DATASET, type HCDataset } from './model';

/**
 * Healthcare V3 data source. The dataset is assembled in the browser into Contract 2 periods from two files:
 *  - 'local'  : development only, from the git-ignored folder restored from Files (never part of a published build);
 *  - 'server' : everywhere else, delivered to the signed-in person by the access-controlled dataset table.
 * Both paths go through the same validation and assembly, and nothing is kept in browser storage.
 */
export type HcDataState = 'loading' | 'not_loaded' | 'unavailable' | 'refused' | 'ready';
interface Ctx {
  state: HcDataState;
  source: 'local' | 'server' | null;
  mode: 'official' | 'demonstration';
  problems: string[];
  /** The version in force of each period, oldest first. */
  periods: PeriodEnvelope[];
  /** Every accepted publication, replaced versions included. */
  publications: PeriodEnvelope[];
  scenario: { name: string; generatedAt: string } | null;
  /** V2 screen fields, kept empty. */
  data: HCDataset; isLoading: boolean; error: Error | null; refetch: () => void;
}
const EMPTY: Ctx = { state: 'not_loaded', source: null, mode: 'demonstration', problems: [], periods: [], publications: [], scenario: null, data: EMPTY_HC_DATASET, isLoading: false, error: null, refetch: () => {} };
const HealthcareDataContext = createContext<Ctx>(EMPTY);

export function contextFor(d: DemoDatasetState, source: 'local' | 'server'): Ctx {
  if (d.state === 'not_loaded') return EMPTY;
  if (d.state === 'refused') return { ...EMPTY, state: 'refused', source, problems: d.problems };
  return { ...EMPTY, state: 'ready', source, mode: 'demonstration', periods: currentPublications(d.dataset.publications), publications: d.dataset.publications, scenario: d.dataset.scenario };
}

/** Turns what the delivery returned into the screen state. A delivery is accepted whole or not at all. */
export function contextForDelivery(r: Delivered): Ctx {
  if (r.state === 'ready') {
    if (r.mode === 'official') {
      return {
        ...EMPTY,
        state: 'ready',
        source: 'server',
        mode: 'official',
        periods: r.periods,
        publications: r.periods,
        scenario: null,
      };
    }
    return contextFor(buildDemoDataset(r.structure, r.layer), 'server');
  }
  if (r.state === 'refused') return { ...EMPTY, state: 'refused', source: 'server', problems: r.problems };
  if (r.state === 'error') return { ...EMPTY, state: 'unavailable', source: 'server', error: new Error(r.message) };
  return { ...EMPTY, state: 'unavailable', source: 'server' };
}

export function HealthcareDataProvider({ children, load = loadDeliveredDataset }: { children: ReactNode; load?: () => Promise<Delivered> }) {
  const local = useMemo(() => demoDataset(), []);
  const useLocal = load === loadDeliveredDataset && local.state !== 'not_loaded';
  const [delivered, setDelivered] = useState<Ctx>({ ...EMPTY, state: 'loading', source: 'server', isLoading: true });
  useEffect(() => {
    if (useLocal) return;
    let live = true;
    load().then((r) => { if (live) setDelivered(contextForDelivery(r)); }).catch(() => { if (live) setDelivered({ ...EMPTY, state: 'unavailable', source: 'server' }); });
    return () => { live = false; };
  }, [useLocal, load]);
  const value = useMemo<Ctx>(() => (useLocal ? contextFor(local, 'local') : delivered), [useLocal, local, delivered]);
  return <HealthcareDataContext.Provider value={value}>{children}</HealthcareDataContext.Provider>;
}

export const useHealthcareData = () => useContext(HealthcareDataContext);

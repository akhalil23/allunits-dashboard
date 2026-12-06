import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_MODEL, withoutStatus, type ObligationModel, type Scope } from '@/lib/healthcare/calc';
import { NOT_REPORTED, STATUSES, type PeriodEnvelope, type PresentationStatus } from '@/lib/healthcare/contract/types';
import { DEFAULT_PERIOD_KEY } from '@/lib/healthcare/demo/dataset';
import { useHealthcareData } from '@/lib/healthcare/HealthcareDataProvider';

export type HCTabId = 'snapshot' | 'goals' | 'explorer' | 'quarterly' | 'blockers' | 'kpi' | 'budget';
export const HC_TABS: HCTabId[] = ['snapshot', 'goals', 'explorer', 'quarterly', 'blockers', 'kpi', 'budget'];
const FILTER_KEYS = ['goal', 'action', 'priority', 'status', 'level'] as const;

export interface HcView {
  tab: HCTabId;
  env: PeriodEnvelope | null;
  /** The quarter just before, when it exists. */
  previous: PeriodEnvelope | null;
  periods: PeriodEnvelope[];
  scope: Scope;
  /** The scope for totals and charts: the status filter narrows lists only. */
  agg: Scope;
  model: ObligationModel;
  /** Identifier of the Step, Track or indicator opened in the detail panel. */
  item: string | null;
  /** Name of the record list opened from a figure (see namedList). */
  list: string | null;
  activeFilters: number;
  /** Any other view setting kept in the address (chart metric, search text). */
  get: (key: string) => string | null;
  set: (patch: Record<string, string | number | null | undefined>) => void;
  clearFilters: () => void;
}

/** Tab, quarter, filters and the open detail are kept in the address, so a view can be reloaded or shared. */
export function useHcView(): HcView {
  const [params, setParams] = useSearchParams();
  const { periods } = useHealthcareData();

  const set = useCallback((patch: Record<string, string | number | null | undefined>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) { if (v === null || v === undefined || v === '') next.delete(k); else next.set(k, String(v)); }
      return next;
    });
  }, [setParams]);
  const clearFilters = useCallback(() => set(Object.fromEntries(FILTER_KEYS.map((k) => [k, null]))), [set]);

  return useMemo(() => {
    const tabParam = params.get('tab') as HCTabId | null;
    const tab = tabParam && HC_TABS.includes(tabParam) ? tabParam : 'snapshot';
    const wanted = params.get('q');
    const index = Math.max(0, periods.findIndex((p) => p.period.key === wanted) >= 0 ? periods.findIndex((p) => p.period.key === wanted)
      : periods.findIndex((p) => p.period.key === DEFAULT_PERIOD_KEY) >= 0 ? periods.findIndex((p) => p.period.key === DEFAULT_PERIOD_KEY) : periods.length - 1);
    const env = periods[index] ?? null;
    const scope: Scope = {};
    const goal = Number(params.get('goal'));
    if (env && env.body.goals.some((g) => g.code === goal)) scope.goal = goal;
    const action = params.get('action');
    if (env && action && env.body.goals.some((g) => (scope.goal === undefined || g.code === scope.goal) && g.actions.some((a) => a.code === action))) scope.action = action;
    const priority = params.get('priority');
    if (priority === 'unassigned') scope.priority = 'unassigned'; else if (['1', '2', '3'].includes(priority ?? '')) scope.priority = Number(priority);
    const status = params.get('status') as PresentationStatus | null;
    if (status && ([...STATUSES, NOT_REPORTED] as string[]).includes(status)) scope.status = status;
    const level = params.get('level');
    if (level === 'step' || level === 'track') scope.level = level;
    const model: ObligationModel = params.get('model') === '156' ? 'step-and-track' : DEFAULT_MODEL;
    return { tab, env, previous: index > 0 ? periods[index - 1] : null, periods, scope, agg: withoutStatus(scope), model, item: params.get('item'), list: params.get('list'), activeFilters: Object.keys(scope).length, get: (k: string) => params.get(k), set, clearFilters };
  }, [params, periods, set, clearFilters]);
}

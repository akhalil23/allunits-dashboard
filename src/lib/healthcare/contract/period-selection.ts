import type { PeriodEnvelope } from './types';
/** Explicit quarters never carry forward. Demonstration default is retained only in demonstration mode. */
export function selectPeriod(periods: PeriodEnvelope[], wanted: string | null, official: boolean, demonstrationDefault: string): { env: PeriodEnvelope | null; previous: PeriodEnvelope | null } {
  const defaultKey = official ? periods.at(-1)?.period.key : demonstrationDefault;
  const index = wanted ? periods.findIndex(p => p.period.key === wanted) : periods.findIndex(p => p.period.key === defaultKey);
  const env = periods[index] ?? (wanted ? null : periods.at(-1) ?? null);
  if (!env) return { env: null, previous: null };
  const previous = periods[index - 1];
  const ordinal = (p: PeriodEnvelope) => p.period.year * 4 + p.period.quarter;
  return { env, previous: previous && ordinal(env) - ordinal(previous) === 1 ? previous : null };
}

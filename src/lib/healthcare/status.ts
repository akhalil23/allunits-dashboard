/** One colour and one wording per status on every tab. Deferred is neutral; Not Reported is a presentation state. */
import { NOT_REPORTED, type PresentationStatus } from './contract/types';

export const STATUS_COLOR: Record<PresentationStatus, string> = {
  Completed: '#16A34A', 'On Track': '#14B8A6', 'In Progress': '#3B82F6', 'At Risk': '#F59E0B', Blocked: '#EF4444',
  Deferred: '#94A3B8', 'Not Started': '#8B5CF6', [NOT_REPORTED]: '#64748B',
};
export const STATUS_NOTE: Record<PresentationStatus, string> = {
  Completed: 'Finished; progress is 100.', 'On Track': 'Under way and healthy, as judged by the reporter.', 'In Progress': 'Under way; the reporter states a progress value.',
  'At Risk': 'A reported judgement of concern; not a computed signal.', Blocked: 'Stopped by a recorded blocker.', Deferred: 'Paused by decision; not a failure.',
  'Not Started': 'Reported as not begun; a valid update.', [NOT_REPORTED]: 'No submitted update this quarter. Not a status.',
};
/** Hatched fill used wherever "Not Reported" is drawn, so it is never read as a reported value. */
export const NOT_REPORTED_FILL = 'repeating-linear-gradient(135deg, rgba(148,163,184,0.75) 0 3px, rgba(148,163,184,0.16) 3px 7px)';

export const NOT_REPORTED_TEXT = 'Not reported';
export const fmtPct = (v: number | null | undefined, digits = 0): string => (v === null || v === undefined ? NOT_REPORTED_TEXT : `${v.toFixed(digits)}%`);
export const fmtRatio = (n: number, total: number): string => `${n} of ${total}`;
export function fmtUSD(v: number | null | undefined, compact = true): string {
  if (v === null || v === undefined) return 'Not recorded';
  if (!compact || Math.abs(v) < 10_000) return `$${v.toLocaleString('en-US')}`;
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(v / 1000).toLocaleString('en-US')}K`;
}
export const priorityLabel = (p: number | null): string => (p === null ? 'Unassigned' : `P${p}`);

/** One colour per budget classification and per indicator result state, on every tab. Hatched = nothing recorded. */
export const BUDGET_CLASS_COLOR = {
  fixed_positive: '#10B981', genuine_zero: '#06B6D4', estimated_range: '#A78BFA', tbd: '#F97316', missing_line: '#64748B', no_budget_required: '#94A3B8',
} as const;
/** Attainment against a synthetic illustrative target (never an institutional judgement). */
export const ATTAINMENT_COLOR = { met: '#10B981', partial: '#F59E0B', not_met: '#EF4444' } as const;
export const KPI_STATE_COLOR = { measured: '#10B981', not_measured: '#F97316', not_applicable: '#94A3B8', no_result: '#64748B' } as const;
export const ACCENT = '#10B981';
export const fmtDelta = (v: number | null, unit = ' pts'): string => (v === null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(0)}${unit}`);
export const quarterShort = (key: string): string => { const [y, q] = key.split('-Q'); return `Q${q} ${y}`; };

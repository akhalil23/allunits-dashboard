/**
 * Healthcare V3 calculation module — pure, one place for every derived figure.
 * All methods are provisional until approved (owner decision of 4 Dec 2026) and are described in the Guide.
 * Disabled and absent here on purpose: expected progress, On/Below Target, weighted completion, composite risk,
 * timeliness, carry-forward. No University calculation is imported.
 */
import {
  NOT_REPORTED, STATUSES,
  type Action, type BlockerCategory, type BudgetLine, type DataClass, type Goal, type Indicator, type ItemUpdate,
  type PeriodEnvelope, type PresentationStatus, type Status, type Step, type Track,
} from '../contract/types';

export type ObligationModel = 'leaf' | 'step-and-track';
export const DEFAULT_MODEL: ObligationModel = 'leaf';

export interface Scope {
  goal?: number; action?: string; priority?: number | 'unassigned';
  status?: PresentationStatus; level?: 'step' | 'track';
}

/** What a derived figure is built from; shown beside it on screen. */
export interface Basis { dataClass: Extract<DataClass, 'derived'>; from: Exclude<DataClass, 'derived'>[]; method: string; provisional: boolean }
const basis = (method: string, from: Basis['from'], provisional = true): Basis => ({ dataClass: 'derived', from, method, provisional });
/** A measured value that has not met its illustrative target is "partially met" from this share of the way to it. */
export const PARTIAL_SHARE = 0.8;
export const PARTIAL_SHARE_LABEL = `${Math.round(PARTIAL_SHARE * 100)}%`;
export const BASIS = {
  submission: basis('Obligations with a submitted structured update ÷ obligations', ['institutional', 'synthetic']),
  assignment: basis('Obligations with a named Reporter ÷ obligations; unknown kept apart', ['institutional']),
  spoc: basis('Actions with a submitted Action update ÷ Actions', ['institutional', 'synthetic']),
  distribution: basis('Count of obligations by reported status; no update = Not Reported', ['institutional', 'synthetic']),
  progress: basis('Mean of reported Step values; every eligible Step counts once', ['institutional', 'synthetic']),
  signals: basis('Four separate counts; never added together', ['institutional', 'synthetic']),
  budgetPlan: basis('Sum of recorded fixed lines; each line counted once', ['institutional'], false),
  budgetExecution: basis('Ratios on lines holding both values only', ['institutional', 'synthetic']),
  kpi: basis('Count of indicators by result state', ['institutional', 'synthetic']),
  achievement: basis(`Measured value against an illustrative target: met, partially met (at least ${PARTIAL_SHARE_LABEL} of the way to it) or not met`, ['synthetic']),
} as const;

// ── Flattening ───────────────────────────────────────────────────────────────────
export interface Item {
  kind: 'step' | 'track'; id: string; code: string; title: string;
  goalCode: number; actionCode: string; actionId: string; stepId: string; stepCode: string;
  priority: number | null; hasTracks: boolean;
  obligation: Step['obligation']; assignment: Step['assignment']; historicalNarrative: boolean;
  update: ItemUpdate | null; status: PresentationStatus;
  ref: Step | Track;
}
export const presentationStatus = (u: ItemUpdate | null): PresentationStatus => (u ? u.status : NOT_REPORTED);

export function goalsIn(env: PeriodEnvelope, scope: Scope = {}): Goal[] { return env.body.goals.filter((g) => scope.goal === undefined || g.code === scope.goal); }
export function actionsIn(env: PeriodEnvelope, scope: Scope = {}): { goal: Goal; action: Action }[] {
  return goalsIn(env, scope).flatMap((goal) => goal.actions.filter((a) => scope.action === undefined || a.code === scope.action).map((action) => ({ goal, action })));
}
const priorityOk = (p: number | null, scope: Scope) => scope.priority === undefined || (scope.priority === 'unassigned' ? p === null : p === scope.priority);
/** Steps in the structural scope (Goal, Action, priority). Status and level filters narrow item lists only. */
export function stepsIn(env: PeriodEnvelope, scope: Scope = {}): { goal: Goal; action: Action; step: Step }[] {
  return actionsIn(env, scope).flatMap(({ goal, action }) => action.steps.filter((s) => priorityOk(s.priority, scope)).map((step) => ({ goal, action, step })));
}
export function allItems(env: PeriodEnvelope): Item[] {
  const out: Item[] = [];
  for (const goal of env.body.goals) for (const action of goal.actions) for (const step of action.steps) {
    const shared = { goalCode: goal.code, actionCode: action.code, actionId: action.id, stepId: step.id, stepCode: step.code };
    out.push({ kind: 'step', id: step.id, code: step.code, title: step.title, ...shared, priority: step.priority, hasTracks: step.tracks.length > 0, obligation: step.obligation, assignment: step.assignment, historicalNarrative: step.historicalNarrative, update: step.update, status: presentationStatus(step.update), ref: step });
    for (const t of step.tracks) out.push({ kind: 'track', id: t.id, code: t.code, title: t.title, ...shared, priority: t.priority, hasTracks: false, obligation: t.obligation, assignment: t.assignment, historicalNarrative: t.historicalNarrative, update: t.update, status: presentationStatus(t.update), ref: t });
  }
  return out;
}
export const isObligation = (i: Item, model: ObligationModel) => (model === 'leaf' ? i.obligation.leafModel : i.obligation.stepAndTrackModel);
export function inScope(i: Item, scope: Scope): boolean {
  return (scope.goal === undefined || i.goalCode === scope.goal) && (scope.action === undefined || i.actionCode === scope.action)
    && priorityOk(i.priority, scope) && (scope.status === undefined || i.status === scope.status) && (scope.level === undefined || i.kind === scope.level);
}
/** Obligations of the chosen model inside the scope. */
export function obligations(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): Item[] {
  return allItems(env).filter((i) => isObligation(i, model) && inScope(i, scope));
}

// ── Coverage: four independent measures, never a funnel ───────────────────────────
export interface Ratio { n: number; total: number }
export const pctOf = (r: Ratio): number | null => (r.total > 0 ? (r.n / r.total) * 100 : null);
export interface Coverage {
  model: ObligationModel;
  submission: Ratio;
  /** Updates submitted by parent Steps (Steps with Tracks); shown beside the leaf figure, never inside it. */
  parentSteps: Ratio;
  assignment: { yes: number; no: number; unknown: number; total: number };
  backup: { yes: number; no: number; unknown: number; total: number };
  spoc: Ratio;
  /** Migrated narrative records: availability only; never a submitted report. */
  narrativeItems: number;
  structuredReporting: boolean;
}
export function coverage(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): Coverage {
  const obs = obligations(env, scope, model);
  const flag = (pick: (i: Item) => boolean | null) => ({ yes: obs.filter((i) => pick(i) === true).length, no: obs.filter((i) => pick(i) === false).length, unknown: obs.filter((i) => pick(i) === null).length, total: obs.length });
  const parents = allItems(env).filter((i) => i.kind === 'step' && i.hasTracks && inScope(i, { ...scope, status: undefined, level: undefined }));
  const acts = actionsIn(env, scope);
  return {
    model,
    submission: { n: obs.filter((i) => i.update !== null).length, total: obs.length },
    parentSteps: { n: parents.filter((i) => i.update !== null).length, total: parents.length },
    assignment: flag((i) => i.assignment.primary), backup: flag((i) => i.assignment.backup),
    spoc: { n: acts.filter((a) => a.action.update !== null).length, total: acts.length },
    narrativeItems: allItems(env).filter((i) => i.historicalNarrative && inScope(i, { ...scope, status: undefined })).length,
    structuredReporting: env.period.reportingMode !== 'narrative-only',
  };
}

export type Distribution = Record<PresentationStatus, number> & { total: number };
export const STATUS_ORDER: PresentationStatus[] = ['Completed', 'On Track', 'In Progress', 'At Risk', 'Blocked', 'Deferred', 'Not Started', NOT_REPORTED];
export function statusDistribution(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): Distribution {
  const d = Object.fromEntries([...STATUSES, NOT_REPORTED].map((s) => [s, 0])) as Distribution; d.total = 0;
  for (const i of obligations(env, scope, model)) { d[i.status]++; d.total++; }
  return d;
}

// ── Progress ─────────────────────────────────────────────────────────────────────
export interface TrackDerived { mean: number | null; n: number; m: number; min: number | null; max: number | null }
export interface StepProgress {
  source: 'direct' | 'derived';
  /** The Step's value under its configured source; null = Not Reported (nothing is substituted). */
  value: number | null;
  /** Mean of reporting Tracks: the Step's value when the source is derived, a separate measure when direct. */
  trackDerived: TrackDerived | null;
}
/** Mean of the Tracks reporting a value, "n of m", and the range the full mean could take if silent Tracks reported 0–100. */
export function trackDerived(step: Step): TrackDerived | null {
  const m = step.tracks.length; if (!m) return null;
  const vals = step.tracks.map((t) => t.update?.progressPct).filter((v): v is number => typeof v === 'number');
  const n = vals.length; const sum = vals.reduce((a, b) => a + b, 0);
  return { mean: n ? sum / n : null, n, m, min: n ? sum / m : null, max: n ? (sum + (m - n) * 100) / m : null };
}
export function stepProgress(step: Step): StepProgress {
  const td = trackDerived(step);
  if (step.progressSource === 'derived') return { source: 'derived', value: td?.mean ?? null, trackDerived: td };
  return { source: 'direct', value: step.update?.progressPct ?? null, trackDerived: td };
}
export interface Rollup { mean: number | null; counted: number; total: number }
/** Step-balanced: the mean over eligible Steps directly. Never a mean of Action or Goal means. */
export function rollup(steps: Step[]): Rollup {
  const vals = steps.map((s) => stepProgress(s).value).filter((v): v is number => v !== null);
  return { mean: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, counted: vals.length, total: steps.length };
}
export const progressIn = (env: PeriodEnvelope, scope: Scope = {}): Rollup => rollup(stepsIn(env, scope).map((x) => x.step));

// ── Signals: four separate counts ────────────────────────────────────────────────
const PERIOD_INDEX = (k: string) => { const [y, q] = k.split('-Q').map(Number); return y * 4 + q; };
export const blockerDurationKnown = (env: PeriodEnvelope) => env.dataClass !== 'official';
export const quartersStanding = (raisedIn: string, now: string) => PERIOD_INDEX(now) - PERIOD_INDEX(raisedIn) + 1;
export interface Attention { item: Item; reasons: string[] }
export interface Signals { reportedAtRisk: number; blockedStatus: number; blockerFlags: number; attention: Attention[] }
/** `previous` is the period just before, when it carries structured or illustrative reporting. */
export function signals(env: PeriodEnvelope, previous: PeriodEnvelope | null, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): Signals {
  const obs = obligations(env, scope, model);
  const before = previous && previous.period.reportingMode !== 'narrative-only' ? new Map(allItems(previous).map((i) => [i.id, i])) : null;
  const worse = (s: PresentationStatus) => s === 'At Risk' || s === 'Blocked';
  const attention: Attention[] = [];
  for (const i of obs) {
    const reasons: string[] = []; const p = before?.get(i.id);
    if (blockerDurationKnown(env) && i.update?.blocker && quartersStanding(i.update.blocker.raisedInPeriod, env.period.key) >= 2) reasons.push(`Blocker standing ${quartersStanding(i.update.blocker.raisedInPeriod, env.period.key)} quarters`);
    if (p && !i.update && !p.update) reasons.push('No update for two consecutive quarters');
    if (p && p.update && worse(i.status) && !worse(p.status)) reasons.push(`Moved from ${p.status} to ${i.status}`);
    if (reasons.length) attention.push({ item: i, reasons });
  }
  return { reportedAtRisk: obs.filter((i) => i.status === 'At Risk').length, blockedStatus: obs.filter((i) => i.status === 'Blocked').length, blockerFlags: obs.filter((i) => i.update?.blocker).length, attention };
}
export function blockersByCategory(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): { category: BlockerCategory; items: Item[] }[] {
  const by = new Map<BlockerCategory, Item[]>();
  for (const i of obligations(env, scope, model)) if (i.update?.blocker) by.set(i.update.blocker.category, [...(by.get(i.update.blocker.category) ?? []), i]);
  return [...by.entries()].map(([category, items]) => ({ category, items })).sort((a, b) => b.items.length - a.items.length);
}

// ── What changed between two periods ─────────────────────────────────────────────
export interface Changes { completed: Item[]; newlyAtRiskOrBlocked: Item[]; blockersRaised: Item[]; blockersCleared: Item[]; startedReporting: Item[]; stoppedReporting: Item[]; statusChanged: number }
export function whatChanged(previous: PeriodEnvelope, env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): Changes {
  const before = new Map(allItems(previous).map((i) => [i.id, i]));
  const c: Changes = { completed: [], newlyAtRiskOrBlocked: [], blockersRaised: [], blockersCleared: [], startedReporting: [], stoppedReporting: [], statusChanged: 0 };
  for (const i of obligations(env, { ...scope, status: undefined }, model)) {
    const p = before.get(i.id); if (!p) continue;
    if (i.status !== p.status) c.statusChanged++;
    if (i.status === 'Completed' && p.status !== 'Completed') c.completed.push(i);
    if ((i.status === 'At Risk' || i.status === 'Blocked') && p.status !== 'At Risk' && p.status !== 'Blocked' && p.update) c.newlyAtRiskOrBlocked.push(i);
    if (i.update?.blocker && !p.update?.blocker) c.blockersRaised.push(i);
    if (!i.update?.blocker && p.update?.blocker && i.update) c.blockersCleared.push(i);
    if (i.update && !p.update) c.startedReporting.push(i);
    if (!i.update && p.update) c.stoppedReporting.push(i);
  }
  return c;
}

// ── Budget: six classifications; totals from lines only; each line counted once ───
export const BUDGET_CLASSES = ['fixed_positive', 'genuine_zero', 'estimated_range', 'tbd', 'missing_line', 'no_budget_required'] as const;
export type BudgetClass = (typeof BUDGET_CLASSES)[number];
export const BUDGET_CLASS_LABEL: Record<BudgetClass, string> = {
  fixed_positive: 'Fixed amount', genuine_zero: 'Genuine zero', estimated_range: 'Estimated range', tbd: 'To be determined',
  missing_line: 'No budget line recorded', no_budget_required: 'No budget required',
};
export function classifyLine(b: BudgetLine): Exclude<BudgetClass, 'missing_line'> {
  if (b.requirementType === 'fixed_amount') return b.amount === 0 ? 'genuine_zero' : 'fixed_positive';
  if (b.requirementType === 'estimated_range') return 'estimated_range';
  return b.requirementType === 'no_budget' ? 'no_budget_required' : 'tbd';
}
/** A Step's lines: its own and its Tracks', each once. */
export const stepLines = (s: Step): BudgetLine[] => [...s.budget, ...s.tracks.flatMap((t) => t.budget)];
export interface BudgetSummary {
  lines: number;
  byClass: Record<BudgetClass, { lines: number; steps: number }>;
  /** Known Fixed Planned Budget: recorded fixed lines only. */
  knownFixed: number;
  /** Estimated ranges stay beside the total, never inside it. */
  range: { lines: number; min: number; max: number };
  byYear: { year: number; knownFixed: number; fixedLines: number; tbdLines: number; otherLines: number }[];
  allocation: { lines: number; planned: number; allocated: number; ratio: number | null };
  utilization: { lines: number; allocated: number; utilized: number; ratio: number | null; overspentLines: number; zeroAllocatedLines: number };
  steps: number;
}
export function budgetSummary(steps: Step[]): BudgetSummary {
  const byClass = Object.fromEntries(BUDGET_CLASSES.map((c) => [c, { lines: 0, steps: 0 }])) as BudgetSummary['byClass'];
  const s: BudgetSummary = {
    lines: 0, byClass, knownFixed: 0, range: { lines: 0, min: 0, max: 0 },
    byYear: [1, 2, 3, 4, 5].map((year) => ({ year, knownFixed: 0, fixedLines: 0, tbdLines: 0, otherLines: 0 })),
    allocation: { lines: 0, planned: 0, allocated: 0, ratio: null }, utilization: { lines: 0, allocated: 0, utilized: 0, ratio: null, overspentLines: 0, zeroAllocatedLines: 0 },
    steps: steps.length,
  };
  for (const step of steps) {
    const lines = stepLines(step);
    if (!lines.length) { byClass.missing_line.steps++; continue; }
    const seen = new Set<BudgetClass>();
    for (const b of lines) {
      const c = classifyLine(b); s.lines++; byClass[c].lines++; seen.add(c);
      const y = s.byYear[b.planYear - 1];
      if (c === 'fixed_positive' || c === 'genuine_zero') { s.knownFixed += b.amount ?? 0; if (y) { y.knownFixed += b.amount ?? 0; y.fixedLines++; } }
      else if (c === 'tbd') { if (y) y.tbdLines++; } else if (y) y.otherLines++;
      if (c === 'estimated_range') { s.range.lines++; s.range.min += b.amountMin ?? 0; s.range.max += b.amountMax ?? 0; }
      const allocated = b.execution?.allocated ?? b.allocated; const utilized = b.execution?.utilized ?? b.utilized;
      if (c === 'fixed_positive' && allocated !== null) { s.allocation.lines++; s.allocation.planned += b.amount ?? 0; s.allocation.allocated += allocated; }
      if (allocated !== null && utilized !== null) {
        if (allocated === 0) s.utilization.zeroAllocatedLines++;
        else { s.utilization.lines++; s.utilization.allocated += allocated; s.utilization.utilized += utilized; if (utilized > allocated) s.utilization.overspentLines++; }
      }
    }
    seen.forEach((c) => byClass[c].steps++);
  }
  s.allocation.ratio = s.allocation.planned > 0 ? (s.allocation.allocated / s.allocation.planned) * 100 : null;
  s.utilization.ratio = s.utilization.allocated > 0 ? (s.utilization.utilized / s.utilization.allocated) * 100 : null;
  return s;
}
export const budgetIn = (env: PeriodEnvelope, scope: Scope = {}): BudgetSummary => budgetSummary(stepsIn(env, scope).map((x) => x.step));

// ── Indicators ───────────────────────────────────────────────────────────────────
export type KpiState = 'measured' | 'not_measured' | 'not_applicable' | 'no_result';
export const KPI_STATE_LABEL: Record<KpiState, string> = { measured: 'Measured', not_measured: 'Not Measured', not_applicable: 'Not Applicable', no_result: 'No Result' };
export interface KpiRow { indicator: Indicator; goalCode: number; actionCode: string; ownerCode: string; ownerTitle: string; state: KpiState }
export const kpiState = (i: Indicator): KpiState => i.result?.state ?? 'no_result';
export function indicatorRows(env: PeriodEnvelope, scope: Scope = {}): KpiRow[] {
  const out: KpiRow[] = [];
  const want = (l: 'action' | 'step' | 'track') => scope.level === undefined || (scope.level === 'step' ? l !== 'track' : l === 'track');
  for (const { goal, action } of actionsIn(env, scope)) {
    const row = (indicator: Indicator, ownerCode: string, ownerTitle: string) => out.push({ indicator, goalCode: goal.code, actionCode: action.code, ownerCode, ownerTitle, state: kpiState(indicator) });
    if (want('action') && scope.priority === undefined) action.indicators.forEach((i) => row(i, action.code, action.title));
    for (const s of action.steps) {
      if (want('step') && priorityOk(s.priority, scope)) s.indicators.forEach((i) => row(i, s.code, s.title));
      if (want('track')) for (const t of s.tracks) if (priorityOk(t.priority, scope)) t.indicators.forEach((i) => row(i, t.code, t.title));
    }
  }
  return out;
}
export interface KpiSummary {
  total: number; byLevel: Record<'action' | 'step' | 'track', number>; byState: Record<KpiState, number>;
  needsReview: number; redefined: number; withInstitutionalTarget: number; withIllustrativeTarget: number;
}
export function kpiSummary(rows: KpiRow[]): KpiSummary {
  const s: KpiSummary = { total: rows.length, byLevel: { action: 0, step: 0, track: 0 }, byState: { measured: 0, not_measured: 0, not_applicable: 0, no_result: 0 }, needsReview: 0, redefined: 0, withInstitutionalTarget: 0, withIllustrativeTarget: 0 };
  for (const r of rows) {
    s.byLevel[r.indicator.level]++; s.byState[r.state]++;
    if (r.indicator.needsReview) s.needsReview++; if (r.indicator.versions.length > 1) s.redefined++;
    if (r.indicator.targetValue !== null) s.withInstitutionalTarget++; if (r.indicator.illustrativeTarget) s.withIllustrativeTarget++;
  }
  return s;
}
/** Attainment exists only against a synthetic illustrative target; never for an institutional indicator on its own. */
export type AttainmentBand = 'met' | 'partial' | 'not_met';
export const ATTAINMENT_LABEL: Record<AttainmentBand, string> = { met: 'Met', partial: 'Partially met', not_met: 'Not met' };
export function illustrativeAchievement(i: Indicator): { met: boolean; band: AttainmentBand; value: number; target: number } | null {
  const t = i.illustrativeTarget; const v = i.result?.state === 'measured' ? i.result.value : null;
  if (!t || v === null) return null;
  const met = t.condition === 'at_least' ? v >= t.value : v <= t.value;
  // Share of the way to the target: value ÷ target when higher is better, target ÷ value when lower is better.
  const near = t.condition === 'at_least' ? v >= PARTIAL_SHARE * t.value : t.value >= PARTIAL_SHARE * v;
  return { met, band: met ? 'met' : near ? 'partial' : 'not_met', value: v, target: t.value };
}
export interface TrendPoint { periodKey: string; label: string; versionNumber: number; state: KpiState; value: number | null }
/** One point per period (current publications); values are comparable only inside the same version. */
export function indicatorTrend(periods: PeriodEnvelope[], indicatorId: string): TrendPoint[] {
  const out: TrendPoint[] = [];
  for (const env of periods) {
    if (env.period.reportingMode === 'narrative-only') continue;
    let found: Indicator | undefined;
    for (const g of env.body.goals) for (const a of g.actions) {
      found = found ?? a.indicators.find((i) => i.id === indicatorId);
      for (const s of a.steps) { found = found ?? s.indicators.find((i) => i.id === indicatorId); for (const t of s.tracks) found = found ?? t.indicators.find((i) => i.id === indicatorId); }
    }
    if (found) out.push({ periodKey: env.period.key, label: env.period.label, versionNumber: found.versionNumber, state: kpiState(found), value: found.result?.state === 'measured' ? found.result.value : null });
  }
  return out;
}
/** Change against the previous point, only when both were measured under the same version. */
export function trendDelta(points: TrendPoint[]): number | null {
  const [a, b] = points.slice(-2);
  if (!a || !b || a.value === null || b.value === null || a.versionNumber !== b.versionNumber) return null;
  return b.value - a.value;
}

// ── Lookups, history, series and named lists ─────────────────────────────────────
// Presentation support only: every figure below is built from the functions above; no new method is introduced.
export const findItem = (env: PeriodEnvelope, id: string): Item | null => allItems(env).find((i) => i.id === id) ?? null;
export const findIndicator = (env: PeriodEnvelope, id: string): KpiRow | null => indicatorRows(env).find((r) => r.indicator.id === id) ?? null;
/** Aggregated figures ignore the status filter: it narrows lists, never a total. */
export const withoutStatus = (scope: Scope): Scope => ({ ...scope, status: undefined });

export interface HistoryPoint { periodKey: string; label: string; structured: boolean; status: PresentationStatus; progressPct: number | null; blocker: boolean; narrative: boolean }
export function itemHistory(periods: PeriodEnvelope[], id: string): HistoryPoint[] {
  return periods.flatMap((env) => {
    const i = findItem(env, id);
    return i ? [{ periodKey: env.period.key, label: env.period.label, structured: env.period.reportingMode !== 'narrative-only', status: i.status, progressPct: i.update?.progressPct ?? null, blocker: !!i.update?.blocker, narrative: i.historicalNarrative }] : [];
  });
}

export interface ScopeSummary {
  steps: number; tracks: number; actions: number; progress: Rollup; dist: Distribution; coverage: Coverage;
  reportedAtRisk: number; blockedStatus: number; blockerFlags: number; budget: BudgetSummary; kpi: KpiSummary;
}
export function summarize(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): ScopeSummary {
  const steps = stepsIn(env, scope).map((x) => x.step); const sg = signals(env, null, scope, model);
  return {
    steps: steps.length, tracks: steps.reduce((n, s) => n + s.tracks.length, 0), actions: actionsIn(env, scope).length,
    progress: rollup(steps), dist: statusDistribution(env, scope, model), coverage: coverage(env, scope, model),
    reportedAtRisk: sg.reportedAtRisk, blockedStatus: sg.blockedStatus, blockerFlags: sg.blockerFlags,
    budget: budgetSummary(steps), kpi: kpiSummary(indicatorRows(env, scope)),
  };
}

export interface PeriodPoint {
  key: string; label: string; structured: boolean; version: number; progress: Rollup; submission: Ratio; spoc: Ratio; dist: Distribution;
  kpi: Record<KpiState, number>; reportedAtRisk: number; blockedStatus: number; blockerFlags: number; narrativeItems: number; utilization: number | null;
}
/** One point per quarter (versions in force). A narrative-only quarter carries no structured figure. */
export function periodSeries(periods: PeriodEnvelope[], scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): PeriodPoint[] {
  return periods.map((env) => {
    const s = summarize(env, scope, model);
    return {
      key: env.period.key, label: env.period.label, structured: env.period.reportingMode !== 'narrative-only', version: env.publication.version,
      progress: s.progress, submission: s.coverage.submission, spoc: s.coverage.spoc, dist: s.dist, kpi: s.kpi.byState,
      reportedAtRisk: s.reportedAtRisk, blockedStatus: s.blockedStatus, blockerFlags: s.blockerFlags, narrativeItems: s.coverage.narrativeItems, utilization: s.budget.utilization.ratio,
    };
  });
}

/** Blockers by category and by the number of quarters they have stood (1, 2, 3 or more). */
export function blockerAging(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): { category: BlockerCategory; standing: [number, number, number]; total: number }[] {
  if (!blockerDurationKnown(env)) return [];
  return blockersByCategory(env, scope, model).map(({ category, items }) => {
    const standing: [number, number, number] = [0, 0, 0];
    for (const i of items) standing[Math.min(3, Math.max(1, quartersStanding(i.update!.blocker!.raisedInPeriod, env.period.key))) - 1]++;
    return { category, standing, total: items.length };
  });
}

/** Obligations stating a next milestone, grouped by the quarter they name (null = no quarter stated). */
export function milestonesByPeriod(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): { period: string | null; items: Item[] }[] {
  const by = new Map<string | null, Item[]>();
  for (const i of obligations(env, scope, model)) if (i.update?.nextMilestone) by.set(i.update.milestonePeriod, [...(by.get(i.update.milestonePeriod) ?? []), i]);
  return [...by.entries()].map(([period, items]) => ({ period, items })).sort((a, b) => (a.period ?? '9999').localeCompare(b.period ?? '9999'));
}

export interface AchievementSummary { targets: number; met: number; partial: number; notMet: number; noMeasuredValue: number }
/** Synthetic illustrative targets only. */
export function achievementSummary(rows: KpiRow[]): AchievementSummary {
  const s: AchievementSummary = { targets: 0, met: 0, partial: 0, notMet: 0, noMeasuredValue: 0 };
  for (const r of rows) {
    if (!r.indicator.illustrativeTarget) continue;
    s.targets++; const a = illustrativeAchievement(r.indicator);
    if (!a) s.noMeasuredValue++; else if (a.band === 'met') s.met++; else if (a.band === 'partial') s.partial++; else s.notMet++;
  }
  return s;
}

export interface ActionRow { goal: Goal; action: Action; progress: Rollup; spocProgress: number | null; budget: BudgetSummary; dist: Distribution }
/** Each Action with its own roll-up beside its own budget and the SPOC-reported value (never merged). */
export function actionRows(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): ActionRow[] {
  return actionsIn(env, scope).map(({ goal, action }) => {
    const steps = action.steps.filter((s) => priorityOk(s.priority, scope));
    return { goal, action, progress: rollup(steps), spocProgress: action.update?.progressPct ?? null, budget: budgetSummary(steps), dist: statusDistribution(env, { ...scope, goal: goal.code, action: action.code }, model) };
  });
}

export const CHANGE_KINDS = ['completed', 'newlyAtRiskOrBlocked', 'blockersRaised', 'blockersCleared', 'startedReporting', 'stoppedReporting'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
export const CHANGE_LABEL: Record<ChangeKind, string> = {
  completed: 'Newly completed', newlyAtRiskOrBlocked: 'Newly At Risk or Blocked', blockersRaised: 'Blockers raised', blockersCleared: 'Blockers cleared',
  startedReporting: 'Started reporting', stoppedReporting: 'Stopped reporting',
};

export interface NamedList { title: string; note: string; items: Item[]; reasons: Record<string, string> }
/**
 * The records behind a figure. `key` names the list: status:<status>, blockers, blocker:<category>, attention,
 * unreported, parents-unreported, no-reporter, changed:<kind>, budget:<class>, milestone:<quarter|none>.
 * The status filter never narrows a named list; Goal, Action, priority and level do.
 */
export function namedList(key: string, env: PeriodEnvelope, previous: PeriodEnvelope | null, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): NamedList | null {
  const sc = withoutStatus(scope); const obs = obligations(env, sc, model);
  const [kind, ...rest] = key.split(':'); const arg = rest.join(':');
  const out = (title: string, note: string, items: Item[], reasons: Record<string, string> = {}): NamedList => ({ title, note, items, reasons });
  const blockerNote = (i: Item) => { const b = i.update?.blocker; return !b ? '' : blockerDurationKnown(env) ? `${b.category} · standing ${quartersStanding(b.raisedInPeriod, env.period.key)} quarter(s)` : `${b.category} · first-raised quarter not recorded`; };
  if (kind === 'status' && ([...STATUSES, NOT_REPORTED] as string[]).includes(arg)) return out(`Obligations: ${arg}`, arg === NOT_REPORTED ? 'No submitted update this quarter. Not a status.' : 'As reported in the submitted update.', obs.filter((i) => i.status === arg));
  if (kind === 'blockers') { const items = obs.filter((i) => i.update?.blocker); return out('Obligations with a blocker flag', 'A blocker flag is recorded on the update, whatever the reported status.', items, Object.fromEntries(items.map((i) => [i.id, blockerNote(i)]))); }
  if (kind === 'blocker') { const items = obs.filter((i) => i.update?.blocker?.category === arg); return out(`Blockers: ${arg}`, 'Blocker category as recorded on the update.', items, Object.fromEntries(items.map((i) => [i.id, blockerNote(i)]))); }
  if (kind === 'attention') { const a = signals(env, previous, sc, model).attention; return out('Derived attention signals', blockerDurationKnown(env) ? 'Derived from the records: a blocker standing two quarters or more, no update for two consecutive quarters, or a move to At Risk or Blocked.' : 'Derived from consecutive publications: missing updates or a move to At Risk or Blocked. Blocker duration is not recorded.', a.map((x) => x.item), Object.fromEntries(a.map((x) => [x.item.id, x.reasons.join(' · ')]))); }
  if (kind === 'unreported') return out('Obligations without a submitted update', 'No structured update was submitted for the quarter.', obs.filter((i) => !i.update));
  if (kind === 'parents-unreported') return out('Parent Steps without a submitted update', 'Steps with Tracks. Shown beside the obligation figure, never inside it.', allItems(env).filter((i) => i.kind === 'step' && i.hasTracks && !i.update && inScope(i, { ...sc, level: undefined })));
  if (kind === 'no-reporter') return out('Obligations without a named Reporter', 'Assignment only. It does not mean the obligation cannot report.', obs.filter((i) => i.assignment.primary === false));
  if (kind === 'changed' && previous && (CHANGE_KINDS as readonly string[]).includes(arg)) return out(`${CHANGE_LABEL[arg as ChangeKind]} since ${previous.period.label}`, 'Comparison of the two quarters, item by item.', whatChanged(previous, env, sc, model)[arg as ChangeKind]);
  if (kind === 'budget' && (BUDGET_CLASSES as readonly string[]).includes(arg)) {
    const ids = new Set(stepsIn(env, sc).filter(({ step }) => { const l = stepLines(step); return arg === 'missing_line' ? l.length === 0 : l.some((b) => classifyLine(b) === arg); }).map((x) => x.step.id));
    return out(`Steps: ${BUDGET_CLASS_LABEL[arg as BudgetClass]}`, arg === 'missing_line' ? 'No budget line is recorded for these Steps. This is not a zero budget.' : 'Steps holding at least one line of this class; Track lines are counted under their Step.', allItems(env).filter((i) => i.kind === 'step' && ids.has(i.id)));
  }
  if (kind === 'milestone') { const want = arg === 'none' ? null : arg; return out(`Next milestones: ${want ?? 'no quarter stated'}`, 'Obligations stating a next milestone in their update.', obs.filter((i) => i.update?.nextMilestone && i.update.milestonePeriod === want)); }
  return null;
}

/** Blocker flags by Goal and category (counts). */
export function blockerMatrix(env: PeriodEnvelope, scope: Scope = {}, model: ObligationModel = DEFAULT_MODEL): { goalCode: number; byCategory: Partial<Record<BlockerCategory, number>>; total: number }[] {
  const cats = blockersByCategory(env, scope, model);
  return goalsIn(env, scope).map((g) => {
    const byCategory: Partial<Record<BlockerCategory, number>> = {}; let total = 0;
    for (const c of cats) { const n = c.items.filter((i) => i.goalCode === g.code).length; if (n) { byCategory[c.category] = n; total += n; } }
    return { goalCode: g.code, byCategory, total };
  });
}

export interface ExecutionLine { line: BudgetLine; stepId: string; stepCode: string; goalCode: number; planned: number | null; allocated: number | null; utilized: number | null }
/** Lines carrying an allocated or utilized amount (recorded, or synthetic illustrative execution). */
export function executionLines(env: PeriodEnvelope, scope: Scope = {}): ExecutionLine[] {
  return stepsIn(env, scope).flatMap(({ goal, step }) => stepLines(step).map((line) => ({ line, stepId: step.id, stepCode: step.code, goalCode: goal.code, planned: line.amount, allocated: line.execution?.allocated ?? line.allocated, utilized: line.execution?.utilized ?? line.utilized })))
    .filter((x) => x.allocated !== null || x.utilized !== null);
}

export interface KpiReadiness { total: number; withWording: number; measurableYes: number; measurableNo: number; measurableUnknown: number; structuredTarget: number; baseline: number; needsReview: number; redefined: number }
/** What is on record for the indicators themselves, before any result. Institutional fields only. */
export function kpiReadiness(rows: KpiRow[]): KpiReadiness {
  const r: KpiReadiness = { total: rows.length, withWording: 0, measurableYes: 0, measurableNo: 0, measurableUnknown: 0, structuredTarget: 0, baseline: 0, needsReview: 0, redefined: 0 };
  for (const { indicator: i } of rows) {
    if (i.wording.trim()) r.withWording++;
    if (i.isMeasurable === true) r.measurableYes++; else if (i.isMeasurable === false) r.measurableNo++; else r.measurableUnknown++;
    if (i.targetValue !== null) r.structuredTarget++; if (i.baselineValue !== null) r.baseline++;
    if (i.needsReview) r.needsReview++; if (i.versions.length > 1) r.redefined++;
  }
  return r;
}

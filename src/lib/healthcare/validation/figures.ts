/**
 * Every figure the screens show, as plain numbers keyed by quarter, Goal and Action. Used by the analytical
 * validation: an independent calculation (scripts/healthcare/independent_check.py) rebuilds the same figures from
 * the two raw files and compares them one by one. Numbers and codes only: no title, wording or name.
 */
import {
  achievementSummary, actionRows, blockerAging, budgetIn, CHANGE_KINDS, coverage, indicatorRows, kpiSummary, milestonesByPeriod, signals, statusDistribution, summarize, whatChanged,
} from '../calc';
import type { PeriodEnvelope } from '../contract/types';

type Num = number | null;
export type Figures = Record<string, Num>;

export function figuresOf(periods: PeriodEnvelope[]): Record<string, Figures> {
  const out: Record<string, Figures> = {};
  periods.forEach((env, index) => {
    const f: Figures = {}; const previous = index > 0 ? periods[index - 1] : null;
    const prevStructured = previous && previous.period.reportingMode !== 'narrative-only' ? previous : null;
    const put = (k: string, v: Num) => { f[k] = typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v; };
    const s = summarize(env); const c156 = coverage(env, {}, 'step-and-track'); const sg = signals(env, previous);
    put('structured', env.period.reportingMode === 'narrative-only' ? 0 : 1); put('version', env.publication.version);
    put('sub.n', s.coverage.submission.n); put('sub.total', s.coverage.submission.total); put('sub156.n', c156.submission.n); put('sub156.total', c156.submission.total);
    put('parents.n', s.coverage.parentSteps.n); put('parents.total', s.coverage.parentSteps.total); put('spoc.n', s.coverage.spoc.n); put('spoc.total', s.coverage.spoc.total);
    put('assign.yes', s.coverage.assignment.yes); put('assign.no', s.coverage.assignment.no); put('assign.unknown', s.coverage.assignment.unknown); put('backup.yes', s.coverage.backup.yes);
    put('narrative.items', s.coverage.narrativeItems);
    const d = statusDistribution(env); for (const [k, v] of Object.entries(d)) put(`dist.${k}`, v);
    put('progress.mean', s.progress.mean); put('progress.counted', s.progress.counted); put('progress.total', s.progress.total);
    put('signals.atRisk', sg.reportedAtRisk); put('signals.blocked', sg.blockedStatus); put('signals.flags', sg.blockerFlags); put('signals.attention', sg.attention.length);
    for (const a of blockerAging(env)) { put(`blockers.${a.category}.total`, a.total); a.standing.forEach((n, i) => put(`blockers.${a.category}.q${i + 1}`, n)); }
    for (const m of milestonesByPeriod(env)) put(`milestones.${m.period ?? 'none'}`, m.items.length);
    if (prevStructured) { const ch = whatChanged(prevStructured, env); for (const k of CHANGE_KINDS) put(`changed.${k}`, ch[k].length); put('changed.status', ch.statusChanged); }
    const b = budgetIn(env);
    put('budget.knownFixed', b.knownFixed); put('budget.lines', b.lines); put('budget.range.lines', b.range.lines); put('budget.range.min', b.range.min); put('budget.range.max', b.range.max);
    for (const [k, v] of Object.entries(b.byClass)) { put(`budget.class.${k}.lines`, v.lines); put(`budget.class.${k}.steps`, v.steps); }
    for (const y of b.byYear) { put(`budget.year${y.year}.knownFixed`, y.knownFixed); put(`budget.year${y.year}.tbdLines`, y.tbdLines); put(`budget.year${y.year}.fixedLines`, y.fixedLines); }
    put('budget.alloc.lines', b.allocation.lines); put('budget.alloc.planned', b.allocation.planned); put('budget.alloc.allocated', b.allocation.allocated); put('budget.alloc.ratio', b.allocation.ratio);
    put('budget.util.lines', b.utilization.lines); put('budget.util.allocated', b.utilization.allocated); put('budget.util.utilized', b.utilization.utilized); put('budget.util.ratio', b.utilization.ratio);
    put('budget.util.overspent', b.utilization.overspentLines); put('budget.util.zeroAllocated', b.utilization.zeroAllocatedLines);
    const rows = indicatorRows(env); const k = kpiSummary(rows); const ach = achievementSummary(rows);
    put('kpi.total', k.total); for (const [n, v] of Object.entries(k.byState)) put(`kpi.state.${n}`, v); for (const [n, v] of Object.entries(k.byLevel)) put(`kpi.level.${n}`, v);
    put('kpi.redefined', k.redefined); put('kpi.institutionalTargets', k.withInstitutionalTarget); put('kpi.needsReview', k.needsReview);
    put('ach.targets', ach.targets); put('ach.met', ach.met); put('ach.partial', ach.partial); put('ach.notMet', ach.notMet); put('ach.noMeasuredValue', ach.noMeasuredValue);
    for (const g of env.body.goals) {
      const gs = summarize(env, { goal: g.code }); const p = `goal${g.code}`;
      put(`${p}.progress.mean`, gs.progress.mean); put(`${p}.progress.counted`, gs.progress.counted); put(`${p}.progress.total`, gs.progress.total);
      put(`${p}.sub.n`, gs.coverage.submission.n); put(`${p}.sub.total`, gs.coverage.submission.total); put(`${p}.spoc.n`, gs.coverage.spoc.n); put(`${p}.spoc.total`, gs.coverage.spoc.total);
      put(`${p}.assign.yes`, gs.coverage.assignment.yes); put(`${p}.atRisk`, gs.reportedAtRisk); put(`${p}.blocked`, gs.blockedStatus); put(`${p}.flags`, gs.blockerFlags);
      put(`${p}.knownFixed`, gs.budget.knownFixed); put(`${p}.lines`, gs.budget.lines); put(`${p}.missingLineSteps`, gs.budget.byClass.missing_line.steps);
      put(`${p}.kpi.measured`, gs.kpi.byState.measured); put(`${p}.kpi.total`, gs.kpi.total); put(`${p}.steps`, gs.steps); put(`${p}.tracks`, gs.tracks);
    }
    for (const a of actionRows(env)) {
      const p = `action${a.action.code}`;
      put(`${p}.progress.mean`, a.progress.mean); put(`${p}.progress.counted`, a.progress.counted); put(`${p}.progress.total`, a.progress.total);
      put(`${p}.spoc`, a.spocProgress); put(`${p}.knownFixed`, a.budget.knownFixed);
    }
    out[env.period.key] = f;
  });
  return out;
}

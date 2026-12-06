import { describe, expect, it } from 'vitest';
import { assembleDataset, currentPublications } from '../contract/assemble';
import type { PeriodEnvelope, Step } from '../contract/types';
import { loadInstitutionalStructure } from '../demo/institutional/load';
import { testOnlyExport, testOnlyLayer } from '../testing/fixture';
import {
  blockersByCategory, budgetIn, classifyLine, coverage, illustrativeAchievement, indicatorRows, indicatorTrend, kpiSummary, obligations,
  pctOf, progressIn, rollup, signals, statusDistribution, stepProgress, stepsIn, trendDelta, whatChanged,
} from './index';

const loaded = loadInstitutionalStructure(testOnlyExport());
if (!loaded.ok) throw new Error(loaded.problems.join('; '));
const assembled = assembleDataset(loaded.structure, testOnlyLayer(loaded.structure.checksum));
if (!assembled.ok) throw new Error(assembled.problems.join('; '));
const periods = currentPublications(assembled.dataset.publications);
const by = (k: string) => periods.find((p) => p.period.key === k) as PeriodEnvelope;
const q2 = by('2026-Q2'), q3 = by('2026-Q3'), q4 = by('2026-Q4');
const step = (code: string): Step => stepsIn(q4).find((x) => x.step.code === code)!.step;

describe('coverage: four independent measures', () => {
  it('submission coverage under the leaf model (default) and the Step-and-Track alternative', () => {
    expect(coverage(q4).submission).toEqual({ n: 6, total: 9 });
    expect(coverage(q4, {}, 'step-and-track').submission).toEqual({ n: 6, total: 11 });
    expect(pctOf(coverage(q4).submission)).toBeCloseTo(66.67, 1);
  });
  it('parent-Step updates are shown beside the leaf figure, not inside it', () => expect(coverage(q4).parentSteps).toEqual({ n: 0, total: 2 }));
  it('assignment coverage keeps unknown apart from no', () => {
    expect(coverage(q4).assignment).toEqual({ yes: 1, no: 8, unknown: 0, total: 9 });
    const unknown = { ...q4, body: JSON.parse(JSON.stringify(q4.body)) } as PeriodEnvelope;
    unknown.body.goals.forEach((g) => g.actions.forEach((a) => a.steps.forEach((s) => { s.assignment = { primary: null, backup: null }; s.tracks.forEach((t) => { t.assignment = { primary: null, backup: null }; }); })));
    expect(coverage(unknown).assignment).toEqual({ yes: 0, no: 0, unknown: 9, total: 9 });
  });
  it('Action SPOC coverage counts Actions, never obligations', () => expect(coverage(q4).spoc).toEqual({ n: 1, total: 3 }));
  it('migrated narrative never counts as a submitted report', () => {
    const c = coverage(q2);
    expect(c.structuredReporting).toBe(false); expect(c.narrativeItems).toBe(1); expect(c.submission.n).toBe(0);
  });
  it('status distribution adds Not Reported as a presentation state', () => {
    const d = statusDistribution(q4);
    expect(d).toMatchObject({ 'In Progress': 2, 'On Track': 1, Completed: 1, Blocked: 1, 'At Risk': 1, 'Not Reported': 3, 'Not Started': 0, Deferred: 0, total: 9 });
  });
  it('filters narrow the obligations', () => {
    expect(obligations(q4, { goal: 2 }).map((i) => i.code)).toEqual(['S6']);
    expect(obligations(q4, { level: 'track' })).toHaveLength(5);
    expect(obligations(q4, { status: 'Not Reported' }).map((i) => i.code).sort()).toEqual(['S2', 'TC', 'TE']);
    expect(obligations(q4, { priority: 'unassigned' }).map((i) => i.code)).toContain('S4');
  });
});

describe('progress: Step-balanced, configured source, no substitution', () => {
  it('a direct Step uses its own value', () => expect(stepProgress(step('S1'))).toMatchObject({ source: 'direct', value: 40, trackDerived: null }));
  it('a direct Step without its own value is Not Reported; Track progress is shown beside it, never substituted', () => {
    const p = stepProgress(step('S3'));
    expect(p.value).toBeNull();
    expect(p.trackDerived).toMatchObject({ mean: 80, n: 2, m: 3 });
    expect(p.trackDerived!.min).toBeCloseTo(53.33, 1); expect(p.trackDerived!.max).toBeCloseTo(86.67, 1);
  });
  it('a derived Step is the mean of its reporting Tracks, with n of m and the possible range', () => {
    expect(stepProgress(step('S5'))).toMatchObject({ source: 'derived', value: 20, trackDerived: { mean: 20, n: 1, m: 2, min: 10, max: 60 } });
  });
  it('a status without a progress value contributes no value', () => expect(stepProgress(step('S4')).value).toBeNull());
  it('every eligible Step counts once: the plan figure is not a mean of Goal means', () => {
    const all = progressIn(q4);
    expect(all.counted).toBe(3); expect(all.total).toBe(6); expect(all.mean).toBeCloseTo(36.67, 1);
    const meanOfMeans = (progressIn(q4, { goal: 1 }).mean! + progressIn(q4, { goal: 2 }).mean!) / 2;
    expect(meanOfMeans).toBe(40); expect(all.mean).not.toBeCloseTo(meanOfMeans, 1);
  });
  it('nothing reported gives no figure, never zero', () => expect(rollup([step('S2'), step('S4')])).toEqual({ mean: null, counted: 0, total: 2 }));
  it('no carry-forward: a quarter uses only its own values', () => expect(progressIn(q3).counted).toBe(2));
});

describe('signals: four separate counts', () => {
  it('keeps reported At Risk, Blocked status, blocker flags and derived attention apart', () => {
    const s = signals(q4, q3);
    expect([s.reportedAtRisk, s.blockedStatus, s.blockerFlags]).toEqual([1, 1, 2]);
    const reasons = Object.fromEntries(s.attention.map((a) => [a.item.code, a.reasons]));
    expect(reasons.S4).toEqual(['Blocker standing 2 quarters']);
    expect(reasons.S6).toEqual(['Moved from On Track to At Risk']);
    expect(reasons.S2).toEqual(['No update for two consecutive quarters']);
  });
  it('a narrative-only quarter is never used as an earlier report', () => expect(signals(q3, q2).attention).toEqual([]));
  it('groups blockers by the Studio categories', () => expect(blockersByCategory(q4)).toMatchObject([{ category: 'Budget / Funding', items: [{ code: 'S4' }, { code: 'S6' }] }]));
  it('what changed between two quarters', () => {
    const c = whatChanged(q3, q4);
    expect(c.completed.map((i) => i.code)).toEqual(['TB']);
    expect(c.newlyAtRiskOrBlocked.map((i) => i.code)).toEqual(['S6']);
    expect(c.blockersRaised.map((i) => i.code)).toEqual(['S6']);
    expect(c.startedReporting.map((i) => i.code).sort()).toEqual(['TA', 'TD']);
  });
});

describe('budget: six classifications, each line once', () => {
  const b = budgetIn(q4);
  it('classifies every line and counts Steps without any line', () => {
    expect(b.lines).toBe(7);
    expect(Object.fromEntries(Object.entries(b.byClass).map(([k, v]) => [k, v.lines]))).toEqual({ fixed_positive: 3, genuine_zero: 1, estimated_range: 1, tbd: 1, missing_line: 0, no_budget_required: 1 });
    expect(b.byClass.missing_line.steps).toBe(1);
  });
  it('a Track line is counted once, in its parent Step', () => {
    expect(budgetIn(q4, { action: '1.1' }).knownFixed).toBe(150);
    expect(b.byClass.missing_line.steps).toBe(1); // S3 holds a line through its Track
  });
  it('Known Fixed Planned Budget comes from fixed lines only; ranges stay beside it', () => {
    expect(b.knownFixed).toBe(350); expect(b.range).toEqual({ lines: 1, min: 10, max: 30 });
    expect(b.byYear[0]).toMatchObject({ knownFixed: 350, fixedLines: 3 }); expect(b.byYear[1]).toMatchObject({ knownFixed: 0, fixedLines: 1 });
  });
  it('a genuine zero is a value, not a missing line', () => expect(classifyLine(step('S1').budget[1])).toBe('genuine_zero'));
  it('ratios use only lines holding both values', () => {
    expect(b.utilization).toMatchObject({ lines: 2, allocated: 130, utilized: 100, overspentLines: 1, zeroAllocatedLines: 1 });
    expect(b.utilization.ratio).toBeCloseTo(76.92, 1);
    expect(b.allocation).toMatchObject({ lines: 3, planned: 350, allocated: 130 });
    expect(budgetIn(q3).utilization.ratio).toBeNull();
  });
});

describe('indicators', () => {
  it('three levels and four result states', () => {
    const s = kpiSummary(indicatorRows(q4));
    expect(s.byLevel).toEqual({ action: 1, step: 1, track: 1 });
    expect(s.byState).toEqual({ measured: 1, not_measured: 0, not_applicable: 1, no_result: 1 });
    expect(s.withInstitutionalTarget).toBe(0); expect(s.redefined).toBe(1);
  });
  it('attainment exists only against an illustrative target', () => {
    const rows = indicatorRows(q4);
    expect(illustrativeAchievement(rows.find((r) => r.indicator.id === 'I-S1')!.indicator)).toEqual({ met: true, band: 'met', value: 30, target: 25 });
    expect(illustrativeAchievement(rows.find((r) => r.indicator.id === 'I-TA')!.indicator)).toBeNull();
  });
  it('against an illustrative target a measured value is met, partially met (four fifths of the way) or not met', () => {
    const base = indicatorRows(q4).find((r) => r.indicator.id === 'I-S1')!.indicator; // at least 25
    const withValue = (value: number, condition: 'at_least' | 'at_most' = 'at_least') => illustrativeAchievement({ ...base, result: { ...base.result!, value }, illustrativeTarget: { ...base.illustrativeTarget!, condition } })!.band;
    expect([25, 24, 20, 19, 0].map((v) => withValue(v))).toEqual(['met', 'partial', 'partial', 'not_met', 'not_met']);
    expect([25, 26, 31, 32, 90].map((v) => withValue(v, 'at_most'))).toEqual(['met', 'partial', 'partial', 'not_met', 'not_met']);
  });
  it('a result belongs to the version in force, and versions are not compared', () => {
    const t = indicatorTrend(periods, 'I-S1');
    expect(t.map((p) => [p.periodKey, p.versionNumber, p.value])).toEqual([['2026-Q3', 1, 20], ['2026-Q4', 2, 30]]);
    expect(trendDelta(t)).toBeNull();
    expect(trendDelta([{ ...t[0] }, { ...t[1], versionNumber: 1 }])).toBe(10);
  });
});

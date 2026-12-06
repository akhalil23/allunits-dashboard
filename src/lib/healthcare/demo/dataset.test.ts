/**
 * Dataset-dependent checks. They need the two data files (scripts/healthcare/restore-dataset.sh).
 * Without the files they are skipped, and a skip is not a pass: run with HC_REQUIRE_DATASET=1
 * (scripts/healthcare/validate.sh does) to make a missing dataset a failure.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { budgetIn, coverage, indicatorRows, kpiSummary, obligations, progressIn, signals, statusDistribution, stepsIn, whatChanged } from '../calc';
import { currentPublications } from '../contract/assemble';
import type { PeriodEnvelope } from '../contract/types';
import { buildDemoDataset } from './dataset';
import { generateScenario } from './synthetic/generate';
import { loadInstitutionalStructure } from './institutional/load';

const dir = resolve(__dirname, 'data');
const paths = [resolve(dir, 'institutional-structure.json'), resolve(dir, 'synthetic-scenario.json')];
const present = paths.every((p) => existsSync(p));

describe('demonstration dataset availability', () => {
  it.runIf(!present && process.env.HC_REQUIRE_DATASET === '1')('is required for acceptance', () => { throw new Error('Demonstration dataset not loaded: run scripts/healthcare/restore-dataset.sh'); });
  it('reports "not loaded" when the files are absent', () => expect(buildDemoDataset(undefined, undefined)).toEqual({ state: 'not_loaded' }));
});

describe.skipIf(!present)('demonstration dataset (institutional structure + synthetic scenario)', () => {
  const [structureFile, layerFile] = present ? paths.map((p) => JSON.parse(readFileSync(p, 'utf8'))) : [null, null];
  const built = buildDemoDataset(structureFile, layerFile);
  if (built.state !== 'ready') { it('assembles', () => expect(built).toMatchObject({ state: 'ready' })); return; }
  const all = built.dataset.publications; const periods = currentPublications(all);
  const by = (k: string) => periods.find((p) => p.period.key === k) as PeriodEnvelope;
  const q3 = by('2026-Q3'), q4 = by('2026-Q4'), q1 = by('2027-Q1');

  it('holds the authorized structure exactly', () => {
    expect(q4.completeness).toMatchObject({ goals: 7, actions: 21, steps: 98, tracks: 58, indicators: 130, budgetLines: 173 });
    expect(obligations(q4)).toHaveLength(142); expect(obligations(q4, {}, 'step-and-track')).toHaveLength(156);
    expect(stepsIn(q4).every((x) => x.step.progressSource === 'direct')).toBe(true);
    expect(stepsIn(q4).filter((x) => x.step.tracks.length > 0)).toHaveLength(14);
  });
  it('offers five periods: two narrative-only, three illustrative, one re-issued', () => {
    expect(periods.map((p) => [p.period.key, p.period.reportingMode, p.publication.version])).toEqual([
      ['2026-Q1', 'narrative-only', 1], ['2026-Q2', 'narrative-only', 1], ['2026-Q3', 'illustrative', 2], ['2026-Q4', 'illustrative', 1], ['2027-Q1', 'illustrative', 1],
    ]);
    expect(all.filter((p) => p.period.key === '2026-Q3').map((p) => p.publication.version)).toEqual([1, 2]);
    expect(q3.publication.reissueReason).toMatch(/Illustrative/);
    expect(periods.every((p) => p.dataClass === 'demonstration' && p.source === 'synthetic')).toBe(true);
  });
  it('the scenario is the one the rules generate for this structure', () => {
    const loaded = loadInstitutionalStructure(structureFile); if (!loaded.ok) throw new Error('structure refused');
    expect(JSON.stringify(generateScenario(loaded.structure, layerFile.scenario.generatedAt))).toBe(JSON.stringify(layerFile));
  });
  it('Q4 2026 status mix over the 142 leaf obligations', () => {
    expect(statusDistribution(q4)).toMatchObject({ Completed: 14, 'On Track': 38, 'In Progress': 30, 'At Risk': 16, Blocked: 9, Deferred: 6, 'Not Started': 17, 'Not Reported': 12, total: 142 });
  });
  it('coverage measures stay independent', () => {
    expect(coverage(q4).submission).toEqual({ n: 130, total: 142 }); expect(coverage(q3).submission).toEqual({ n: 105, total: 142 }); expect(coverage(q1).submission).toEqual({ n: 136, total: 142 });
    expect(coverage(q4).parentSteps).toEqual({ n: 9, total: 14 });
    expect(coverage(q4, {}, 'step-and-track').submission).toEqual({ n: 139, total: 156 });
    expect(coverage(q4).spoc).toEqual({ n: 18, total: 21 });
    expect(coverage(q4).assignment).toMatchObject({ yes: 27, no: 115, unknown: 0, total: 142 });
    expect(coverage(q4, {}, 'step-and-track').assignment).toMatchObject({ yes: 32, total: 156 }); expect(coverage(q4, {}, 'step-and-track').backup.yes).toBe(5);
    expect(coverage(q1).assignment).toMatchObject({ yes: 0, no: 0, unknown: 142 });
    expect(coverage(by('2026-Q1'))).toMatchObject({ structuredReporting: false, submission: { n: 0, total: 142 }, narrativeItems: 81 });
    expect(coverage(by('2026-Q2')).narrativeItems).toBe(46);
  });
  it('signals are four separate counts', () => {
    const s = signals(q4, q3);
    expect([s.reportedAtRisk, s.blockedStatus, s.blockerFlags]).toEqual([16, 9, 14]);
    expect(s.attention.length).toBeGreaterThan(0);
    expect(whatChanged(q3, q4).completed.length).toBe(12);
  });
  it('progress is Step-balanced and always shows counted of total', () => {
    const p = progressIn(q4); expect(p.total).toBe(98); expect(p.counted).toBeGreaterThan(50); expect(p.counted).toBeLessThan(98);
    for (const g of [1, 2, 3, 4, 5, 6, 7]) { const r = progressIn(q4, { goal: g }); expect(r.counted).toBeLessThanOrEqual(r.total); }
    expect(progressIn(by('2026-Q1'))).toMatchObject({ mean: null, counted: 0, total: 98 });
  });
  it('budget: six classifications, lines counted once, Known Fixed Planned Budget', () => {
    const b = budgetIn(q4);
    expect(b.lines).toBe(173); expect(b.knownFixed).toBe(18_470_000);
    expect(Object.fromEntries(Object.entries(b.byClass).map(([k, v]) => [k, v.lines]))).toEqual({ fixed_positive: 61, genuine_zero: 7, estimated_range: 0, tbd: 105, missing_line: 0, no_budget_required: 0 });
    expect(b.byClass.missing_line.steps).toBe(34);
    expect(b.byYear.reduce((a, y) => a + y.knownFixed, 0)).toBe(18_470_000);
    expect([1, 2, 3, 4, 5, 6, 7].reduce((a, g) => a + budgetIn(q4, { goal: g }).knownFixed, 0)).toBe(18_470_000);
    expect(b.utilization.lines).toBeGreaterThan(0); expect(b.utilization.overspentLines).toBe(0);
    expect(budgetIn(q1).utilization.overspentLines).toBe(1); expect(b.utilization.zeroAllocatedLines).toBe(1);
    expect(budgetIn(by('2026-Q2')).utilization.ratio).toBeNull();
  });
  it('indicators: three levels, four states, no institutional attainment', () => {
    const s = kpiSummary(indicatorRows(q4));
    expect(s.byLevel).toEqual({ action: 21, step: 96, track: 13 });
    expect(s.byState).toEqual({ measured: 70, not_measured: 28, not_applicable: 9, no_result: 23 });
    expect(s.withInstitutionalTarget).toBe(0); expect(s.redefined).toBe(8); expect(s.withIllustrativeTarget).toBeGreaterThan(0); expect(s.withIllustrativeTarget).toBeLessThanOrEqual(20);
  });
  it('shows no Reporter name and no narrative text', () => {
    const text = JSON.stringify(all);
    expect(text).not.toMatch(/"(reporter\w*|narrative|narrativeText|stakeholders?|raci|owner|ownerText|fundingEntity|e-?mail)":/i);
  });
});

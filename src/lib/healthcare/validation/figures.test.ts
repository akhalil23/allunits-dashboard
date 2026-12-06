/**
 * Analytical validation on the demonstration dataset: internal consistency of every figure, and the export used by
 * the independent calculation. Assertions compare numbers only, so a failure can never print institutional text.
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { BUDGET_CLASSES, namedList, obligations, statusDistribution, STATUS_ORDER, summarize } from '../calc';
import { currentPublications } from '../contract/assemble';
import { demoDataset } from '../demo/dataset';
import { figuresOf } from './figures';

const d = demoDataset();
const present = d.state === 'ready';
const required = process.env.HC_REQUIRE_DATASET === '1';
const periods = d.state === 'ready' ? currentPublications(d.dataset.publications) : [];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('figure-by-figure consistency (demonstration dataset)', () => {
  it('the dataset is present when it is required', () => { if (required) expect(present).toBe(true); });
  it.skipIf(!present)('every status list holds exactly the count shown', () => {
    for (const env of periods) { const dist = statusDistribution(env); for (const s of STATUS_ORDER) expect(namedList(`status:${s}`, env, null)!.items.length).toBe(dist[s]); expect(sum(STATUS_ORDER.map((s) => dist[s]))).toBe(dist.total); }
  });
  it.skipIf(!present)('Goal figures add up to the plan figures where a sum is meaningful (counts and amounts, never percentages)', () => {
    for (const env of periods) {
      const all = summarize(env); const goals = env.body.goals.map((g) => summarize(env, { goal: g.code }));
      expect(sum(goals.map((g) => g.coverage.submission.n))).toBe(all.coverage.submission.n);
      expect(sum(goals.map((g) => g.coverage.submission.total))).toBe(all.coverage.submission.total);
      expect(sum(goals.map((g) => g.progress.counted))).toBe(all.progress.counted);
      expect(sum(goals.map((g) => g.progress.total))).toBe(all.progress.total);
      expect(sum(goals.map((g) => g.reportedAtRisk))).toBe(all.reportedAtRisk);
      expect(sum(goals.map((g) => g.blockerFlags))).toBe(all.blockerFlags);
      expect(sum(goals.map((g) => g.budget.knownFixed))).toBe(all.budget.knownFixed);
      expect(sum(goals.map((g) => g.budget.lines))).toBe(all.budget.lines);
      expect(sum(goals.map((g) => g.kpi.total))).toBe(all.kpi.total);
      expect(sum(all.budget.byYear.map((y) => y.knownFixed))).toBe(all.budget.knownFixed);
      expect(sum(BUDGET_CLASSES.map((c) => all.budget.byClass[c].lines))).toBe(all.budget.lines);
      expect(sum(Object.values(all.kpi.byState))).toBe(all.kpi.total);
    }
  });
  it.skipIf(!present)('the plan mean is the mean over Steps, not the mean of Goal means', () => {
    for (const env of periods) {
      const all = summarize(env); if (all.progress.mean === null) continue;
      const goals = env.body.goals.map((g) => summarize(env, { goal: g.code }).progress);
      const weighted = sum(goals.map((g) => (g.mean ?? 0) * g.counted)) / all.progress.counted;
      expect(Math.abs(weighted - all.progress.mean)).toBeLessThan(1e-9);
    }
  });
  it.skipIf(!present)('a missing value is never a zero: unreported obligations carry no progress and no status', () => {
    for (const env of periods) for (const i of obligations(env)) if (!i.update) expect(i.status).toBe('Not Reported');
    const narrative = periods.filter((p) => p.period.reportingMode === 'narrative-only');
    for (const env of narrative) { const s = summarize(env); expect(s.progress.mean).toBeNull(); expect(s.coverage.submission.n).toBe(0); expect(s.kpi.byState.measured).toBe(0); expect(s.budget.knownFixed).toBeGreaterThan(0); }
  });
  it.skipIf(!present)('exports the figures for the independent calculation (numbers only)', () => {
    const figures = figuresOf(periods); expect(Object.keys(figures).length).toBe(periods.length);
    const outFile = process.env.HC_FIGURES_OUT;
    if (outFile) { mkdirSync(dirname(outFile), { recursive: true }); writeFileSync(outFile, JSON.stringify(figures, null, 1)); }
  });
});

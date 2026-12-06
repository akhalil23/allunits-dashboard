/**
 * TEST-ONLY fixture. Invented, tiny, and loadable by tests only (the import-boundary test refuses any other
 * importer). Every name begins with "TEST-ONLY" so it can never be mistaken for the institutional plan.
 */
import { sha256Hex } from '../contract/sha256';
import { countStructure } from '../demo/institutional/load';
import type { SyntheticLayer, SyntheticPublication } from '../demo/synthetic/types';

const Q = ['2026-Q2', '2026-Q3', '2026-Q4', '2027-Q1'];
const reporter = (primary: boolean) => ({ '2026-Q3': { primary, backup: false }, '2026-Q4': { primary, backup: false } });
const ind = (id: string, level: string, versions = 1) => ({
  id, level, label: `TEST-ONLY indicator ${id}`, originalWording: `TEST-ONLY wording ${id}`, needsReview: true, isMeasurable: true, currentVersion: versions,
  type: null, targetCondition: null, targetValue: null, targetUnit: null, targetPeriod: null, baselineValue: null, measurementFrequency: null,
  versions: Array.from({ length: versions }, (_, n) => ({ versionId: `${id}-v${n + 1}`, versionNumber: n + 1, label: null, wording: `TEST-ONLY wording ${id} v${n + 1}`, effectiveFrom: n === 0 ? null : '2026-Q4', reason: n === 0 ? null : 'TEST-ONLY redefinition' })),
});
const line = (id: string, requirementType: string, amount: number | null, planYear = 1, min: number | null = null, max: number | null = null) => ({
  id, planYear, requirementType, amount, amountMin: min, amountMax: max, planned: amount, allocated: null, utilized: null, currency: 'USD', originalText: 'TEST-ONLY cell', needsReview: false,
});
const item = (id: string, leaf: boolean, priority: number | null, budget: unknown[], indicators: unknown[] = [], primary = false) => ({
  id, code: id, title: `TEST-ONLY ${id}`, priority, initialPriority: priority, origin: 'test', obligation: { leafModel: leaf, stepAndTrackModel: true },
  namedReporter: reporter(primary), historicalNarrativeQuarters: id === 'S1' ? ['2026-Q2', '2026-Q3'] : [], indicators, budgetState: budget.length ? 'recorded' : 'no_line_recorded', budget,
});
const track = (id: string, budget: unknown[] = [], indicators: unknown[] = []) => ({ ...item(id, true, null, budget, indicators), description: null });
const step = (id: string, priority: number | null, budget: unknown[], tracks: unknown[] = [], indicators: unknown[] = [], source = 'direct', primary = false) => ({
  ...item(id, tracks.length === 0, priority, budget, indicators, primary), intent: 'TEST-ONLY intent', progressSource: source, tracks,
});

export function testOnlyExport(): Record<string, unknown> {
  const goals = [
    { id: 'G1', code: 1, title: 'TEST-ONLY Goal 1', champion: 'TEST-ONLY Champion', actions: [
      { id: 'A11', code: '1.1', title: 'TEST-ONLY Action 1.1', spoc: 'TEST-ONLY SPOC', order: 1, indicators: [ind('I-A11', 'action')], steps: [
        step('S1', 1, [line('L1', 'fixed_amount', 100), line('L2', 'fixed_amount', 0, 2)], [], [ind('I-S1', 'step', 2)], 'direct', true),
        step('S2', 2, [line('L3', 'tbd', null)]),
        step('S3', 2, [], [track('TA', [line('L4', 'fixed_amount', 50)], [ind('I-TA', 'track')]), track('TB'), track('TC')]),
      ] },
      { id: 'A12', code: '1.2', title: 'TEST-ONLY Action 1.2', spoc: 'TEST-ONLY SPOC', order: 2, indicators: [], steps: [
        step('S4', null, []),
        step('S5', 1, [line('L5', 'estimated_range', null, 1, 10, 30), line('L6', 'no_budget', null, 2)], [track('TD'), track('TE')], [], 'derived'),
      ] },
    ] },
    { id: 'G2', code: 2, title: 'TEST-ONLY Goal 2', champion: 'TEST-ONLY Champion', actions: [
      { id: 'A21', code: '2.1', title: 'TEST-ONLY Action 2.1', spoc: 'TEST-ONLY SPOC', order: 1, indicators: [], steps: [step('S6', 3, [line('L7', 'fixed_amount', 200)])] },
    ] },
  ];
  const data = {
    reportingPeriods: Q.map((key, n) => ({ id: `P${n}`, key, label: `Q${key.slice(-1)} ${key.slice(0, 4)}`, year: Number(key.slice(0, 4)), quarter: Number(key.slice(-1)), state: n < 1 ? 'closed' : 'open', order: n + 1, historicalNarrativeRecords: n < 2 ? 1 : 0, historicalNarrativeOnActiveItems: n < 2 ? 1 : 0 })),
    goals, priorityChanges: [],
  };
  const c = countStructure(goals as never);
  return {
    exportType: 'healthcare-institutional-structure', exportVersion: 1, source: 'reporting-studio', dataClass: 'institutional',
    structureAsOf: '2026-12-01T00:00:00Z', baseline: 'TEST-ONLY baseline',
    declaredCounts: { goals: c.goals, actions: c.actions, activeSteps: c.steps, activeTracks: c.tracks, indicators: c.indicators, indicatorVersions: c.indicatorVersions, budgetLines: c.budgetLines, obligationsLeafModel: c.leafObligations, obligationsStepAndTrackModel: c.stepAndTrackItems, knownFixedPlannedUSD: c.knownFixedPlanned, reportingPeriods: Q.length },
    checksum: { method: 'sha-256', value: sha256Hex(JSON.stringify(data)) },
    data,
  };
}

const at = '2026-12-20T12:00:00Z';
const up = (status: string, progressPct: number | null, blocker: null | { raisedInPeriod: string } = null) => ({
  status, progressPct, nextMilestone: null, milestonePeriod: null, submittedAt: at,
  blocker: blocker ? { category: 'Budget / Funding', otherLabel: null, details: 'TEST-ONLY blocker', raisedInPeriod: blocker.raisedInPeriod } : null,
});
const pub = (periodKey: string, version: number, rest: Partial<SyntheticPublication>): SyntheticPublication => ({
  periodKey, version, publishedAt: '2027-01-10T09:00:00Z', publishedBy: 'TEST-ONLY', reissueReason: version > 1 ? 'TEST-ONLY correction' : null,
  itemUpdates: {}, actionUpdates: {}, indicatorResults: {}, budgetExecution: {}, priorityChanges: [], ...rest,
});

/** Hand-written results with known answers (see calc.test.ts). */
export function testOnlyLayer(structureChecksum: string): SyntheticLayer {
  return {
    layerType: 'healthcare-synthetic-scenario', layerVersion: 1, dataClass: 'synthetic',
    scenario: { name: 'TEST-ONLY scenario', generatedAt: '2026-12-01T00:00:00Z', seed: 1 }, structureChecksum,
    illustrativeTargets: { 'I-S1': { condition: 'at_least', value: 25, unit: '%' } },
    publications: [
      pub('2026-Q3', 1, {
        itemUpdates: { S1: up('In Progress', 30), TB: up('In Progress', 70), S4: up('Blocked', null, { raisedInPeriod: '2026-Q3' }), S6: up('On Track', 45) } as never,
        indicatorResults: { 'I-S1': { state: 'measured', value: 20, milestoneState: 'In progress' } },
      }),
      pub('2026-Q4', 1, {
        itemUpdates: {
          S1: up('In Progress', 40), TA: up('On Track', 60), TB: up('Completed', 100), S4: up('Blocked', null, { raisedInPeriod: '2026-Q3' }),
          TD: up('In Progress', 20), S6: up('At Risk', 50, { raisedInPeriod: '2026-Q4' }),
        } as never,
        actionUpdates: { A11: { format: 'brief', status: 'On Track', progressPct: 55, challenges: null, submittedAt: at } },
        indicatorResults: { 'I-S1': { state: 'measured', value: 30, milestoneState: 'Achieved' }, 'I-A11': { state: 'not_applicable', value: null, milestoneState: null } },
        budgetExecution: { L1: { allocated: 80, utilized: 40 }, L4: { allocated: 50, utilized: 60 }, L7: { allocated: 0, utilized: 0 } },
      }),
    ],
  };
}

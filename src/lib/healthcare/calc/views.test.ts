/** Lists, summaries and series behind the screens (TEST-ONLY fixture with hand-known answers). */
import { describe, expect, it } from 'vitest';
import { assembleDataset, currentPublications } from '../contract/assemble';
import type { PeriodEnvelope } from '../contract/types';
import { loadInstitutionalStructure } from '../demo/institutional/load';
import { testOnlyExport, testOnlyLayer } from '../testing/fixture';
import {
  achievementSummary, actionRows, blockerAging, blockerMatrix, coverage, executionLines, findIndicator, findItem, indicatorRows, itemHistory, kpiReadiness, milestonesByPeriod,
  namedList, periodSeries, statusDistribution, summarize, withoutStatus,
} from './index';

const loaded = loadInstitutionalStructure(testOnlyExport());
if (!loaded.ok) throw new Error('TEST-ONLY fixture refused');
const assembled = assembleDataset(loaded.structure, testOnlyLayer(loaded.structure.checksum));
if (!assembled.ok) throw new Error('TEST-ONLY dataset refused');
const periods = currentPublications(assembled.dataset.publications);
const by = (k: string) => periods.find((p) => p.period.key === k) as PeriodEnvelope;
const q3 = by('2026-Q3'), q4 = by('2026-Q4');
const codes = (key: string, scope = {}) => namedList(key, q4, q3, scope)!.items.map((i) => i.code).sort();

describe('records behind a figure', () => {
  it('every status list has exactly the count shown in the distribution', () => {
    const d = statusDistribution(q4);
    for (const s of Object.keys(d).filter((k) => k !== 'total')) expect(namedList(`status:${s}`, q4, q3)!.items.length).toBe(d[s as 'Blocked']);
  });
  it('lists obligations without an update, and parent Steps apart', () => {
    expect(codes('unreported')).toEqual(['S2', 'TC', 'TE']);
    expect(codes('parents-unreported')).toEqual(['S3', 'S5']);
    expect(codes('unreported').length).toBe(coverage(q4).submission.total - coverage(q4).submission.n);
  });
  it('lists blocker flags apart from the Blocked status, with how long each has stood', () => {
    expect(codes('status:Blocked')).toEqual(['S4']);
    expect(codes('blockers')).toEqual(['S4', 'S6']);
    const l = namedList('blockers', q4, q3)!; const s4 = l.items.find((i) => i.code === 'S4')!;
    expect(l.reasons[s4.id]).toContain('standing 2 quarter');
    expect(blockerAging(q4)).toEqual([{ category: 'Budget / Funding', standing: [1, 1, 0], total: 2 }]);
    expect(blockerMatrix(q4).map((m) => m.total)).toEqual([1, 1]);
  });
  it('gives each attention signal its reason', () => {
    const l = namedList('attention', q4, q3)!;
    expect(l.items.map((i) => i.code)).toEqual(expect.arrayContaining(['S4', 'S6', 'S2']));
    for (const i of l.items) expect(l.reasons[i.id].length).toBeGreaterThan(0);
  });
  it('lists Steps by budget classification; a Track line counts under its Step; no line is not a zero', () => {
    expect(codes('budget:missing_line')).toEqual(['S4']);
    expect(codes('budget:tbd')).toEqual(['S2']);
    expect(codes('budget:genuine_zero')).toEqual(['S1']);
    expect(codes('budget:fixed_positive')).toEqual(['S1', 'S3', 'S6']);
  });
  it('lists what changed, and nothing without a previous quarter', () => {
    expect(codes('changed:completed')).toEqual(['TB']);
    expect(namedList('changed:completed', q4, null)).toBeNull();
  });
  it('the status filter never narrows a named list or a total', () => {
    expect(codes('unreported', { status: 'Blocked' })).toEqual(['S2', 'TC', 'TE']);
    expect(withoutStatus({ goal: 1, status: 'Blocked' })).toEqual({ goal: 1, status: undefined });
  });
  it('refuses an unknown list name', () => { expect(namedList('nonsense', q4, q3)).toBeNull(); expect(namedList('status:Late', q4, q3)).toBeNull(); });
});

describe('summaries and series', () => {
  it('summarises a scope from the same functions as the single figures', () => {
    const s = summarize(q4);
    expect([s.actions, s.steps, s.tracks]).toEqual([3, 6, 5]);
    expect(s.coverage.submission).toEqual({ n: 6, total: 9 });
    expect([s.blockedStatus, s.blockerFlags, s.reportedAtRisk]).toEqual([1, 2, 1]);
    expect(summarize(q4, { goal: 2 }).steps).toBe(1);
  });
  it('shows each Action with its own roll-up, its own budget and the SPOC value beside', () => {
    const a = actionRows(q4).find((r) => r.action.code === '1.1')!;
    expect(a.progress).toEqual({ mean: 40, counted: 1, total: 3 });
    expect(a.spocProgress).toBe(55);
    expect(a.budget.knownFixed).toBe(150);
    expect(actionRows(q4).find((r) => r.action.code === '1.2')!.spocProgress).toBeNull();
  });
  it('gives one point per quarter and no structured figure in a narrative-only quarter', () => {
    const series = periodSeries(periods);
    expect(series.map((p) => p.key)).toEqual(periods.map((p) => p.period.key));
    const n = series.find((p) => !p.structured);
    if (n) { expect(n.progress.mean).toBeNull(); expect(n.submission.n).toBe(0); }
    expect(series.find((p) => p.key === '2026-Q4')!.submission).toEqual({ n: 6, total: 9 });
  });
  it('follows an item across quarters without carrying a value forward', () => {
    const s2 = findItem(q4, 'S2')!; const h = itemHistory(periods, s2.id);
    expect(h.every((x) => x.progressPct === null && x.status === 'Not Reported')).toBe(true);
    expect(itemHistory(periods, 'TB').filter((x) => x.structured).map((x) => x.progressPct)).toEqual([70, 100]);
  });
  it('reads indicator readiness and execution lines from the records', () => {
    const rows = indicatorRows(q4);
    expect(kpiReadiness(rows)).toMatchObject({ total: 3, withWording: 3, structuredTarget: 0, redefined: 1 });
    expect(achievementSummary(rows)).toEqual({ targets: 1, met: 1, partial: 0, notMet: 0, noMeasuredValue: 0 });
    expect(findIndicator(q4, 'I-S1')!.ownerCode).toBe('S1');
    expect(executionLines(q4).map((x) => x.line.id).sort()).toEqual(['L1', 'L4', 'L7']);
    expect(milestonesByPeriod(q4)).toEqual([]);
  });
});

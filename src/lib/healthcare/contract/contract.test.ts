import { describe, expect, it } from 'vitest';
import { loadInstitutionalStructure } from '../demo/institutional/load';
import { generateScenario, scale } from '../demo/synthetic/generate';
import { testOnlyExport, testOnlyLayer } from '../testing/fixture';
import { assembleDataset, bodyChecksum, currentPublications } from './assemble';
import { sha256Hex } from './sha256';
import type { PeriodEnvelope } from './types';
import { validatePeriod } from './validate';

const loaded = loadInstitutionalStructure(testOnlyExport());
if (!loaded.ok) throw new Error(loaded.problems.join('; '));
const structure = loaded.structure;
const assembled = assembleDataset(structure, testOnlyLayer(structure.checksum));
if (!assembled.ok) throw new Error(assembled.problems.join('; '));
const q4 = assembled.dataset.publications.find((p) => p.period.key === '2026-Q4')!;
/** A changed copy with its checksum recomputed, so only the intended fault is present. */
const broken = (change: (e: PeriodEnvelope) => void, resign = true): string[] => {
  const e = JSON.parse(JSON.stringify(q4)) as PeriodEnvelope; change(e);
  if (resign) e.checksum.value = bodyChecksum(e.body);
  return validatePeriod(e);
};
const s1 = (e: PeriodEnvelope) => e.body.goals[0].actions[0].steps[0];

describe('SHA-256 helper', () => {
  it('matches published test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('é'.repeat(200))).toHaveLength(64);
  });
});

describe('institutional loader', () => {
  it('refuses a file whose content, counts or exclusions do not hold', () => {
    const tampered = testOnlyExport() as any; tampered.data.goals[0].title = 'TEST-ONLY changed';
    expect(loadInstitutionalStructure(tampered)).toMatchObject({ ok: false });
    const counts = testOnlyExport() as any; counts.declaredCounts.activeSteps = 99;
    expect((loadInstitutionalStructure(counts) as any).problems.join()).toContain('active steps');
    const named = testOnlyExport() as any; named.data.goals[0].actions[0].steps[0].reporterName = 'TEST-ONLY person'; named.checksum.value = sha256Hex(JSON.stringify(named.data));
    expect((loadInstitutionalStructure(named) as any).problems.join()).toContain('excluded fields');
    expect(loadInstitutionalStructure(null)).toMatchObject({ ok: false });
  });
});

describe('Contract 2 validator: the whole payload is refused on any failure', () => {
  it('accepts every assembled period', () => { for (const p of assembled.dataset.publications) expect(validatePeriod(p)).toEqual([]); });
  const cases: [string, (e: PeriodEnvelope) => void, string][] = [
    ['unknown contract version', (e) => { (e as any).contractVersion = 1; }, 'unknown contract version'],
    ['state other than published', (e) => { (e.publication as any).state = 'draft'; }, 'not published'],
    ['missing version', (e) => { (e.publication as any).version = 0; }, 'version'],
    ['missing publication time', (e) => { e.publication.publishedAt = ''; }, 'publication time'],
    ['re-issue without a reason', (e) => { e.publication.version = 2; e.publication.idempotencyKey = '2026-Q4#v2'; }, 're-issue reason'],
    ['wrong idempotency key', (e) => { e.publication.idempotencyKey = 'x'; }, 'idempotency'],
    ['demonstration data presented as the Studio', (e) => { e.source = 'reporting-studio'; }, 'do not agree'],
    ['official data from a synthetic source', (e) => { e.dataClass = 'official'; }, 'do not agree'],
    ['demonstration period presented as structured', (e) => { e.period.reportingMode = 'structured'; }, 'structured reporting'],
    ['duplicate identifier', (e) => { e.body.goals[0].actions[0].steps.push(JSON.parse(JSON.stringify(s1(e)))); }, 'duplicate identifier'],
    ['status outside the seven', (e) => { (s1(e).update as any).status = 'Delayed'; }, 'outside the seven'],
    ['progress outside 0–100', (e) => { s1(e).update!.progressPct = 140; }, 'outside 0–100'],
    ['Completed without 100', (e) => { s1(e).update!.status = 'Completed'; }, 'Completed without 100'],
    ['Not Started without 0', (e) => { s1(e).update!.status = 'Not Started'; }, 'Not Started without 0'],
    ['In Progress without a value', (e) => { s1(e).update!.progressPct = null; }, 'In Progress without'],
    ['Blocked without a blocker', (e) => { s1(e).update!.status = 'Blocked'; }, 'Blocked without a blocker'],
    ['blocker without details', (e) => { s1(e).update!.blocker = { category: 'Other', otherLabel: null, details: '', raisedInPeriod: '2026-Q4' }; }, 'category and details'],
    ['blocker raised later than the period', (e) => { s1(e).update!.blocker = { category: 'Other', otherLabel: null, details: 'TEST-ONLY', raisedInPeriod: '2027-Q3' }; }, 'later period'],
    ['requirement type outside the four', (e) => { (s1(e).budget[0] as any).requirementType = 'grant'; }, 'outside the four'],
    ['fixed without an amount', (e) => { s1(e).budget[0].amount = null; }, 'fixed without an amount'],
    ['range without both bounds', (e) => { e.body.goals[0].actions[1].steps[1].budget[0].amountMax = null; }, 'range without both bounds'],
    ['to be determined carrying an amount', (e) => { e.body.goals[0].actions[0].steps[1].budget[0].amount = 5; }, 'carrying an amount'],
    ['result under a foreign version', (e) => { s1(e).indicators[0].result!.versionId = 'other'; }, 'does not belong'],
    ['value on a result that was not measured', (e) => { e.body.goals[0].actions[0].indicators[0].result!.value = 3; }, 'not measured'],
    ['record without data class', (e) => { delete (s1(e) as any).prov; }, 'data class or provenance missing'],
    ['synthetic record without scenario and date', (e) => { delete s1(e).update!.prov.scenario; }, 'scenario name'],
    ['synthetic value in an institutional record', (e) => { s1(e).prov = { ...s1(e).update!.prov }; }, 'expected institutional'],
    ['items sent differ from counts declared', (e) => { e.completeness.steps = 7; }, 'completeness'],
    ['obligation not matching Tracks', (e) => { s1(e).obligation.leafModel = false; }, 'leaf obligation'],
    ['budget state hiding a missing line', (e) => { e.body.goals[0].actions[1].steps[0].budgetState = 'recorded'; }, 'budget state'],
  ];
  for (const [name, change, expected] of cases) it(`refuses: ${name}`, () => expect(broken(change).join(' | ')).toContain(expected));
  it('refuses a payload changed after its checksum was taken', () => expect(broken((e) => { s1(e).update!.progressPct = 41; }, false)).toContain('checksum does not match the payload'));
  it('refuses structured results in a narrative-only quarter', () => {
    const e = JSON.parse(JSON.stringify(q4)) as PeriodEnvelope; e.period.reportingMode = 'narrative-only';
    expect(validatePeriod(e).some((m) => m.includes('narrative-only'))).toBe(true);
  });
  it('refuses synthetic content in an official payload', () => {
    const e = JSON.parse(JSON.stringify(q4)) as PeriodEnvelope; e.dataClass = 'official'; e.source = 'reporting-studio'; e.period.reportingMode = 'structured';
    const m = validatePeriod(e).join(' | ');
    expect(m).toContain('synthetic record in an official payload'); expect(m).toContain('illustrative target in an official payload'); expect(m).toContain('illustrative execution in an official payload');
  });
  it('does not refuse what the contract allows', () => {
    expect(broken((e) => { e.body.goals[1].actions[0].steps[0].update!.progressPct = null; })).toEqual([]); // At Risk without a value
    expect(broken((e) => { e.body.goals[1].actions[0].steps[0].budget = []; e.body.goals[1].actions[0].steps[0].budgetState = 'no_line_recorded'; e.completeness.budgetLines--; })).toEqual([]);
  });
});

describe('assembler: the only join between the two layers', () => {
  it('keeps institutional and synthetic values in separate, classed records', () => {
    const s = s1(q4);
    expect(s.prov.dataClass).toBe('institutional'); expect(s.update!.prov).toMatchObject({ dataClass: 'synthetic', scenario: 'TEST-ONLY scenario' });
    expect(s.budget[0].prov.dataClass).toBe('institutional'); expect(s.budget[0].allocated).toBeNull(); expect(s.budget[0].execution).toMatchObject({ allocated: 80, prov: { dataClass: 'synthetic' } });
    expect(s.indicators[0].targetValue).toBeNull(); expect(s.indicators[0].illustrativeTarget!.prov.dataClass).toBe('synthetic');
  });
  it('uses the indicator version in force in each quarter', () => {
    const v = (k: string) => s1(assembled.dataset.publications.find((p) => p.period.key === k)!).indicators[0].versionNumber;
    expect([v('2026-Q3'), v('2026-Q4')]).toEqual([1, 2]);
  });
  it('treats an assignment flag that is not in the structure as unknown', () => {
    const later = testOnlyLayer(structure.checksum); later.publications.push({ ...later.publications[1], periodKey: '2027-Q1', budgetExecution: {}, indicatorResults: {} });
    const r = assembleDataset(structure, later); if (!r.ok) throw new Error(r.problems.join());
    expect(s1(r.dataset.publications.find((p) => p.period.key === '2027-Q1')!).assignment).toEqual({ primary: null, backup: null });
    expect(s1(q4).assignment).toEqual({ primary: true, backup: false });
  });
  it('marks quarters before the scenario as narrative-only, with no update', () => {
    const q2 = assembled.dataset.publications[0];
    expect(q2.period).toMatchObject({ key: '2026-Q2', reportingMode: 'narrative-only' }); expect(q2.completeness.itemUpdates).toBe(0);
  });
  it('refuses the whole dataset when one record points at nothing or one period is invalid', () => {
    const orphan = testOnlyLayer(structure.checksum); (orphan.publications[1].itemUpdates as any).GHOST = orphan.publications[1].itemUpdates.S1;
    expect(assembleDataset(structure, orphan)).toMatchObject({ ok: false });
    const bad = testOnlyLayer(structure.checksum); bad.publications[1].itemUpdates.S1.progressPct = 300;
    expect(assembleDataset(structure, bad)).toMatchObject({ ok: false });
    expect(assembleDataset(structure, testOnlyLayer('another-structure'))).toMatchObject({ ok: false });
    const twice = testOnlyLayer(structure.checksum); twice.publications.push(twice.publications[1]);
    expect(assembleDataset(structure, twice)).toMatchObject({ ok: false });
  });
  it('keeps a replaced version but never shows it as current', () => {
    const layer = testOnlyLayer(structure.checksum); layer.publications.push({ ...layer.publications[1], version: 2, reissueReason: 'TEST-ONLY correction' });
    const r = assembleDataset(structure, layer); if (!r.ok) throw new Error(r.problems.join());
    expect(r.dataset.publications.filter((p) => p.period.key === '2026-Q4').map((p) => p.publication.version)).toEqual([1, 2]);
    expect(currentPublications(r.dataset.publications).find((p) => p.period.key === '2026-Q4')!.publication.version).toBe(2);
  });
});

describe('scenario generator (rules only)', () => {
  it('scales a mix to a whole total', () => { expect(scale([3, 5, 2], 10)).toEqual([3, 5, 2]); expect(scale([1, 1, 1], 5).reduce((a, b) => a + b)).toBe(5); expect(scale([0, 0], 4)).toEqual([0, 0]); });
  it('is deterministic and produces only valid periods on a TEST-ONLY structure', () => {
    const a = generateScenario(structure, '2026-12-01T00:00:00Z'); const b = generateScenario(structure, '2026-12-01T00:00:00Z');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const r = assembleDataset(structure, a);
    expect(r).toMatchObject({ ok: true });
    expect(r.dataset.publications.map((p) => p.publication.idempotencyKey)).toEqual(['2026-Q2#v1', '2026-Q3#v1', '2026-Q3#v2', '2026-Q4#v1', '2027-Q1#v1']);
  });
  it('writes no institutional text: every generated wording says it is illustrative', () => {
    const text = JSON.stringify(generateScenario(structure, '2026-12-01T00:00:00Z'));
    expect(text).not.toContain('TEST-ONLY');
    for (const m of text.matchAll(/"(details|nextMilestone|challenges|reason|reissueReason|publishedBy)":"([^"]+)"/g)) expect(m[2]).toMatch(/Illustrative/);
  });
});

import { describe, expect, it } from 'vitest';
import { assembleDataset, currentPublications } from '../contract/assemble';
import { loadInstitutionalStructure } from '../demo/institutional/load';
import { testOnlyExport, testOnlyLayer } from '../testing/fixture';
import { ADVISOR_LABEL, answer, suggestedQuestions, type AdvisorView } from './engine';

const loaded = loadInstitutionalStructure(testOnlyExport());
if (!loaded.ok) throw new Error('TEST-ONLY fixture refused');
const assembled = assembleDataset(loaded.structure, testOnlyLayer(loaded.structure.checksum));
if (!assembled.ok) throw new Error('TEST-ONLY dataset refused');
const periods = currentPublications(assembled.dataset.publications);
const at = (k: string): AdvisorView => { const i = periods.findIndex((p) => p.period.key === k); return { env: periods[i], previous: i > 0 ? periods[i - 1] : null, scope: {}, model: 'leaf' }; };
const q4 = at('2026-Q4');
const QUESTIONS = ['What is the reported progress?', 'How complete is reporting?', 'Which blockers?', 'What changed since last quarter?', 'Summarise the budget', 'How many indicators were measured?', 'What can you do?', 'Tell me about step S1', 'Why is Goal 1 behind?', 'What is the expected progress?', 'xyzzy', 'How is progress calculated?', 'Is this real data?'];

describe('local demonstration Advisor', () => {
  it('labels every answer as synthetic demonstration data', () => {
    for (const q of [...QUESTIONS, ...suggestedQuestions(q4)]) expect(answer(q, q4).text.includes(ADVISOR_LABEL)).toBe(true);
    expect(answer('progress', { env: null, previous: null, scope: {}, model: 'leaf' }).text.includes(ADVISOR_LABEL)).toBe(true);
  });
  it('reads progress and coverage from the calculation module', () => {
    const p = answer('What is the reported progress?', q4);
    expect(p.topic).toBe('progress'); expect(p.text).toContain('3 of 6 Steps');
    const c = answer('How complete is reporting?', q4);
    expect(c.topic).toBe('coverage'); expect(c.text).toContain('6 of 9');
  });
  it('narrows to the Goal or Action named in the question', () => {
    expect(answer('progress of goal 2', q4).text).toContain('Goal 2');
    expect(answer('progress of action 1.2', q4).text).toContain('Action 1.2');
    expect(answer('progress of goal 9', q4).text).toContain('whole plan');
  });
  it('keeps the four signal counts apart', () => {
    const a = answer('Which blockers have stood the longest?', q4);
    expect(a.topic).toBe('signals'); expect(a.text).toContain('never added together'); expect(a.text).toContain('Blocker flags: **2**');
  });
  it('states attainment only against illustrative targets', () => {
    const a = answer('How many indicators met their target?', q4);
    expect(a.topic).toBe('kpi'); expect(a.text).toContain('Institutional attainment is therefore not calculated'); expect(a.text).toContain('1 of 1 met');
  });
  it('refuses disabled methods, interpretation and unknown topics, and says what it is', () => {
    expect(answer('What is the expected progress?', q4).topic).toBe('disabled');
    expect(answer('Is anything overdue?', q4).topic).toBe('disabled');
    expect(answer('Why did it happen and what do you recommend?', q4).topic).toBe('beyond');
    expect(answer('Why is Goal 2 behind and what should we do?', q4).topic).toBe('beyond');
    expect(answer('Will step S1 finish next quarter? Predict it.', q4).topic).toBe('beyond');
    const u = answer('xyzzy', q4); expect(u.topic).toBe('unknown'); expect(u.text).toContain('not an AI model');
    expect(answer('What can you answer, and what can you not?', q4).text).toContain('calls no external service');
  });
  it('says so when there is nothing to compare with or nothing was reported', () => {
    expect(answer('what changed', at('2026-Q3')).text).toContain('nothing to compare with');
    expect(answer('how complete is reporting', at('2026-Q2')).text).toContain('narrative-only');
  });
  it('is deterministic', () => { for (const q of QUESTIONS) expect(answer(q, q4)).toEqual(answer(q, q4)); });
});

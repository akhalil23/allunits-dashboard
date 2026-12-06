/**
 * The local demonstration Advisor against the figures the screens show, on the demonstration dataset.
 * Skipped when the data files are absent. Assertions compare booleans and numbers only, so a failure
 * never prints an answer (answers about one Step carry its institutional title).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { achievementSummary, allItems, budgetIn, indicatorRows, signals, summarize, whatChanged, CHANGE_KINDS, CHANGE_LABEL, type Scope } from '../calc';
import { currentPublications } from '../contract/assemble';
import { buildDemoDataset } from '../demo/dataset';
import { fmtPct, fmtUSD } from '../status';
import { ADVISOR_LABEL, ADVISOR_LIMITS, answer, suggestedQuestions, type AdvisorView } from './engine';

const dir = resolve(__dirname, '../demo/data');
const paths = [resolve(dir, 'institutional-structure.json'), resolve(dir, 'synthetic-scenario.json')];
const present = paths.every((p) => existsSync(p));

describe.skipIf(!present)('local demonstration Advisor on the demonstration dataset', () => {
  const [structureFile, layerFile] = present ? paths.map((p) => JSON.parse(readFileSync(p, 'utf8'))) : [null, null];
  const built = buildDemoDataset(structureFile, layerFile);
  if (built.state !== 'ready') { it('assembles', () => expect(built.state).toBe('ready')); return; }
  const periods = currentPublications(built.dataset.publications);
  const SCOPES: Scope[] = [{}, { goal: 3 }, { goal: 4, action: '4.1' }, { goal: 6 }];
  const has = (text: string, part: string) => text.includes(part);
  const views: { label: string; v: AdvisorView }[] = [];
  periods.forEach((env, i) => SCOPES.forEach((scope) => views.push({ label: `${env.period.key} ${JSON.stringify(scope)}`, v: { env, previous: i > 0 ? periods[i - 1] : null, scope, model: 'leaf' } })));
  const structured = views.filter((x) => x.v.env!.period.reportingMode !== 'narrative-only');

  it('covers five quarters in four scopes', () => { expect(views).toHaveLength(20); expect(structured).toHaveLength(12); });

  it('labels every answer synthetic, in every quarter and scope', () => {
    let unlabelled = 0;
    for (const { v } of views) for (const q of [...suggestedQuestions(v), 'Tell me about 3.2.5', 'What is the expected progress?', 'Why is it late?', 'asdf']) if (!answer(q, v).text.startsWith(`**${ADVISOR_LABEL}**`)) unlabelled++;
    expect(unlabelled).toBe(0);
  });

  it('progress, coverage and signals equal the figures on screen', () => {
    const wrong: string[] = [];
    for (const { label, v } of structured) {
      const s = summarize(v.env!, v.scope, v.model); const sg = signals(v.env!, v.previous, v.scope, v.model);
      const p = answer('What is the reported progress?', v).text;
      if (!has(p, `Reported progress: **${fmtPct(s.progress.mean, 1)}**, from ${s.progress.counted} of ${s.progress.total} Steps`)) wrong.push(`${label} progress`);
      const c = answer('How complete is reporting this quarter?', v).text;
      if (!has(c, `**${s.coverage.submission.n} of ${s.coverage.submission.total}** obligations`) || !has(c, `**${s.coverage.spoc.n} of ${s.coverage.spoc.total}** Actions`)
        || !has(c, `${s.coverage.assignment.yes} with a named Reporter, ${s.coverage.assignment.no} without, ${s.coverage.assignment.unknown} not known`) || !has(c, 'not a funnel')) wrong.push(`${label} coverage`);
      const b = answer('Which blockers have stood the longest?', v).text;
      if (!has(b, `Reported At Risk: **${sg.reportedAtRisk}**`) || !has(b, `Blocked status: **${sg.blockedStatus}**`) || !has(b, `Blocker flags: **${sg.blockerFlags}**`)
        || !has(b, `Derived attention signals: **${sg.attention.length}**`) || !has(b, 'never added together')) wrong.push(`${label} signals`);
    }
    expect(wrong).toEqual([]);
  });

  it('budget and indicators equal the figures on screen, with attainment only against illustrative targets', () => {
    const wrong: string[] = [];
    for (const { label, v } of structured) {
      const b = budgetIn(v.env!, v.scope); const rows = indicatorRows(v.env!, v.scope); const ach = achievementSummary(rows); const s = summarize(v.env!, v.scope, v.model);
      const bt = answer('Summarise the planned budget.', v).text;
      if (!has(bt, `**Known Fixed Planned Budget: ${fmtUSD(b.knownFixed)}**`) || !has(bt, `(${b.lines} lines recorded in all)`) || !has(bt, 'not expenditure')) wrong.push(`${label} budget`);
      const kt = answer('How many indicators were measured?', v).text;
      if (!has(kt, `**${s.kpi.total} indicators**`) || !has(kt, `Measured: **${s.kpi.byState.measured}**`) || !has(kt, `No Result: **${s.kpi.byState.no_result}**`)
        || !has(kt, `${ach.met} of ${ach.targets} met, ${ach.partial} partially met`) || !has(kt, `${ach.notMet} not met, ${ach.noMeasuredValue} without a measured value`)
        || !has(kt, 'Institutional attainment is therefore not calculated')) wrong.push(`${label} indicators`);
      if (ach.met + ach.partial + ach.notMet + ach.noMeasuredValue !== ach.targets) wrong.push(`${label} attainment bands do not add up`);
    }
    expect(wrong).toEqual([]);
  });

  it('what changed equals the item-by-item comparison, and the first structured quarter has nothing to compare with', () => {
    const wrong: string[] = [];
    for (const { label, v } of structured) {
      const t = answer('What changed since the previous quarter?', v).text;
      const prev = v.previous && v.previous.period.reportingMode !== 'narrative-only' ? v.previous : null;
      if (!prev) { if (!has(t, 'nothing to compare with')) wrong.push(`${label} first quarter`); continue; }
      const c = whatChanged(prev, v.env!, v.scope, v.model);
      for (const k of CHANGE_KINDS) if (!has(t, `${CHANGE_LABEL[k]}: **${c[k].length}**`)) wrong.push(`${label} ${k}`);
    }
    expect(wrong).toEqual([]);
  });

  it('a Step or Track is read from its own record, and silence is stated, never filled in', () => {
    let wrong = 0; let silent = 0;
    for (const { v } of structured.filter((x) => x.v.scope.goal === undefined)) for (const item of allItems(v.env!)) {
      const t = answer(`Tell me about ${item.code}.`, v).text;
      if (!has(t, `**${item.kind === 'track' ? 'Track' : 'Step'} ${item.code}**`)) wrong++;
      if (item.update) { if (!has(t, `Reported status: **${item.update.status}** · reported progress: **${fmtPct(item.update.progressPct)}**`)) wrong++; }
      else { silent++; if (!has(t, '**Not Reported**') || !has(t, 'Nothing is carried forward')) wrong++; }
    }
    expect(wrong).toBe(0); expect(silent).toBeGreaterThan(0);
  });

  it('narrative-only quarters give no structured figure', () => {
    for (const { v } of views.filter((x) => x.v.env!.period.reportingMode === 'narrative-only' && x.v.scope.goal === undefined)) {
      expect(has(answer('How complete is reporting this quarter?', v).text, 'narrative-only')).toBe(true);
      expect(has(answer('What is the reported progress?', v).text, 'no structured figure exists')).toBe(true);
    }
  });

  it('states its limits, refuses disabled methods and interpretation, and never claims to be an AI model', () => {
    const v = structured[0].v; const cap = answer('What can you answer, and what can you not?', v).text;
    for (const l of ADVISOR_LIMITS) expect(has(cap, l)).toBe(true);
    for (const q of ['What is the expected progress?', 'Which Steps are below target?', 'Is anything overdue?', 'Give me the composite risk score', 'What is the weighted completion?']) expect(answer(q, v).topic).toBe('disabled');
    for (const q of ['Why is Goal 4 behind?', 'What do you recommend?', 'Forecast next quarter', 'What should we do about the blockers?']) expect(answer(q, v).topic).toBe('beyond');
    expect(has(answer('Are you an AI?', v).text, 'not an AI model')).toBe(true);
  });
});

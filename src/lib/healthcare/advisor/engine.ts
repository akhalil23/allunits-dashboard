/**
 * Local demonstration Advisor. Deterministic: it matches the question to a fixed set of topics and reads the
 * answer from the calculation module for the quarter and filters on screen. It is not a language model, makes no
 * network or backend call, and never interprets, forecasts or recommends. Every answer is labelled synthetic.
 */
import {
  achievementSummary, actionRows, BASIS, blockerAging, BUDGET_CLASS_LABEL, BUDGET_CLASSES, CHANGE_KINDS, CHANGE_LABEL, findItem, indicatorRows, KPI_STATE_LABEL, PARTIAL_SHARE_LABEL,
  pctOf, quartersStanding, signals, stepProgress, summarize, whatChanged, withoutStatus, allItems, type KpiState, type ObligationModel, type Scope,
} from '../calc';
import type { PeriodEnvelope, Step } from '../contract/types';
import { fmtPct, fmtUSD, priorityLabel } from '../status';

export interface AdvisorView { env: PeriodEnvelope | null; previous: PeriodEnvelope | null; scope: Scope; model: ObligationModel }
export interface AdvisorAnswer { topic: string; text: string }

export const ADVISOR_LABEL = 'Synthetic demonstration data';
export const ADVISOR_CAPABILITIES = [
  'Reported progress for the plan, a Goal or an Action (Step-balanced, with counted of total)',
  'The four coverage measures: submission, Reporter assignment, reporting-state distribution, Action SPOC',
  'Reported At Risk, Blocked status, blocker flags and derived attention signals, as four separate counts',
  'Planned budget by the six classifications, the Known Fixed Planned Budget, and illustrative execution ratios',
  'Indicator result states, and attainment against illustrative targets only',
  'What changed since the previous quarter',
  'One Step or Track by its code (for example 3.2.5), one Goal or one Action',
  'How a figure is calculated, and which methods are disabled',
];
export const ADVISOR_LIMITS = [
  'It is not an AI model: it recognises a fixed set of topics and does not understand free conversation.',
  'It reads only the offline demonstration dataset for the quarter and filters on screen; reported results are synthetic.',
  'It does not explain causes, judge performance, forecast, or recommend decisions.',
  'It does not calculate disabled methods: expected progress, On/Below Target, weighted completion, composite risk, timeliness.',
  'It never shows Reporter names, stakeholder lists or narrative text; they are not in the dataset.',
  'It calls no external service. The live AI Advisor is deferred until the production data path is approved.',
];
const DISABLED = /expected progress|on[\s-]?target|below[\s-]?target|schedule variance|weighted|risk (index|score)|composite|timel|overdue|late\b|deadline|carry[\s-]?forward/;
const BEYOND = /\bwhy\b|recommend|should\b|advice|advise|forecast|predict|\bcause|reason for|opinion|what (to|can we) do|how (can|do|could) we/;

const header = (env: PeriodEnvelope, scopeText: string) => `**${ADVISOR_LABEL}** · ${env.period.label} · publication v${env.publication.version} · ${scopeText}`;
const footer = (basis: string) => `\n\n_${basis} All methods are provisional. Reported results are illustrative; the plan structure and planned budget are institutional._`;
const list = (lines: string[]) => lines.map((l) => `- ${l}`).join('\n');

function scopeFrom(question: string, env: PeriodEnvelope, base: Scope): { scope: Scope; text: string } {
  const scope: Scope = { ...withoutStatus(base) };
  const a = question.match(/\baction\s+(\d\.\d)\b/); const g = question.match(/\bgoal\s+(\d)\b/);
  if (a && env.body.goals.some((x) => x.actions.some((y) => y.code === a[1]))) { scope.action = a[1]; scope.goal = Number(a[1][0]); }
  else if (g && env.body.goals.some((x) => x.code === Number(g[1]))) { scope.goal = Number(g[1]); scope.action = undefined; }
  const parts = [scope.action ? `Action ${scope.action}` : scope.goal ? `Goal ${scope.goal}` : 'whole plan'];
  if (scope.priority !== undefined) parts.push(scope.priority === 'unassigned' ? 'priority unassigned' : `P${scope.priority}`);
  if (scope.level) parts.push(`${scope.level}s only`);
  return { scope, text: parts.join(' · ') };
}

export function suggestedQuestions(view: AdvisorView): string[] {
  const where = view.scope.action ? `Action ${view.scope.action}` : view.scope.goal ? `Goal ${view.scope.goal}` : 'the plan';
  return [
    `What is the reported progress of ${where}?`, 'How complete is reporting this quarter?', 'Which blockers have stood the longest?',
    'What changed since the previous quarter?', 'Summarise the planned budget.', 'How many indicators were measured?', 'What can you answer, and what can you not?',
  ];
}

export function answer(question: string, view: AdvisorView): AdvisorAnswer {
  const env = view.env;
  if (!env) return { topic: 'unavailable', text: `**${ADVISOR_LABEL}**\n\nThe demonstration dataset is not loaded, so there is nothing to answer from.` };
  if (env.dataClass === 'official') return { topic: 'official_unavailable', text: 'The local demonstration Advisor is disabled for official publications. No official data is sent to an AI service.' };
  const q = question.toLowerCase().trim();
  const { scope, text: scopeText } = scopeFrom(q, env, view.scope); const model = view.model;
  const head = header(env, scopeText);
  const narrative = env.period.reportingMode === 'narrative-only';
  const prev = view.previous && view.previous.period.reportingMode !== 'narrative-only' ? view.previous : null;

  if (/what can you|can you (do|answer)|help\b|capabilit|limit|who are you|are you (an )?ai/.test(q)) {
    return { topic: 'capabilities', text: `**${ADVISOR_LABEL}** · local demonstration Advisor\n\n**What I can answer**\n${list(ADVISOR_CAPABILITIES)}\n\n**What I cannot do**\n${list(ADVISOR_LIMITS)}` };
  }
  if (DISABLED.test(q)) {
    return { topic: 'disabled', text: `${head}\n\nThat figure is **not calculated**. Expected progress, On/Below Target, weighted completion, a composite risk score, timeliness and carry-forward are disabled: no approved method, target or deadline exists for them in the plan record. What is available instead: reported progress with its count of Steps, the four coverage measures, and the four separate signal counts.` };
  }

  if (BEYOND.test(q)) {
    return { topic: 'beyond', text: `${head}\n\nI cannot answer that. I do not explain causes, judge performance, forecast or recommend: I only read figures from the demonstration dataset. Ask for a figure instead, for example progress, coverage, blockers, budget, indicators, what changed, or a Step by its code.` };
  }

  // A Step or Track code as written in the plan: 3.2.5, 6.3.2.1 or, for a Track, 3.1.4-a. Trailing punctuation is not part of it.
  const code = q.match(/\b\d\.\d\.\d[\w.-]*/)?.[0].replace(/[.-]+$/, '');
  if (code) {
    const item = allItems(env).find((i) => i.code.toLowerCase() === code);
    if (!item) return { topic: 'item', text: `${head}\n\nNo Step or Track with the code **${code}** exists in the plan structure for this quarter.` };
    const u = item.update; const sp = item.kind === 'step' ? stepProgress(item.ref as Step) : null;
    const lines = [
      `**${item.kind === 'track' ? 'Track' : 'Step'} ${item.code}** — ${item.title} (Goal ${item.goalCode}, Action ${item.actionCode}, ${priorityLabel(item.priority)})`,
      u ? `Reported status: **${u.status}** · reported progress: **${fmtPct(u.progressPct)}**` : 'No structured update was submitted for this quarter (**Not Reported**). Nothing is carried forward.',
    ];
    if (sp?.trackDerived) lines.push(`Track-derived progress, a separate measure: ${fmtPct(sp.trackDerived.mean)} from ${sp.trackDerived.n} of ${sp.trackDerived.m} Tracks.`);
    if (u?.blocker) lines.push(`Blocker flag: ${u.blocker.category}, raised in ${u.blocker.raisedInPeriod}, standing ${quartersStanding(u.blocker.raisedInPeriod, env.period.key)} quarter(s).`);
    lines.push(`Named Reporter: ${item.assignment.primary === null ? 'not known for this quarter' : item.assignment.primary ? 'yes' : 'no'} · indicators: ${item.ref.indicators.length} · budget lines: ${item.ref.budget.length}`);
    return { topic: 'item', text: `${head}\n\n${list(lines)}${footer('Read from the record of the item.')}` };
  }

  const s = summarize(env, scope, model);
  const topic = (t: string, body: string, basis: string): AdvisorAnswer => ({ topic: t, text: `${head}\n\n${body}${footer(basis)}` });

  if (/how .*(calculat|comput|work)|method|formula|definition|what does .* mean/.test(q)) {
    return topic('method', list([
      `**Reported progress**: ${BASIS.progress.method}. A Step without a value is Not Reported and is left out; Track progress is never substituted for a direct Step.`,
      `**Submission coverage**: ${BASIS.submission.method}. Default 142 leaf items; parent-Step updates are shown beside it; the 156-item view is an alternative.`,
      `**Signals**: ${BASIS.signals.method}.`, `**Known Fixed Planned Budget**: ${BASIS.budgetPlan.method}. Ranges stay beside the total.`,
      `**Budget ratios**: ${BASIS.budgetExecution.method}.`, `**Indicators**: ${BASIS.kpi.method}. Attainment only against illustrative targets.`,
    ]), 'The Dashboard Guide holds the full wording.');
  }
  if (/synthetic|real\b|institutional|source|where .* (come|from)|trust|actual data|demonstration/.test(q)) {
    return topic('data', list([
      '**Institutional**: Goals, Actions, Steps, Tracks, indicator wording and versions, planned budget lines, Champion and SPOC text, yes/no assignment flags.',
      '**Synthetic**: every reported status, progress value, blocker, milestone, Action update, indicator result, illustrative target and allocated or utilized amount.',
      '**Derived**: every calculated figure; each states which layers it is built on.',
      `Scenario: ${env.scenario?.name ?? 'none'}. Q1–Q2 2026 are narrative-only quarters; Q3 2026 onwards are illustrative.`,
    ]), 'Data class and provenance are carried on every record.');
  }
  if (/chang|since|compar|previous|last quarter|trend|evol/.test(q)) {
    if (!prev) return topic('changes', `No structured quarter precedes ${env.period.label}, so there is nothing to compare with.`, 'Comparison needs two structured quarters.');
    const c = whatChanged(prev, env, scope, model); const p = summarize(prev, scope, model);
    return topic('changes', `Since **${prev.period.label}**:\n${list([
      `Reported progress: ${fmtPct(p.progress.mean, 1)} → **${fmtPct(s.progress.mean, 1)}** (${p.progress.counted} → ${s.progress.counted} of ${s.progress.total} Steps reporting a value)`,
      `Submission coverage: ${p.coverage.submission.n} → **${s.coverage.submission.n}** of ${s.coverage.submission.total} obligations`,
      ...CHANGE_KINDS.map((k) => `${CHANGE_LABEL[k]}: **${c[k].length}**`), `Obligations whose reporting state changed: ${c.statusChanged}`,
    ])}`, 'Item-by-item comparison of the two quarters.');
  }
  if (/block|risk|attention|signal|decision|escalat|concern/.test(q)) {
    const sg = signals(env, view.previous, scope, model); const aging = blockerAging(env, scope, model);
    const oldest = allItems(env).filter((i) => i.update?.blocker && (scope.goal === undefined || i.goalCode === scope.goal) && (scope.action === undefined || i.actionCode === scope.action))
      .map((i) => ({ i, n: quartersStanding(i.update!.blocker!.raisedInPeriod, env.period.key) })).sort((a, b) => b.n - a.n).slice(0, 5);
    return topic('signals', `Four separate counts (never added together):\n${list([
      `Reported At Risk: **${sg.reportedAtRisk}**`, `Blocked status: **${sg.blockedStatus}**`, `Blocker flags: **${sg.blockerFlags}**`, `Derived attention signals: **${sg.attention.length}**`,
    ])}\n\n**Blocker flags by category**\n${aging.length ? list(aging.map((a) => `${a.category}: ${a.total} (${a.standing[0]} raised this quarter, ${a.standing[1]} standing 2 quarters, ${a.standing[2]} standing 3 or more)`)) : '- None flagged.'}${oldest.length ? `\n\n**Longest-standing**\n${list(oldest.map(({ i, n }) => `${i.kind === 'track' ? 'Track' : 'Step'} ${i.code} · ${i.update!.blocker!.category} · ${n} quarter(s)`))}` : ''}`, 'No composite risk score is calculated.');
  }
  if (/budget|cost|fund|financ|alloc|utili[sz]|spen[dt]|money|\$/.test(q)) {
    const b = s.budget;
    const body = [
      `**Known Fixed Planned Budget: ${fmtUSD(b.knownFixed)}** from ${b.byClass.fixed_positive.lines + b.byClass.genuine_zero.lines} fixed lines (${b.lines} lines recorded in all).`,
      ...BUDGET_CLASSES.map((c) => `${BUDGET_CLASS_LABEL[c]}: ${c === 'missing_line' ? `${b.byClass[c].steps} of ${b.steps} Steps` : `${b.byClass[c].lines} lines on ${b.byClass[c].steps} Steps`}`),
      b.range.lines ? `Estimated ranges, beside the total: ${fmtUSD(b.range.min)}–${fmtUSD(b.range.max)}` : 'No estimated range is recorded.',
      b.allocation.lines ? `Illustrative allocation ratio: ${fmtPct(b.allocation.ratio, 0)} on ${b.allocation.lines} lines · utilization ratio: ${fmtPct(b.utilization.ratio, 0)} on ${b.utilization.lines} lines (synthetic amounts)` : 'No allocated or utilized amount exists in this view, so no ratio is formed.',
    ];
    const top = actionRows(env, scope, model).sort((x, y) => y.budget.knownFixed - x.budget.knownFixed).slice(0, 3).filter((a) => a.budget.knownFixed > 0);
    return topic('budget', `${list(body)}${top.length ? `\n\n**Largest Actions**\n${list(top.map((a) => `Action ${a.action.code}: ${fmtUSD(a.budget.knownFixed)} · its own reported progress ${fmtPct(a.progress.mean, 0)} (${a.progress.counted} of ${a.progress.total} Steps)`))}` : ''}`, 'Planned amounts are institutional and are not expenditure. Totals come from lines only; each line is counted once.');
  }
  if (/kpi|indicator|target|measur|attain|achiev/.test(q)) {
    const rows = indicatorRows(env, scope); const ach = achievementSummary(rows);
    return topic('kpi', list([
      `**${s.kpi.total} indicators**: ${s.kpi.byLevel.action} Action, ${s.kpi.byLevel.step} Step, ${s.kpi.byLevel.track} Track.`,
      ...(Object.keys(KPI_STATE_LABEL) as KpiState[]).map((k) => `${KPI_STATE_LABEL[k]}: **${s.kpi.byState[k]}**`),
      `Institutional targets on record: ${s.kpi.withInstitutionalTarget}. Institutional attainment is therefore not calculated.`,
      `Illustrative targets (invented for the demonstration): ${ach.met} of ${ach.targets} met, ${ach.partial} partially met (at least ${PARTIAL_SHARE_LABEL} of the way), ${ach.notMet} not met, ${ach.noMeasuredValue} without a measured value.`,
      `Redefined indicators: ${s.kpi.redefined}. Results are compared only inside one definition version.`,
    ]), 'Indicator wording is shown verbatim on the KPI Intelligence tab.');
  }
  if (!/progress|advanc|how far/.test(q) && /coverage|report|submit|submission|complete|assign|spoc|silent|missing|update/.test(q)) {
    const c = s.coverage;
    return topic('coverage', narrative ? `${env.period.label} is a **narrative-only** quarter: no structured update exists. Migrated narrative is on file for ${c.narrativeItems} active items (availability only; never a submitted report).` : `Four independent measures (not a funnel):\n${list([
      `Submission coverage: **${c.submission.n} of ${c.submission.total}** obligations (${fmtPct(pctOf(c.submission), 0)}); parent Steps beside it: ${c.parentSteps.n} of ${c.parentSteps.total}`,
      `Reporter assignment: ${c.assignment.yes} with a named Reporter, ${c.assignment.no} without, ${c.assignment.unknown} not known`,
      `Reporting states: ${Object.entries(s.dist).filter(([k, v]) => k !== 'total' && (v as number) > 0).map(([k, v]) => `${k} ${v}`).join(', ')}`,
      `Action SPOC coverage: **${c.spoc.n} of ${c.spoc.total}** Actions`,
    ])}`, 'No deadline is recorded, so no overdue or timeliness figure exists.');
  }
  if (/progress|advanc|how far|status|doing|perform|overview|summar|goal|action|plan/.test(q)) {
    const lines = [
      `Reported progress: **${fmtPct(s.progress.mean, 1)}**, from ${s.progress.counted} of ${s.progress.total} Steps reporting a value (every Step counts once; silent Steps are left out, not read as zero).`,
      narrative ? 'This is a narrative-only quarter: no structured figure exists.' : `Submission coverage: ${s.coverage.submission.n} of ${s.coverage.submission.total} obligations · Action SPOC updates: ${s.coverage.spoc.n} of ${s.coverage.spoc.total}`,
      `Reported At Risk ${s.reportedAtRisk} · Blocked status ${s.blockedStatus} · blocker flags ${s.blockerFlags} (separate counts)`,
      `Known Fixed Planned Budget ${fmtUSD(s.budget.knownFixed)} · indicators measured ${s.kpi.byState.measured} of ${s.kpi.total}`,
    ];
    if (scope.goal === undefined) lines.push(`By Goal: ${env.body.goals.map((g) => { const r = summarize(env, { ...scope, goal: g.code }, model).progress; return `G${g.code} ${fmtPct(r.mean, 0)} (${r.counted}/${r.total})`; }).join(' · ')}`);
    else if (scope.action === undefined) lines.push(`By Action: ${actionRows(env, scope, model).map((a) => `${a.action.code} ${fmtPct(a.progress.mean, 0)} (${a.progress.counted}/${a.progress.total}; SPOC-reported ${a.spocProgress === null ? 'not reported' : `${a.spocProgress}%`})`).join(' · ')}`);
    return topic('progress', list(lines), `${BASIS.progress.method}.`);
  }
  return { topic: 'unknown', text: `${head}\n\nI did not recognise a topic I can answer in that question. I am a local demonstration Advisor, not an AI model.\n\n**I can answer about**\n${list(ADVISOR_CAPABILITIES)}` };
}

/** Exposed for tests: an item lookup that never returns more than the record itself. */
export const advisorFindItem = findItem;

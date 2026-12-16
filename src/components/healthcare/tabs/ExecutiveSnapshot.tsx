/**
 * Healthcare V3 — Executive Snapshot. Every figure comes from the calculation module and opens its records.
 * Reported results are synthetic; the plan structure and planned budget are institutional.
 */
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CheckCircle2, CircleSlash, Flag, MessageSquareOff, MessageSquarePlus, ShieldCheck } from 'lucide-react';
import {
  achievementSummary, BASIS, BUDGET_CLASS_LABEL, BUDGET_CLASSES, CHANGE_KINDS, CHANGE_LABEL, indicatorRows, KPI_STATE_LABEL, pctOf, periodSeries, signals, summarize, whatChanged,
  type ChangeKind, type KpiState,
} from '@/lib/healthcare/calc';
import { BUDGET_CLASS_COLOR, fmtPct, fmtUSD, KPI_STATE_COLOR, STATUS_COLOR } from '@/lib/healthcare/status';
import { BasisChip, ClassChip, EmptyNote, ItemTable, Jump, NarrativeOnlyNote, Section, Stat, StatusDonut, StatusLegend } from '../parts';
import type { HcView } from '../use-hc-view';
import { AXIS, Delta, GRID, HBar, MixBar, MixLegend, Ring, TIP } from '../viz';

const CHANGE_ICON: Record<ChangeKind, React.ElementType> = {
  completed: CheckCircle2, newlyAtRiskOrBlocked: AlertTriangle, blockersRaised: Flag, blockersCleared: ShieldCheck, startedReporting: MessageSquarePlus, stoppedReporting: MessageSquareOff,
};
const CHANGE_TONE: Record<ChangeKind, string> = {
  completed: STATUS_COLOR.Completed, newlyAtRiskOrBlocked: STATUS_COLOR['At Risk'], blockersRaised: STATUS_COLOR.Blocked, blockersCleared: STATUS_COLOR['On Track'], startedReporting: STATUS_COLOR['In Progress'], stoppedReporting: '#94A3B8',
};

export default function ExecutiveSnapshot({ view }: { view: HcView }) {
  const { env, previous, periods, agg, model, set } = view;
  if (!env) return null;
  const s = summarize(env, agg, model);
  const prevStructured = previous && previous.period.reportingMode !== 'narrative-only' ? previous : null;
  const p = prevStructured ? summarize(prevStructured, agg, model) : null;
  const sg = signals(env, previous, agg, model);
  const series = periodSeries(periods, agg, model);
  const goals = env.body.goals.filter((g) => agg.goal === undefined || g.code === agg.goal);
  const goalRows = goals.map((g) => ({ g, now: summarize(env, { ...agg, goal: g.code }, model), before: prevStructured ? summarize(prevStructured, { ...agg, goal: g.code }, model).progress.mean : null }));
  const changes = prevStructured ? whatChanged(prevStructured, env, agg, model) : null;
  const subPct = pctOf(s.coverage.submission); const prevSub = p ? pctOf(p.coverage.submission) : null;
  const ach = achievementSummary(indicatorRows(env, agg));
  const narrative = env.period.reportingMode === 'narrative-only';
  const chart = series.map((x) => ({ key: x.key, label: x.label, progress: x.progress.mean === null ? null : +x.progress.mean.toFixed(1), submission: x.structured ? +(pctOf(x.submission) ?? 0).toFixed(1) : null, counted: x.progress.counted, total: x.progress.total, sub: x.submission }));
  const budgetParts = BUDGET_CLASSES.filter((c) => c !== 'missing_line').map((c) => ({ key: c, label: BUDGET_CLASS_LABEL[c], value: s.budget.byClass[c].lines, color: BUDGET_CLASS_COLOR[c] }));
  const kpiParts = (Object.keys(KPI_STATE_LABEL) as KpiState[]).map((k) => ({ key: k, label: KPI_STATE_LABEL[k], value: s.kpi.byState[k], color: KPI_STATE_COLOR[k], hatched: k === 'no_result' }));
  const fixedLines = s.budget.byClass.fixed_positive.lines + s.budget.byClass.genuine_zero.lines;

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="tab-snapshot">
      {narrative && <NarrativeOnlyNote label={env.period.label} narrativeItems={s.coverage.narrativeItems} />}

      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat figure="progress" label="Reported progress" value={fmtPct(s.progress.mean, 1)} muted={s.progress.mean === null} color="#10B981"
          sub={<><span data-figure="progress-counted">{s.progress.counted} of {s.progress.total}</span> Steps reporting a value<br /><Delta value={s.progress.mean !== null && p?.progress.mean != null ? s.progress.mean - p.progress.mean : null} vs={prevStructured?.period.label} /></>}
          tooltip="Mean of the values reported by Steps. Every eligible Step counts once; a Step without a value is Not reported and is left out, never read as zero. Provisional method." chip={<BasisChip compact basis={BASIS.progress} />} onClick={() => set({ tab: 'goals' })} />
        <Stat figure="submission" label="Submission coverage" value={narrative ? 'Not reported' : fmtPct(subPct, 0)} muted={narrative} color="#3B82F6"
          sub={<><span data-figure="submission-ratio">{s.coverage.submission.n} of {s.coverage.submission.total}</span> obligations with an update<br />Parent Steps beside: <span data-figure="parents-ratio">{s.coverage.parentSteps.n} of {s.coverage.parentSteps.total}</span>{prevSub !== null && subPct !== null && <><br /><Delta value={subPct - prevSub} vs={prevStructured?.period.label} /></>}</>}
          tooltip="Obligations with a submitted structured update ÷ obligations. Default: 142 leaf items. Updates from parent Steps are shown beside the figure, never inside it." chip={<BasisChip compact basis={BASIS.submission} />} onClick={() => set({ list: 'unreported' })} />
        <Stat figure="at-risk" label="Reported At Risk" value={String(s.reportedAtRisk)} color={STATUS_COLOR['At Risk']} sub={<>A reported judgement, not a computed signal{p && <><br /><Delta value={s.reportedAtRisk - p.reportedAtRisk} unit="" vs={prevStructured?.period.label} neutral /></>}</>}
          tooltip="Obligations whose submitted update states At Risk." chip={<BasisChip compact basis={BASIS.signals} />} onClick={() => set({ list: 'status:At Risk' })} />
        <Stat figure="blocked" label="Blocked status" value={String(s.blockedStatus)} color={STATUS_COLOR.Blocked} sub={<>Obligations reported as Blocked{p && <><br /><Delta value={s.blockedStatus - p.blockedStatus} unit="" vs={prevStructured?.period.label} neutral /></>}</>}
          tooltip="Obligations whose submitted update states Blocked. Counted apart from blocker flags." chip={<BasisChip compact basis={BASIS.signals} />} onClick={() => set({ list: 'status:Blocked' })} />
        <Stat figure="blocker-flags" label="Blocker flags" value={String(s.blockerFlags)} color="#F87171" sub={<>Updates carrying a recorded blocker, whatever their status{p && <><br /><Delta value={s.blockerFlags - p.blockerFlags} unit="" vs={prevStructured?.period.label} neutral /></>}</>}
          tooltip="A blocker can be flagged on an update that is not Blocked. The two counts are separate and are never added." chip={<BasisChip compact basis={BASIS.signals} />} onClick={() => set({ list: 'blockers' })} />
        <Stat figure="known-fixed" label="Known Fixed Planned Budget" value={fmtUSD(s.budget.knownFixed)} color="#10B981" sub={<>{fixedLines} fixed lines · {s.budget.byClass.tbd.lines} lines to be determined · {s.budget.byClass.missing_line.steps} Steps without a line</>}
          tooltip="Sum of the recorded fixed-amount lines only. Lines to be determined, ranges and Steps without a line are outside the total." chip={<ClassChip kind="derived" from={['institutional']} />} onClick={() => set({ tab: 'budget' })} />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-2" title="Reporting state of the obligations" subtitle={`${s.dist.total} obligations · seven reported statuses plus “Not Reported” (no update; not a status)`} right={<BasisChip basis={BASIS.distribution} />}>
          <StatusDonut dist={s.dist} onPick={(st) => set({ list: `status:${st}` })} centre={{ value: narrative ? '—' : String(s.coverage.submission.n), label: 'with an update' }} />
          <div className="mt-2"><StatusLegend dist={s.dist} onPick={(st) => set({ list: `status:${st}` })} /></div>
        </Section>

        <Section className="lg:col-span-3" title="Reported progress by Goal" explanation="Mean over each Goal's Steps directly (never a mean of Action means). The tick marks the previous quarter; a hatched bar means no Step reported a value." right={<><BasisChip basis={BASIS.progress} /><Jump onClick={() => set({ tab: 'goals' })}>Compare Goals</Jump></>}>
          <div className="space-y-2.5">
            {goalRows.map(({ g, now, before }) => (
              <button key={g.id} type="button" onClick={() => set({ tab: 'explorer', goal: g.code, action: null })} className="w-full text-left rounded-md px-2 py-1.5 hover:bg-muted/40 transition-colors group" data-goal={g.code}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-xs text-foreground"><span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mr-1.5">G{g.code}</span>{g.title}</span>
                  <span className="shrink-0 text-xs tabular-nums"><span className={now.progress.mean === null ? 'italic text-muted-foreground' : 'font-semibold text-foreground'} data-figure={`goal-progress-${g.code}`}>{fmtPct(now.progress.mean, 0)}</span></span>
                </div>
                <div className="mt-1"><HBar value={now.progress.mean} previous={before} /></div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-muted-foreground tabular-nums">
                  <span>{now.progress.counted} of {now.progress.total} Steps reporting</span>
                  <span>{now.coverage.submission.n} of {now.coverage.submission.total} obligations updated</span>
                  {now.reportedAtRisk > 0 && <span style={{ color: STATUS_COLOR['At Risk'] }}>{now.reportedAtRisk} At Risk</span>}
                  {now.blockedStatus > 0 && <span style={{ color: STATUS_COLOR.Blocked }}>{now.blockedStatus} Blocked</span>}
                </div>
              </button>
            ))}
          </div>
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-3" title="Across the quarters" explanation="Reported progress and submission coverage, quarter by quarter. Narrative-only quarters hold no structured figure and are left empty. Select a quarter to open it." right={<ClassChip kind="derived" from={['institutional', 'synthetic']} />}>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ top: 10, right: 12, left: -14, bottom: 0 }} onClick={(e: { activeLabel?: string }) => { const k = chart.find((c) => c.label === e?.activeLabel)?.key; if (k) set({ q: k }); }} className="cursor-pointer">
                <CartesianGrid {...GRID} vertical={false} />
                <XAxis dataKey="label" {...AXIS} /><YAxis domain={[0, 100]} {...AXIS} tickFormatter={(v) => `${v}%`} />
                <ChartTooltip {...TIP} formatter={(v: number, n: string, x: { payload?: (typeof chart)[number] }) => (n === 'Reported progress' ? [`${v}% · ${x.payload?.counted} of ${x.payload?.total} Steps`, n] : [`${v}% · ${x.payload?.sub.n} of ${x.payload?.sub.total}`, n])} />
                <ReferenceLine x={env.period.label} stroke="hsl(var(--foreground))" strokeOpacity={0.35} strokeDasharray="3 3" />
                <Line type="linear" name="Submission coverage" dataKey="submission" stroke="#3B82F6" strokeWidth={2} dot={{ r: 3.5 }} connectNulls={false} isAnimationActive={false} />
                <Line type="linear" name="Reported progress" dataKey="progress" stroke="#10B981" strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-emerald-500" />Reported progress (Step-balanced)</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-blue-500" />Submission coverage</span>
            <span>{env.dataClass === 'official' ? 'Latest accepted official version for each published quarter.' : 'All quarters shown are illustrative; Q1–Q2 2026 are narrative-only.'}</span>
          </div>
        </Section>

        <Section className="lg:col-span-2" title={`What changed${prevStructured ? ` since ${prevStructured.period.label}` : ''}`} explanation="Item-by-item comparison of the two quarters. Each count opens its records." right={<ClassChip kind="derived" from={['synthetic']} />}>
          {changes ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                {CHANGE_KINDS.map((k) => { const Icon = CHANGE_ICON[k]; const n = changes[k].length; return (
                  <button key={k} type="button" disabled={!n} onClick={() => set({ list: `changed:${k}` })} data-figure={`changed-${k}`} data-value={n}
                    className={`flex items-center gap-2.5 rounded-md border border-border/50 bg-background/40 px-2.5 py-2 text-left ${n ? 'hover:border-emerald-500/50 hover:bg-muted/30' : 'opacity-60'}`}>
                    <Icon className="w-4 h-4 shrink-0" style={{ color: CHANGE_TONE[k] }} />
                    <span className="min-w-0"><span className="block text-lg font-semibold tabular-nums leading-none text-foreground">{n}</span><span className="block text-[10px] text-muted-foreground leading-tight mt-0.5">{CHANGE_LABEL[k]}</span></span>
                  </button>
                ); })}
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground"><span className="font-semibold text-foreground tabular-nums">{changes.statusChanged}</span> obligations changed their reporting state in total.</p>
            </>
          ) : <EmptyNote><CircleSlash className="w-4 h-4 mx-auto mb-1" />No structured quarter precedes {env.period.label}, so there is nothing to compare with.</EmptyNote>}
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Section title="Derived attention signals" explanation="Computed from the records, apart from the three reported counts above: a blocker standing two quarters or more, two quarters without an update, or a move to At Risk or Blocked." right={<><BasisChip basis={BASIS.signals} /><Jump onClick={() => set({ tab: 'blockers' })}>Decisions &amp; Blockers</Jump></>}>
          <div className="flex items-baseline gap-2 mb-2"><span className="text-3xl font-semibold tabular-nums text-foreground" data-figure="attention">{sg.attention.length}</span><span className="text-xs text-muted-foreground">obligations with at least one signal</span></div>
          <ItemTable items={sg.attention.slice(0, 4).map((a) => a.item)} max={4} onOpen={(id) => set({ item: id })} extra={(i) => sg.attention.find((a) => a.item.id === i.id)?.reasons.join(' · ')} />
          {sg.attention.length > 4 && <div className="mt-2"><Jump onClick={() => set({ list: 'attention' })}>All {sg.attention.length} signals</Jump></div>}
        </Section>

        <Section title="Planned budget by classification" subtitle={`${s.budget.lines} recorded lines. Only fixed amounts enter the total; the other classes are counted beside it.`} right={<><ClassChip kind="institutional" /><Jump onClick={() => set({ tab: 'budget' })}>Budget Intelligence</Jump></>}>
          <MixBar parts={budgetParts} unit=" lines" height={20} />
          <div className="mt-3"><MixLegend parts={budgetParts} cols={1} /></div>
          <button type="button" onClick={() => set({ list: 'budget:missing_line' })} className="mt-2 w-full flex items-center justify-between rounded-md border border-dashed border-slate-400/60 px-2.5 py-1.5 text-xs hover:bg-muted/40">
            <span className="text-muted-foreground">Steps with no budget line recorded (not a zero)</span><span className="font-semibold tabular-nums text-foreground">{s.budget.byClass.missing_line.steps} of {s.budget.steps}</span>
          </button>
        </Section>

        <Section title="Indicators this quarter" subtitle={`${s.kpi.total} indicators at Action, Step and Track level. No institutional target is recorded, so no institutional attainment is stated.`} right={<><BasisChip basis={BASIS.kpi} /><Jump onClick={() => set({ tab: 'kpi' })}>KPI Intelligence</Jump></>}>
          <div className="flex items-center gap-4">
            <Ring n={s.kpi.byState.measured} total={s.kpi.total} color={KPI_STATE_COLOR.measured} size={104} />
            <div className="flex-1 min-w-0"><MixLegend parts={kpiParts} cols={1} /></div>
          </div>
          <div className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <span className="block font-semibold text-amber-600 dark:text-amber-400 mb-1">Illustrative targets only · not institutional</span><div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums"><span>{ach.met} / {ach.targets} met</span><span>{ach.partial} partially met</span><span>{ach.notMet} not met</span><span>{ach.noMeasuredValue} without a value</span></div>
          </div>
        </Section>
      </div>
    </div>
  );
}

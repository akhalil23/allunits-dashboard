/**
 * Healthcare V3 — Budget Intelligence. Six classifications; every line counted once; totals from lines only;
 * ranges beside totals; ratios only on lines holding both values. Each Action's own progress sits beside its budget.
 */
import { Explanation } from '../Explanation';
import { useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { actionRows, BASIS, BUDGET_CLASS_LABEL, BUDGET_CLASSES, budgetIn, executionLines, periodSeries, summarize } from '@/lib/healthcare/calc';
import { BUDGET_CLASS_COLOR, fmtPct, fmtUSD } from '@/lib/healthcare/status';
import { BasisChip, ClassChip, EmptyNote, Jump, Section, Stat } from '../parts';
import type { HcView } from '../use-hc-view';
import { AXIS, GRID, HBar, MixBar, MixLegend, Ring, Spark, TIP } from '../viz';

const LINE_CLASSES = BUDGET_CLASSES.filter((c) => c !== 'missing_line');

export default function BudgetIntelligence({ view }: { view: HcView }) {
  const { env, periods, agg, model, set } = view; const [all, setAll] = useState(false);
  if (!env) return null;
  const b = budgetIn(env, agg);
  const lineParts = LINE_CLASSES.map((c) => ({ key: c, label: BUDGET_CLASS_LABEL[c], value: b.byClass[c].lines, color: BUDGET_CLASS_COLOR[c] }));
  const fixedLines = b.byClass.fixed_positive.lines + b.byClass.genuine_zero.lines;
  const years = b.byYear.map((y) => ({ name: `Year ${y.year}`, knownFixed: y.knownFixed, tbd: y.tbdLines, fixedLines: y.fixedLines }));
  const goals = env.body.goals.filter((g) => agg.goal === undefined || g.code === agg.goal).map((g) => ({ g, s: summarize(env, { ...agg, goal: g.code }, model) }));
  const gMax = Math.max(1, ...goals.map((x) => x.s.budget.knownFixed));
  const acts = actionRows(env, agg, model).sort((x, y) => y.budget.knownFixed - x.budget.knownFixed);
  const top3 = acts.slice(0, 3).reduce((n, a) => n + a.budget.knownFixed, 0); const aMax = Math.max(1, acts[0]?.budget.knownFixed ?? 0);
  const exec = executionLines(env, agg).sort((x, y) => (y.allocated ?? 0) - (x.allocated ?? 0));
  const util = periodSeries(periods, agg, model);
  const hasExec = exec.length > 0;

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="tab-budget">
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat figure="b-known-fixed" label="Known Fixed Planned Budget" value={fmtUSD(b.knownFixed)} color="#10B981" sub={<>From {fixedLines} fixed-amount lines, five plan years</>} chip={<BasisChip compact basis={BASIS.budgetPlan} />} tooltip="Sum of recorded fixed-amount lines. It is the known part of the plan's budget, not the plan's total cost: lines to be determined and Steps without a line are outside it." />
        <Stat figure="b-lines" label="Budget lines recorded" value={String(b.lines)} sub={<>Each line counted once; a Track's line is counted under its Step</>} chip={<ClassChip kind="institutional" />} />
        <Stat figure="b-tbd" label="Lines to be determined" value={String(b.byClass.tbd.lines)} color={BUDGET_CLASS_COLOR.tbd} sub={<>on {b.byClass.tbd.steps} Steps · no amount enters the total, even where a note mentions one</>} chip={<ClassChip kind="institutional" />} onClick={() => set({ list: 'budget:tbd' })} />
        <Stat figure="b-missing" label="Steps without a budget line" value={`${b.byClass.missing_line.steps} of ${b.steps}`} color="#94A3B8" sub="Nothing recorded. Not a zero budget and not “no budget required”." chip={<ClassChip kind="institutional" />} onClick={() => set({ list: 'budget:missing_line' })} />
        <Stat figure="b-zero" label="Genuine zero lines" value={String(b.byClass.genuine_zero.lines)} color={BUDGET_CLASS_COLOR.genuine_zero} sub={<>A recorded amount of $0 on {b.byClass.genuine_zero.steps} Steps: a value, not a gap</>} chip={<ClassChip kind="institutional" />} onClick={() => set({ list: 'budget:genuine_zero' })} />
        <Stat figure="b-range" label="Estimated ranges" value={b.range.lines ? `${fmtUSD(b.range.min)}–${fmtUSD(b.range.max)}` : 'None recorded'} muted={!b.range.lines} color={BUDGET_CLASS_COLOR.estimated_range} sub={<>{b.range.lines} range lines · shown beside the total, never inside it</>} chip={<ClassChip kind="institutional" />} />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-2" title="Six classifications" explanation="Lines by class, then the Steps holding each class. A Step can hold lines of several classes, so the Step counts overlap." right={<ClassChip kind="institutional" />}>
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">{b.lines} lines</div>
          <MixBar parts={lineParts} height={22} unit=" lines" />
          <div className="mt-2"><MixLegend parts={lineParts} cols={1} /></div>
          <div className="mt-4 text-[10px] uppercase tracking-wide text-muted-foreground mb-1.5">Steps, of {b.steps}</div>
          <div className="space-y-2">
            {BUDGET_CLASSES.map((c) => (
              <button key={c} type="button" disabled={!b.byClass[c].steps} onClick={() => set({ list: `budget:${c}` })} className="w-full text-left rounded px-1 py-0.5 hover:bg-muted/40 disabled:opacity-50" data-class-row={c}>
                <div className="flex justify-between text-xs"><span className="text-foreground">{BUDGET_CLASS_LABEL[c]}</span><span className="tabular-nums font-semibold text-foreground">{b.byClass[c].steps}</span></div>
                <div className="mt-1"><HBar value={b.byClass[c].steps ? (b.byClass[c].steps / b.steps) * 100 : 0} color={BUDGET_CLASS_COLOR[c]} height={6} /></div>
              </button>
            ))}
          </div>
        </Section>

        <Section className="lg:col-span-3" title="Known fixed budget by plan year" explanation="Bars: fixed amounts planned for the year. Line: how many lines of that year are still to be determined, on the right-hand scale." right={<BasisChip basis={BASIS.budgetPlan} />}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={years} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID} vertical={false} /><XAxis dataKey="name" {...AXIS} />
                <YAxis yAxisId="usd" {...AXIS} tickFormatter={(v: number) => fmtUSD(v)} width={62} /><YAxis yAxisId="n" orientation="right" {...AXIS} allowDecimals={false} width={34} />
                <ChartTooltip {...TIP} formatter={(v: number, n: string, x: { payload?: (typeof years)[number] }) => (n === 'knownFixed' ? [`${fmtUSD(v, false)} · ${x.payload?.fixedLines} fixed lines`, 'Known fixed'] : [`${v} lines`, 'To be determined'])} />
                <Bar yAxisId="usd" dataKey="knownFixed" fill={BUDGET_CLASS_COLOR.fixed_positive} radius={[4, 4, 0, 0]} maxBarSize={64} isAnimationActive={false} />
                <Line yAxisId="n" type="linear" dataKey="tbd" stroke={BUDGET_CLASS_COLOR.tbd} strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: BUDGET_CLASS_COLOR.fixed_positive }} />Known fixed amount</span><span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5" style={{ background: BUDGET_CLASS_COLOR.tbd }} />Lines to be determined</span><span>A year with many undetermined lines has a known total that understates it.</span></div>
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-2" title="By Goal" explanation="Known fixed amount per Goal, with the class of its lines beneath. Select a Goal to narrow every tab to it." right={<BasisChip basis={BASIS.budgetPlan} />}>
          <div className="space-y-3">
            {goals.map(({ g, s }) => (
              <button key={g.id} type="button" title={g.title} onClick={() => set({ goal: g.code, action: null })} className="w-full text-left rounded px-1 py-0.5 hover:bg-muted/40" data-budget-goal={g.code}>
                <div className="flex items-baseline justify-between text-xs"><span><span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mr-1.5">G{g.code}</span><span className="text-muted-foreground tabular-nums">{s.budget.lines} line{s.budget.lines === 1 ? '' : 's'} · {s.budget.byClass.missing_line.steps} of {s.steps} Steps without a line</span></span><span className="font-semibold tabular-nums text-foreground">{fmtUSD(s.budget.knownFixed)}</span></div>
                <div className="mt-1"><HBar value={(s.budget.knownFixed / gMax) * 100} height={8} /></div>
                <div className="mt-1"><MixBar parts={LINE_CLASSES.map((c) => ({ key: c, label: BUDGET_CLASS_LABEL[c], value: s.budget.byClass[c].lines, color: BUDGET_CLASS_COLOR[c] }))} height={4} unit=" lines" /></div>
              </button>
            ))}
          </div>
        </Section>

        <Section className="lg:col-span-3" title="Action concentration" subtitle={b.knownFixed ? `The three largest Actions hold ${Math.round((top3 / b.knownFixed) * 100)}% of the Known Fixed Planned Budget. Each Action is shown with its own reported progress, not its Goal's.` : 'No fixed amount is recorded in this view.'} right={<><BasisChip basis={BASIS.budgetPlan} /><BasisChip basis={BASIS.progress} /></>}>
          <div className="grid grid-cols-[44px_1fr_84px_120px] gap-x-3 gap-y-0 text-[10px] uppercase tracking-wide text-muted-foreground px-1.5 pb-1"><span>Action</span><span>Known fixed · share</span><span className="text-right">Amount</span><span>Action progress</span></div>
          <div className="space-y-0.5">
            {(all ? acts : acts.slice(0, 8)).map(({ goal, action, budget, progress, spocProgress }) => (
              <button key={action.id} type="button" title={action.title} onClick={() => set({ tab: 'explorer', goal: goal.code, action: action.code })} className="w-full grid grid-cols-[44px_1fr_84px_120px] items-center gap-x-3 rounded px-1.5 py-1.5 text-left hover:bg-muted/40" data-budget-action={action.code}>
                <span className="text-xs font-bold tabular-nums text-foreground">{action.code}</span>
                <span><HBar value={(budget.knownFixed / aMax) * 100} height={8} /><span className="block mt-0.5 text-[10px] text-muted-foreground tabular-nums">{b.knownFixed ? `${((budget.knownFixed / b.knownFixed) * 100).toFixed(1)}%` : '—'} · {budget.byClass.tbd.lines} TBD line{budget.byClass.tbd.lines === 1 ? '' : 's'} · {budget.byClass.missing_line.steps} Step{budget.byClass.missing_line.steps === 1 ? '' : 's'} without a line</span></span>
                <span className="text-right text-xs font-semibold tabular-nums text-foreground">{fmtUSD(budget.knownFixed)}</span>
                <span><span className="flex items-baseline justify-between text-[11px] tabular-nums"><span className={progress.mean === null ? 'italic text-muted-foreground' : 'font-semibold text-foreground'} data-figure={`budget-action-progress-${action.code}`}>{fmtPct(progress.mean, 0)}</span><span className="text-[10px] text-muted-foreground">{progress.counted}/{progress.total}</span></span><span className="block mt-0.5"><HBar value={progress.mean} height={5} color="#3B82F6" /></span><span className="block text-[9px] text-muted-foreground mt-0.5">SPOC: {spocProgress === null ? 'not reported' : `${spocProgress}%`}</span></span>
              </button>
            ))}
          </div>
          {acts.length > 8 && <div className="mt-2"><Jump onClick={() => setAll((x) => !x)}>{all ? 'Show the eight largest' : `Show all ${acts.length} Actions`}</Jump></div>}
        </Section>
      </div>

      <Section title={env.dataClass === 'official' ? 'Budget execution' : 'Budget execution (illustrative)'} subtitle={env.dataClass === 'official' ? 'Only recorded allocated and utilized amounts. Ratios use only lines holding both values; missing is not zero.' : 'Synthetic execution amounts on selected lines; ratios use only lines holding both values.'} right={<BasisChip basis={BASIS.budgetExecution} />}>
        {hasExec ? (
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
            <div className="xl:col-span-2 grid grid-cols-1 md:grid-cols-3 xl:grid-cols-1 gap-4 content-start">
              <div className="flex items-center gap-4">
                <Ring n={Math.round(b.allocation.allocated)} total={Math.round(b.allocation.planned)} color="#3B82F6" size={104}><span className="text-xl font-semibold tabular-nums text-foreground" data-figure="b-allocation">{fmtPct(b.allocation.ratio, 0)}</span><span className="text-[9px] text-muted-foreground">allocated</span></Ring>
                <div className="text-[11px] text-muted-foreground leading-snug"><span className="text-foreground font-semibold">Allocation ratio</span><br />{fmtUSD(b.allocation.allocated)} allocated of {fmtUSD(b.allocation.planned)} planned<br />on <span className="tabular-nums text-foreground">{b.allocation.lines}</span> fixed lines holding both values</div>
              </div>
              <div className="flex items-center gap-4">
                <Ring n={Math.round(b.utilization.utilized)} total={Math.round(b.utilization.allocated)} color="#14B8A6" size={104}><span className="text-xl font-semibold tabular-nums text-foreground" data-figure="b-utilization">{fmtPct(b.utilization.ratio, 0)}</span><span className="text-[9px] text-muted-foreground">utilized</span></Ring>
                <div className="text-[11px] text-muted-foreground leading-snug"><span className="text-foreground font-semibold">Utilization ratio</span><br />{fmtUSD(b.utilization.utilized)} utilized of {fmtUSD(b.utilization.allocated)} allocated<br />on <span className="tabular-nums text-foreground">{b.utilization.lines}</span> lines · {b.utilization.zeroAllocatedLines} with $0 allocated left out · {b.utilization.overspentLines} above allocation</div>
              </div>
              <div className="flex items-center justify-between rounded-md border border-border/50 px-3 py-2"><div className="text-[11px] text-muted-foreground">Utilization ratio by quarter<br /><span className="text-[10px]">{util.filter((u) => u.utilization !== null).map((u) => `${u.label.split(' ')[0]} ${Math.round(u.utilization!)}%`).join(' · ') || 'no figure'}</span></div><Spark values={util.map((u) => u.utilization)} color="#14B8A6" width={110} height={34} max={Math.max(100, ...util.map((u) => u.utilization ?? 0))} /></div>
            </div>
            <div className="xl:col-span-3 overflow-x-auto">
              <table className="w-full text-xs min-w-[520px]">
                <thead><tr className="text-[10px] uppercase tracking-wide text-muted-foreground text-left"><th className="py-1.5 pr-2 font-medium">Step</th><th className="py-1.5 pr-2 font-medium">Year</th><th className="py-1.5 pr-2 font-medium text-right">Planned</th><th className="py-1.5 pr-2 font-medium text-right">Allocated <Explanation label="Allocated amounts">{env.dataClass === 'official' ? 'Recorded amounts. Missing allocation forms no ratio.' : 'Synthetic illustrative amounts. Nothing allocated means no ratio is formed.'}</Explanation></th><th className="py-1.5 pr-2 font-medium text-right">Utilized</th><th className="py-1.5 font-medium w-32">Utilized of allocated</th></tr></thead>
                <tbody>
                  {exec.map((x) => { const r = x.allocated && x.utilized !== null ? (x.utilized / x.allocated) * 100 : null; return (
                    <tr key={x.line.id} onClick={() => set({ item: x.stepId })} className="border-t border-border/40 cursor-pointer hover:bg-muted/30">
                      <td className="py-1.5 pr-2 font-mono tabular-nums text-muted-foreground">{x.stepCode}</td><td className="py-1.5 pr-2 tabular-nums">Y{x.line.planYear}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums text-foreground">{fmtUSD(x.planned, false)}</td><td className="py-1.5 pr-2 text-right tabular-nums text-amber-600 dark:text-amber-400">{fmtUSD(x.allocated, false)}</td><td className="py-1.5 pr-2 text-right tabular-nums text-amber-600 dark:text-amber-400">{fmtUSD(x.utilized, false)}</td>
                      <td className="py-1.5"><div className="flex items-center gap-2"><div className="flex-1"><HBar value={r === null ? null : Math.min(100, r)} color={r !== null && r > 100 ? '#EF4444' : '#14B8A6'} height={6} /></div><span className="w-10 shrink-0 text-right tabular-nums text-[11px] text-muted-foreground">{r === null ? 'n/a' : `${Math.round(r)}%`}</span></div></td>
                    </tr>
                  ); })}
                </tbody>
              </table>
            </div>
          </div>
        ) : <EmptyNote>No allocated or utilized amount is attached to a line in this view, so no execution ratio is formed.</EmptyNote>}
      </Section>
    </div>
  );
}

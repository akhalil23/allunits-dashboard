/** Healthcare V3 — Goals Overview: the seven Goals side by side, and every Action as a tile. */
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { ChevronRight, User } from 'lucide-react';
import { actionRows, BASIS, BUDGET_CLASS_LABEL, BUDGET_CLASSES, pctOf, summarize } from '@/lib/healthcare/calc';
import { BUDGET_CLASS_COLOR, fmtPct, fmtUSD, NOT_REPORTED_FILL, STATUS_COLOR } from '@/lib/healthcare/status';
import { BasisChip, ClassChip, NarrativeOnlyNote, ProgressMeter, Section, StatusBar } from '../parts';
import type { HcView } from '../use-hc-view';
import { AXIS, GRID, HatchDefs, MixBar, TIP } from '../viz';

const METRICS = [
  { id: 'progress', label: 'Reported progress', color: '#10B981' },
  { id: 'submission', label: 'Submission coverage', color: '#3B82F6' },
  { id: 'measured', label: 'Indicators measured', color: '#14B8A6' },
] as const;
type MetricId = (typeof METRICS)[number]['id'];

export default function StrategicGoalsOverview({ view }: { view: HcView }) {
  const { env, previous, agg, model, set } = view;
  if (!env) return null;
  const metric = (METRICS.find((m) => m.id === view.get('gm')) ?? METRICS[0]);
  const prev = previous && previous.period.reportingMode !== 'narrative-only' ? previous : null;
  const goals = env.body.goals.filter((g) => agg.goal === undefined || g.code === agg.goal);
  const rows = goals.map((g) => ({ g, s: summarize(env, { ...agg, goal: g.code }, model), p: prev ? summarize(prev, { ...agg, goal: g.code }, model) : null }));
  const val = (s: ReturnType<typeof summarize>, id: MetricId): number | null => (id === 'progress' ? s.progress.mean : id === 'submission' ? (env.period.reportingMode === 'narrative-only' ? null : pctOf(s.coverage.submission)) : s.kpi.total ? (s.kpi.byState.measured / s.kpi.total) * 100 : null);
  const basisText = (s: ReturnType<typeof summarize>, id: MetricId) => (id === 'progress' ? `${s.progress.counted} of ${s.progress.total} Steps reporting` : id === 'submission' ? `${s.coverage.submission.n} of ${s.coverage.submission.total} obligations` : `${s.kpi.byState.measured} of ${s.kpi.total} indicators`);
  const chart = rows.map(({ g, s, p }) => { const v = val(s, metric.id); const b = p ? val(p, metric.id) : null; return { code: g.code, name: `G${g.code}`, value: v === null ? null : +v.toFixed(1), none: v === null ? 100 : null, before: b === null ? null : +b.toFixed(1), basis: basisText(s, metric.id) }; });
  const actions = actionRows(env, agg, model);
  const narrative = env.period.reportingMode === 'narrative-only';

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="tab-goals">
      {narrative && <NarrativeOnlyNote label={env.period.label} narrativeItems={summarize(env, agg, model).coverage.narrativeItems} />}

      <Section title="Goal comparison" subtitle={`${metric.label} for each Goal${prev ? `, with ${prev.period.label} beside it in grey` : ''}. A hatched column means nothing was reported. Select a column to open the Goal.`}
        right={<div className="flex flex-wrap items-center rounded-lg border border-border/70 bg-background/60 p-0.5" role="group" aria-label="Comparison measure">{METRICS.map((m) => <button key={m.id} type="button" aria-pressed={m.id === metric.id} onClick={() => set({ gm: m.id === 'progress' ? null : m.id })} className={`px-2 py-1 rounded-md text-[11px] ${m.id === metric.id ? 'bg-muted text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}>{m.label}</button>)}</div>}>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 10, right: 8, left: -14, bottom: 0 }} barGap={2}>
              <HatchDefs />
              <CartesianGrid {...GRID} vertical={false} /><XAxis dataKey="name" {...AXIS} /><YAxis domain={[0, 100]} {...AXIS} tickFormatter={(v) => `${v}%`} />
              <ChartTooltip {...TIP} formatter={(v: number, n: string, x: { payload?: (typeof chart)[number] }) => (n === 'none' ? ['Not reported', metric.label] : n === 'before' ? [`${v}%`, prev?.period.label ?? 'Previous quarter'] : [`${v}% · ${x.payload?.basis}`, metric.label])} />
              {prev && <Bar dataKey="before" fill="#94A3B8" fillOpacity={0.45} radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false} />}
              <Bar dataKey="value" stackId="a" radius={[3, 3, 0, 0]} maxBarSize={44} isAnimationActive={false} className="cursor-pointer" onClick={(d: { code?: number }) => d?.code && set({ tab: 'explorer', goal: d.code, action: null })}>
                {chart.map((c) => <Cell key={c.code} fill={metric.color} />)}
              </Bar>
              <Bar dataKey="none" stackId="a" fill="url(#hc-hatch)" stroke="rgba(148,163,184,0.5)" strokeDasharray="3 3" maxBarSize={44} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-1 flex items-center gap-2"><ClassChip kind="derived" from={['institutional', 'synthetic']} /><span className="text-[11px] text-muted-foreground">Goals differ in size, so each figure is shown with its own count in the table below.</span></div>
      </Section>

      <Section title="The seven Goals" subtitle="Reported progress, reporting state, the three reported signal counts, planned budget and indicators. A row opens the Goal Explorer." right={<BasisChip basis={BASIS.progress} />}>
        <div className="space-y-2">
          {rows.map(({ g, s }) => {
            const lineParts = BUDGET_CLASSES.filter((c) => c !== 'missing_line').map((c) => ({ key: c, label: BUDGET_CLASS_LABEL[c], value: s.budget.byClass[c].lines, color: BUDGET_CLASS_COLOR[c] }));
            return (
              <button key={g.id} type="button" onClick={() => set({ tab: 'explorer', goal: g.code, action: null })} data-goal-row={g.code}
                className="w-full text-left rounded-lg border border-border/60 bg-background/40 p-3 hover:border-emerald-500/50 hover:bg-muted/20 transition-colors">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-center">
                  <div className="md:col-span-3 min-w-0">
                    <div className="flex items-center gap-2"><span className="rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-bold px-1.5 py-0.5 tabular-nums">G{g.code}</span><span className="text-[10px] text-muted-foreground tabular-nums">{s.actions} Actions · {s.steps} Steps · {s.tracks} Tracks</span></div>
                    <div className="mt-1 text-sm font-medium text-foreground leading-snug line-clamp-2">{g.title}</div>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><User className="w-3 h-3 shrink-0" /><span className="truncate">Champion: {g.champion ?? 'not recorded'}</span></div>
                  </div>
                  <div className="md:col-span-2"><ProgressMeter rollup={s.progress} /></div>
                  <div className="md:col-span-3">
                    <StatusBar dist={s.dist} />
                    <div className="mt-1 flex justify-between text-[10px] text-muted-foreground tabular-nums"><span>{s.coverage.submission.n} of {s.coverage.submission.total} obligations updated</span><span>SPOC {s.coverage.spoc.n}/{s.coverage.spoc.total}</span></div>
                  </div>
                  <div className="md:col-span-1 grid grid-cols-3 md:grid-cols-1 gap-x-2 gap-y-0.5 text-[11px] tabular-nums">
                    <span><span className="font-semibold" style={{ color: STATUS_COLOR['At Risk'] }}>{s.reportedAtRisk}</span> <span className="text-muted-foreground">At Risk</span></span>
                    <span><span className="font-semibold" style={{ color: STATUS_COLOR.Blocked }}>{s.blockedStatus}</span> <span className="text-muted-foreground">Blocked</span></span>
                    <span><span className="font-semibold text-foreground">{s.blockerFlags}</span> <span className="text-muted-foreground">{s.blockerFlags === 1 ? 'flag' : 'flags'}</span></span>
                  </div>
                  <div className="md:col-span-2 min-w-0">
                    <div className="flex items-baseline justify-between"><span className="text-sm font-semibold tabular-nums text-foreground">{fmtUSD(s.budget.knownFixed)}</span><span className="text-[10px] text-muted-foreground">known fixed</span></div>
                    <div className="mt-1"><MixBar parts={lineParts} height={8} unit=" lines" /></div>
                    <div className="mt-1 text-[10px] text-muted-foreground tabular-nums truncate" title="Budget lines recorded, and Steps with no line recorded">{s.budget.lines} line{s.budget.lines === 1 ? '' : 's'} · {s.budget.byClass.missing_line.steps} Step{s.budget.byClass.missing_line.steps === 1 ? '' : 's'} without a line</div>
                  </div>
                  <div className="md:col-span-1 flex items-center justify-between md:justify-end gap-2">
                    <span className="text-[11px] text-muted-foreground tabular-nums text-right"><span className="font-semibold text-foreground">{s.kpi.byState.measured}</span>/{s.kpi.total}<br className="hidden md:block" /> <span>measured</span></span>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Every Action at a glance" subtitle="One tile per Action: its own Step-balanced reported progress (deeper green = higher), with the SPOC-reported figure beside it. Hatched = no Step reported a value." right={<BasisChip basis={BASIS.progress} />}>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-2">
          {actions.map(({ goal, action, progress, spocProgress, dist }) => {
            const m = progress.mean;
            return (
              <button key={action.id} type="button" title={action.title} onClick={() => set({ tab: 'explorer', goal: goal.code, action: action.code })} data-action-tile={action.code}
                className="rounded-md border border-border/60 p-2 text-left hover:border-emerald-500/60 transition-colors" style={m === null ? { background: NOT_REPORTED_FILL } : { background: `rgba(16,185,129,${0.08 + (m / 100) * 0.5})` }}>
                <div className="flex items-baseline justify-between"><span className="text-[11px] font-bold tabular-nums text-foreground">{action.code}</span><span className="text-[9px] text-muted-foreground tabular-nums">{progress.counted}/{progress.total}</span></div>
                <div className={`mt-0.5 tabular-nums leading-none ${m === null ? 'text-[11px] italic text-muted-foreground py-1' : 'text-lg font-semibold text-foreground'}`}>{fmtPct(m, 0)}</div>
                <div className="mt-1 text-[9px] text-muted-foreground tabular-nums">SPOC: {spocProgress === null ? 'not reported' : `${spocProgress}%`}</div>
                <div className="mt-1"><StatusBar dist={dist} height={4} /></div>
              </button>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

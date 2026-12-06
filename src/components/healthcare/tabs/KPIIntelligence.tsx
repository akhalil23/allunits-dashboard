/**
 * Healthcare V3 — KPI Intelligence. Indicators at Action, Step and Track level with their verbatim wording.
 * Attainment is stated only against synthetic illustrative targets, labelled; never for an institutional indicator.
 */
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { achievementSummary, ATTAINMENT_LABEL, BASIS, illustrativeAchievement, indicatorRows, indicatorTrend, KPI_STATE_LABEL, kpiReadiness, kpiSummary, PARTIAL_SHARE_LABEL, periodSeries, trendDelta, type KpiState } from '@/lib/healthcare/calc';
import { ATTAINMENT_COLOR, KPI_STATE_COLOR } from '@/lib/healthcare/status';
import { KpiStatePill } from '../ItemDetail';
import { BasisChip, ClassChip, EmptyNote, NarrativeOnlyNote, Section, Stat } from '../parts';
import type { HcView } from '../use-hc-view';
import { AXIS, GRID, HatchDefs, HBar, MixBar, MixLegend, Spark, TIP } from '../viz';

const STATES = Object.keys(KPI_STATE_LABEL) as KpiState[];
const LEVELS = ['action', 'step', 'track'] as const;
const parts = (by: Record<KpiState, number>) => STATES.map((k) => ({ key: k, label: KPI_STATE_LABEL[k], value: by[k], color: KPI_STATE_COLOR[k], hatched: k === 'no_result' }));

export default function KPIIntelligence({ view }: { view: HcView }) {
  const { env, periods, agg, model, set } = view; const [shown, setShown] = useState(20);
  if (!env) return null;
  const rows = indicatorRows(env, agg); const s = kpiSummary(rows); const ready = kpiReadiness(rows); const ach = achievementSummary(rows);
  const q = (view.get('kq') ?? '').trim().toLowerCase(); const ks = view.get('ks') as KpiState | null;
  const filtered = rows.filter((r) => (!ks || r.state === ks) && (!q || r.indicator.wording.toLowerCase().includes(q) || r.ownerCode.toLowerCase().includes(q) || r.ownerTitle.toLowerCase().includes(q)));
  const byLevel = LEVELS.map((l) => ({ l, s: kpiSummary(rows.filter((r) => r.indicator.level === l)) }));
  const byGoal = env.body.goals.filter((g) => agg.goal === undefined || g.code === agg.goal).map((g) => ({ g, s: kpiSummary(rows.filter((r) => r.goalCode === g.code)) }));
  const series = periodSeries(periods, agg, model).map((p) => ({ key: p.key, label: p.label, ...(p.structured ? p.kpi : { narrative: s.total }) }));
  const targets = rows.filter((r) => r.indicator.illustrativeTarget);
  const redefined = rows.filter((r) => r.indicator.versions.length > 1);
  const narrative = env.period.reportingMode === 'narrative-only';
  const attainmentParts = [
    { key: 'met', label: ATTAINMENT_LABEL.met, value: ach.met, color: ATTAINMENT_COLOR.met },
    { key: 'partial', label: ATTAINMENT_LABEL.partial, value: ach.partial, color: ATTAINMENT_COLOR.partial },
    { key: 'not_met', label: ATTAINMENT_LABEL.not_met, value: ach.notMet, color: ATTAINMENT_COLOR.not_met },
    { key: 'none', label: 'No measured value', value: ach.noMeasuredValue, color: '#64748B', hatched: true },
  ];

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="tab-kpi">
      {narrative && <NarrativeOnlyNote label={env.period.label} narrativeItems={0} />}

      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat figure="kpi-total" label="Indicators" value={String(s.total)} sub={<>{s.byLevel.action} Action · {s.byLevel.step} Step · {s.byLevel.track} Track</>} chip={<ClassChip kind="institutional" />} tooltip="Every indicator recorded in the plan, at the level it belongs to. Wording is shown exactly as recorded." />
        <Stat figure="kpi-measured" label="Measured this quarter" value={narrative ? 'No result' : String(s.byState.measured)} muted={narrative} color={KPI_STATE_COLOR.measured} sub={<>of {s.total} indicators hold a measured result</>} chip={<BasisChip compact basis={BASIS.kpi} />} onClick={() => set({ ks: 'measured' })} tooltip="Indicators whose result for the quarter is Measured. A count of results, not a judgement of performance." />
        <Stat figure="kpi-no-result" label="No Result" value={String(s.byState.no_result)} color="#94A3B8" sub="No result recorded for the quarter (not the same as Not Measured)" chip={<BasisChip compact basis={BASIS.kpi} />} onClick={() => set({ ks: 'no_result' })} tooltip="Not Measured and Not Applicable are answers given by the reporter. No Result means nothing was recorded." />
        <Stat figure="kpi-institutional-targets" label="Institutional targets on record" value={s.withInstitutionalTarget ? String(s.withInstitutionalTarget) : 'None'} muted={!s.withInstitutionalTarget} sub="Structured target fields are empty in the approved baseline, so institutional attainment is not calculated" chip={<ClassChip kind="institutional" />} tooltip="Attainment needs a validated target. None is recorded, so none is stated." />
        <Stat figure="kpi-illustrative-met" label={env.dataClass === 'official' ? 'Institutional attainment' : 'Illustrative targets met'} value={env.dataClass === 'official' ? 'Disabled' : `${ach.met} of ${ach.targets}`} muted={env.dataClass === 'official'} color={ATTAINMENT_COLOR.met} sub={<><span data-figure="kpi-illustrative-partial">{ach.partial}</span> partially met · <span data-figure="kpi-illustrative-not-met">{ach.notMet}</span> not met · <span data-figure="kpi-illustrative-no-value">{ach.noMeasuredValue}</span> without a measured value. Invented for the demonstration.</>} chip={<BasisChip compact basis={BASIS.achievement} />} tooltip="Targets attached to a few indicators by the demonstration scenario, to show what attainment would look like. They are not institutional." />
        <Stat figure="kpi-redefined" label="Redefined indicators" value={String(s.redefined)} color="#A78BFA" sub="Hold more than one definition version; results are compared only inside a version" chip={<ClassChip kind="institutional" />} tooltip="When an indicator is redefined, earlier results stay tied to the earlier wording." />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-2" title="Result states" subtitle="Four states. Measured, Not Measured and Not Applicable are recorded answers; No Result (hatched) means nothing was recorded." right={<BasisChip basis={BASIS.kpi} />}>
          <MixBar parts={parts(s.byState)} height={22} onPick={(k) => set({ ks: ks === k ? null : k })} />
          <div className="mt-3"><MixLegend parts={parts(s.byState)} onPick={(k) => set({ ks: ks === k ? null : k })} /></div>
          <div className="mt-4 space-y-2.5">
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">By level</div>
            {byLevel.map(({ l, s: ls }) => (
              <button key={l} type="button" onClick={() => set({ level: l === 'track' ? 'track' : 'step' })} className="w-full grid grid-cols-[72px_1fr_auto] items-center gap-3 text-left rounded px-1 py-0.5 hover:bg-muted/40">
                <span className="text-xs capitalize text-foreground">{l}</span><MixBar parts={parts(ls.byState)} height={12} /><span className="text-[11px] tabular-nums text-muted-foreground">{ls.byState.measured}/{ls.total}</span>
              </button>
            ))}
          </div>
        </Section>

        <Section className="lg:col-span-3" title="Result states by quarter" subtitle="The same indicators in each quarter. Narrative-only quarters hold no result and are drawn hatched. Select a column to open that quarter." right={<BasisChip basis={BASIS.kpi} />}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 10, right: 8, left: -14, bottom: 0 }} onClick={(e: { activeLabel?: string }) => { const k = series.find((x) => x.label === e?.activeLabel)?.key; if (k) set({ q: k }); }} className="cursor-pointer">
                <HatchDefs /><CartesianGrid {...GRID} vertical={false} /><XAxis dataKey="label" {...AXIS} /><YAxis {...AXIS} allowDecimals={false} />
                <ChartTooltip {...TIP} formatter={(v: number, n: string) => [v, n === 'narrative' ? 'Narrative-only quarter (no result)' : KPI_STATE_LABEL[n as KpiState]]} />
                {(['measured', 'not_measured', 'not_applicable'] as const).map((k) => <Bar key={k} dataKey={k} stackId="k" fill={KPI_STATE_COLOR[k]} maxBarSize={56} isAnimationActive={false} />)}
                <Bar dataKey="no_result" stackId="k" fill="url(#hc-hatch)" maxBarSize={56} isAnimationActive={false} />
                <Bar dataKey="narrative" stackId="k" fill="url(#hc-hatch)" stroke="rgba(148,163,184,0.6)" strokeDasharray="4 3" maxBarSize={56} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-3" title="Result states by Goal" subtitle="Each Goal's indicators by result state. Select a Goal to narrow every tab to it." right={<BasisChip basis={BASIS.kpi} />}>
          <div className="space-y-2.5">
            {byGoal.map(({ g, s: gs }) => (
              <button key={g.id} type="button" onClick={() => set({ goal: g.code, action: null })} title={g.title} className="w-full grid grid-cols-[36px_1fr_auto] items-center gap-3 text-left rounded px-1 py-1 hover:bg-muted/40">
                <span className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">G{g.code}</span>
                <MixBar parts={parts(gs.byState)} height={14} />
                <span className="text-[11px] tabular-nums text-muted-foreground w-28 text-right whitespace-nowrap">{gs.byState.measured} of {gs.total} measured</span>
              </button>
            ))}
          </div>
        </Section>

        <Section className="lg:col-span-2" title="What is on record for the indicators" subtitle="Readiness of the definitions themselves, before any result." right={<ClassChip kind="institutional" />}>
          <div className="space-y-2.5">
            {([
              ['Wording recorded', ready.withWording, '#10B981'], ['Marked measurable', ready.measurableYes, '#14B8A6'], ['Structured target recorded', ready.structuredTarget, '#3B82F6'],
              ['Baseline value recorded', ready.baseline, '#3B82F6'], ['Definition under review', ready.needsReview, '#F97316'], ['Redefined at least once', ready.redefined, '#A78BFA'],
            ] as const).map(([label, n, color]) => (
              <div key={label}><div className="flex justify-between text-xs"><span className="text-foreground">{label}</span><span className="tabular-nums text-muted-foreground"><span className="font-semibold text-foreground">{n}</span> of {ready.total}</span></div><div className="mt-1"><HBar value={ready.total ? (n / ready.total) * 100 : null} color={color} height={6} /></div></div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">With no structured target on record, attainment, On/Below Target and target-based scoring stay disabled for institutional indicators.</p>
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {env.dataClass !== 'official' && <Section title={`Illustrative attainment (${targets.length} indicators)`} subtitle="A preview of attainment using targets invented for the demonstration. The marker is the illustrative target; the bar is the measured value." right={<BasisChip basis={BASIS.achievement} />}>
          <div className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">Not institutional. These targets do not exist in the plan and must not be quoted as performance.</div>
          {targets.length ? (
            <div className="space-y-1">
              <div className="mb-3" data-testid="attainment-mix">
                <MixBar height={16} parts={attainmentParts} />
                <div className="mt-2"><MixLegend parts={attainmentParts} /></div>
                <p className="mt-1.5 text-[10px] text-muted-foreground">Partially met: the measured value is at least {PARTIAL_SHARE_LABEL} of the way to the illustrative target. Hatched: no measured value this quarter.</p>
              </div>
              {targets.map((r) => { const t = r.indicator.illustrativeTarget!; const a = illustrativeAchievement(r.indicator); const scale = Math.max(t.value, a?.value ?? 0) * 1.15 || 1; return (
                <button key={r.indicator.id} type="button" onClick={() => set({ item: `ind:${r.indicator.id}` })} className="w-full grid grid-cols-[52px_1fr_92px] items-center gap-2.5 rounded px-1.5 py-1.5 text-left hover:bg-muted/40">
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground">{r.ownerCode}</span>
                  <span className="min-w-0"><span className="block text-[11px] text-foreground truncate">{r.indicator.wording}</span><span className="block mt-1"><HBar value={a ? (a.value / scale) * 100 : null} previous={(t.value / scale) * 100} color={a ? ATTAINMENT_COLOR[a.band] : '#94A3B8'} height={6} /></span></span>
                  <span className="text-right text-[10px] tabular-nums leading-tight">{a ? <><span className="font-semibold" style={{ color: ATTAINMENT_COLOR[a.band] }}>{ATTAINMENT_LABEL[a.band]}</span><br /><span className="text-muted-foreground">{a.value} vs {t.condition === 'at_least' ? '≥' : '≤'} {t.value}</span></> : <span className="italic text-muted-foreground">no measured value</span>}</span>
                </button>
              ); })}
            </div>
          ) : <EmptyNote>No illustrative target falls inside this view.</EmptyNote>}
        </Section>}

        <Section title={`Redefined indicators (${redefined.length})`} subtitle="Results are shown by quarter; a change is stated only when both quarters were measured under the same version." right={<ClassChip kind="derived" from={['institutional', 'synthetic']} />}>
          {redefined.length ? (
            <div className="space-y-1">
              {redefined.map((r) => { const trend = indicatorTrend(periods, r.indicator.id); const d = trendDelta(trend.filter((t) => t.periodKey <= env.period.key)); const mx = Math.max(1, ...trend.map((t) => t.value ?? 0)); return (
                <button key={r.indicator.id} type="button" onClick={() => set({ item: `ind:${r.indicator.id}` })} className="w-full grid grid-cols-[52px_1fr_auto_auto] items-center gap-2.5 rounded px-1.5 py-1.5 text-left hover:bg-muted/40">
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground">{r.ownerCode}</span>
                  <span className="min-w-0"><span className="block text-[11px] text-foreground truncate">{r.indicator.wording}</span><span className="block text-[10px] text-muted-foreground">Version {r.indicator.versionNumber} of {r.indicator.versions.length} in force · {trend.map((t) => `v${t.versionNumber}`).join(' → ')}</span></span>
                  <Spark values={trend.map((t) => t.value)} groups={trend.map((t) => t.versionNumber)} max={mx * 1.1} color="#A78BFA" width={72} height={24} />
                  <span className="w-28 text-right text-[10px] tabular-nums text-muted-foreground">{d === null ? 'not comparable' : `${d > 0 ? '+' : ''}${d} on previous`}</span>
                </button>
              ); })}
            </div>
          ) : <EmptyNote>No redefined indicator falls inside this view.</EmptyNote>}
        </Section>
      </div>

      <Section title="Indicator catalogue" subtitle={`${filtered.length} of ${rows.length} indicators. Wording exactly as recorded. A row opens the indicator with its versions and trend.`} right={<ClassChip kind="institutional" />}>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" /><Input aria-label="Search indicators" value={view.get('kq') ?? ''} onChange={(e) => set({ kq: e.target.value || null })} placeholder="Search wording or code…" className="h-8 pl-8 text-xs bg-background/60" /></div>
          <div className="flex items-center rounded-lg border border-border/70 bg-background/60 p-0.5" role="group" aria-label="Result state">
            <button type="button" aria-pressed={!ks} onClick={() => set({ ks: null })} className={`px-2 py-1 rounded-md text-[11px] ${!ks ? 'bg-muted text-foreground font-semibold' : 'text-muted-foreground'}`}>All</button>
            {STATES.map((k) => <button key={k} type="button" aria-pressed={ks === k} onClick={() => set({ ks: k })} className={`px-2 py-1 rounded-md text-[11px] ${ks === k ? 'bg-muted text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}>{KPI_STATE_LABEL[k]}</button>)}
          </div>
        </div>
        {filtered.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[640px]">
              <thead><tr className="text-[10px] uppercase tracking-wide text-muted-foreground text-left"><th className="py-1.5 pr-3 font-medium w-16">Code</th><th className="py-1.5 pr-3 font-medium w-16">Level</th><th className="py-1.5 pr-3 font-medium">Indicator, as recorded</th><th className="py-1.5 pr-3 font-medium w-16">Version</th><th className="py-1.5 pr-3 font-medium w-28">Result state</th><th className="py-1.5 font-medium w-16 text-right">Value</th></tr></thead>
              <tbody>
                {filtered.slice(0, shown).map((r) => (
                  <tr key={r.indicator.id} onClick={() => set({ item: `ind:${r.indicator.id}` })} className="border-t border-border/40 cursor-pointer hover:bg-muted/30" data-kpi-row>
                    <td className="py-1.5 pr-3 font-mono tabular-nums text-muted-foreground">{r.ownerCode}</td>
                    <td className="py-1.5 pr-3 capitalize text-muted-foreground">{r.indicator.level}</td>
                    <td className="py-1.5 pr-3 text-foreground"><span className="line-clamp-2">{r.indicator.wording}</span></td>
                    <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">v{r.indicator.versionNumber}{r.indicator.versions.length > 1 ? ` of ${r.indicator.versions.length}` : ''}</td>
                    <td className="py-1.5 pr-3"><KpiStatePill state={r.state} /></td>
                    <td className="py-1.5 text-right tabular-nums text-foreground">{r.indicator.result?.state === 'measured' && r.indicator.result.value !== null ? r.indicator.result.value : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > shown && <button type="button" onClick={() => setShown((n) => n + 40)} className="mt-3 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline">Show more ({filtered.length - shown} remaining)</button>}
          </div>
        ) : <EmptyNote>No indicator matches the search and filters.</EmptyNote>}
      </Section>
    </div>
  );
}

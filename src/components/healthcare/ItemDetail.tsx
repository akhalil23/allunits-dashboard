/** Record drill-downs shared by every tab: the list behind a figure, and the detail of a Step, Track or indicator. */
import { ChevronRight, Layers, ListTree, Ruler } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  ATTAINMENT_LABEL, BUDGET_CLASS_LABEL, classifyLine, findIndicator, findItem, illustrativeAchievement, indicatorTrend, itemHistory, KPI_STATE_LABEL, kpiState, namedList,
  blockerDurationKnown, quartersStanding, stepLines, stepProgress, trendDelta, type Item, type KpiRow,
} from '@/lib/healthcare/calc';
import type { Indicator, Step, Track } from '@/lib/healthcare/contract/types';
import { ATTAINMENT_COLOR, BUDGET_CLASS_COLOR, fmtPct, fmtUSD, KPI_STATE_COLOR, priorityLabel, quarterShort } from '@/lib/healthcare/status';
import DataRibbon from './DataRibbon';
import { ClassChip, EmptyNote, ItemTable, StatusPill } from './parts';
import type { HcView } from './use-hc-view';
import { AXIS, GRID, Kv, TIP } from './viz';

const flag = (f: boolean | null) => (f === null ? 'Not known for this quarter' : f ? 'Yes' : 'No');
const Block = ({ title, chip, children }: { title: string; chip?: React.ReactNode; children: React.ReactNode }) => (
  <section className="rounded-lg border border-border/60 bg-card/60 p-3">
    <div className="flex items-center justify-between gap-2 mb-2"><h4 className="text-xs font-semibold uppercase tracking-wide text-foreground">{title}</h4>{chip}</div>
    {children}
  </section>
);

export function KpiStatePill({ state }: { state: keyof typeof KPI_STATE_COLOR }) {
  const none = state === 'no_result';
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${none ? 'border border-dashed border-slate-400/60 text-muted-foreground italic' : ''}`} style={none ? undefined : { background: `${KPI_STATE_COLOR[state]}22`, color: KPI_STATE_COLOR[state], border: `1px solid ${KPI_STATE_COLOR[state]}55` }}>{KPI_STATE_LABEL[state]}</span>;
}

export function IndicatorLine({ ind, onOpen }: { ind: Indicator; onOpen: (id: string) => void }) {
  const a = illustrativeAchievement(ind);
  return (
    <button type="button" onClick={() => onOpen(`ind:${ind.id}`)} className="w-full text-left rounded-md border border-border/50 bg-background/40 px-2.5 py-2 hover:border-emerald-500/50 hover:bg-muted/30 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-foreground leading-snug line-clamp-2">{ind.wording}</p>
        <KpiStatePill state={kpiState(ind)} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
        <span className="capitalize">{ind.level} indicator</span><span>· version {ind.versionNumber}{ind.versions.length > 1 ? ` of ${ind.versions.length}` : ''}</span>
        {ind.result?.state === 'measured' && ind.result.value !== null && <span>· value {ind.result.value}</span>}
        {ind.result?.milestoneState && <span>· milestone: {ind.result.milestoneState}</span>}
        {a && <span style={{ color: ATTAINMENT_COLOR[a.band] }}>· illustrative target {ATTAINMENT_LABEL[a.band].toLowerCase()}</span>}
      </div>
    </button>
  );
}

function IndicatorDetail({ row, view }: { row: KpiRow; view: HcView }) {
  const ind = row.indicator; const trend = indicatorTrend(view.periods, ind.id); const delta = trendDelta(trend.filter((t) => t.periodKey <= view.env!.period.key));
  const a = illustrativeAchievement(ind); const t = ind.illustrativeTarget;
  const data = trend.map((p) => ({ label: p.label, value: p.value, version: p.versionNumber }));
  const breaks = trend.filter((p, i) => i > 0 && p.versionNumber !== trend[i - 1].versionNumber).map((p) => p.label);
  return (
    <div className="space-y-3">
      <Block title="Indicator as recorded" chip={<ClassChip kind="institutional" />}>
        <p className="text-sm text-foreground leading-relaxed" data-testid="indicator-wording">{ind.wording}</p>
        <div className="mt-2">
          <Kv k="Belongs to">{row.ownerCode} · <span className="capitalize">{ind.level}</span> level</Kv>
          <Kv k="Version in force this quarter">{ind.versionNumber} of {ind.versions.length}</Kv>
          <Kv k="Structured target on record">{ind.targetValue === null ? 'None recorded' : `${ind.targetCondition ?? ''} ${ind.targetValue} ${ind.targetUnit ?? ''}`}</Kv>
          <Kv k="Definition under review">{ind.needsReview ? 'Yes' : 'No'}</Kv>
        </div>
      </Block>
      <Block title="Result this quarter" chip={<ClassChip kind="synthetic" />}>
        <div className="flex items-center gap-3 mb-1"><KpiStatePill state={row.state} />{ind.result?.state === 'measured' && ind.result.value !== null && <span className="text-2xl font-semibold tabular-nums text-foreground">{ind.result.value}{t ? <span className="text-xs text-muted-foreground font-normal"> {t.unit}</span> : null}</span>}</div>
        <Kv k="Milestone state">{ind.result?.milestoneState ?? 'Not recorded'}</Kv>
        <Kv k="Change on the previous quarter">{delta === null ? 'Not comparable (no earlier value under the same version)' : `${delta > 0 ? '+' : ''}${delta}`}</Kv>
      </Block>
      <Block title="Illustrative target" chip={<ClassChip kind="synthetic" />}>
        {t ? (
          <>
            <Kv k="Target (illustrative, not institutional)">{t.condition === 'at_least' ? 'At least' : 'At most'} {t.value} {t.unit}</Kv>
            <Kv k="Attainment against the illustrative target">{a ? <span className="font-semibold" style={{ color: ATTAINMENT_COLOR[a.band] }}>{ATTAINMENT_LABEL[a.band]} ({a.value} against {a.target})</span> : 'No measured value this quarter'}</Kv>
            <p className="mt-2 text-[11px] text-muted-foreground">This target was invented for the demonstration. No institutional target exists for this indicator, so no institutional attainment is stated.</p>
          </>
        ) : <p className="text-xs text-muted-foreground">No illustrative target was attached to this indicator, and no institutional target is recorded. Attainment is therefore not calculated.</p>}
      </Block>
      <Block title="Trend across quarters" chip={<ClassChip kind="derived" from={['synthetic']} />}>
        {data.some((d) => d.value !== null) ? (
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid {...GRID} vertical={false} /><XAxis dataKey="label" {...AXIS} /><YAxis {...AXIS} />
                <ChartTooltip {...TIP} formatter={(v: number, _n: string, p: { payload?: { version?: number } }) => [`${v} (version ${p.payload?.version})`, 'Measured value']} />
                {breaks.map((b) => <ReferenceLine key={b} x={b} stroke="#A78BFA" strokeDasharray="4 3" label={{ value: 'new version', fill: '#A78BFA', fontSize: 10, position: 'insideTopRight' }} />)}
                {t && <ReferenceLine y={t.value} stroke="#F59E0B" strokeDasharray="5 4" label={{ value: 'illustrative target', fill: '#F59E0B', fontSize: 10, position: 'insideBottomRight' }} />}
                <Line type="monotone" dataKey="value" stroke={KPI_STATE_COLOR.measured} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : <EmptyNote>No measured value in any quarter.</EmptyNote>}
        <p className="mt-2 text-[11px] text-muted-foreground">Values are comparable only inside the same definition version{breaks.length ? '; the dashed line marks a redefinition' : ''}.</p>
      </Block>
      <Block title="Definition versions" chip={<ClassChip kind="institutional" />}>
        <ol className="space-y-2">
          {ind.versions.map((v) => (
            <li key={v.versionId} className={`rounded-md border px-2.5 py-2 ${v.versionId === ind.versionId ? 'border-emerald-500/50 bg-emerald-500/5' : 'border-border/50'}`}>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground"><span className="font-semibold text-foreground">Version {v.versionNumber}{v.versionId === ind.versionId ? ' · in force this quarter' : ''}</span><span>{v.effectiveFrom ? `from ${quarterShort(v.effectiveFrom)}` : 'from the start'}</span></div>
              <p className="mt-1 text-xs text-foreground leading-snug">{v.wording}</p>
              {v.reason && <p className="mt-1 text-[11px] text-muted-foreground">Reason: {v.reason}</p>}
            </li>
          ))}
        </ol>
      </Block>
    </div>
  );
}

function StepOrTrackDetail({ item, view }: { item: Item; view: HcView }) {
  const env = view.env!; const ref = item.ref; const isStep = item.kind === 'step'; const step = isStep ? (ref as Step) : null;
  const u = item.update; const sp = step ? stepProgress(step) : null; const hist = itemHistory(view.periods, item.id);
  const lines = step ? stepLines(step) : (ref as Track).budget; const text = step ? step.intent : (ref as Track).description;
  const narrativeQuarters = hist.filter((h) => h.narrative).length;
  return (
    <div className="space-y-3">
      <Block title="Plan structure" chip={<ClassChip kind="institutional" />}>
        {text && <p className="text-xs text-foreground leading-relaxed mb-2">{text}</p>}
        <Kv k="Priority">{priorityLabel(item.priority)}</Kv>
        {step && <Kv k="Progress source">{step.progressSource === 'direct' ? 'Direct: the Step reports its own value' : 'Derived: mean of its reporting Tracks'}</Kv>}
        {step && <Kv k="Tracks">{step.tracks.length || 'None'}</Kv>}
        <Kv k="Counts as a reporting obligation">{item.obligation.leafModel ? 'Yes (142 and 156 models)' : item.obligation.stepAndTrackModel ? 'Only in the 156 model (parent Step)' : 'No'}</Kv>
        <Kv k="Named Reporter">{flag(item.assignment.primary)}</Kv>
        <Kv k="Named backup Reporter">{flag(item.assignment.backup)}</Kv>
      </Block>
      <Block title={`Reported for ${env.period.label}`} chip={<ClassChip kind="synthetic" />}>
        <div className="flex items-center gap-3 mb-1.5"><StatusPill status={item.status} />{u && (u.progressPct === null ? <span className="text-xs italic text-muted-foreground" data-testid="detail-progress">No progress value stated in the update</span> : <span className="text-2xl font-semibold tabular-nums text-foreground" data-testid="detail-progress">{u.progressPct}%</span>)}</div>
        {!u && <p className="text-xs text-muted-foreground">No structured update was submitted for this quarter. Nothing is carried forward from an earlier quarter.</p>}
        {u && <Kv k="Submitted">{new Date(u.submittedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</Kv>}
        {sp?.trackDerived && <Kv k="Track-derived progress (separate measure)">{fmtPct(sp.trackDerived.mean)} · {sp.trackDerived.n} of {sp.trackDerived.m} Tracks reporting{sp.trackDerived.min !== null && sp.trackDerived.n < sp.trackDerived.m ? ` · possible range ${sp.trackDerived.min.toFixed(0)}–${sp.trackDerived.max!.toFixed(0)}%` : ''}</Kv>}
        {u?.nextMilestone && <Kv k={`Next milestone${u.milestonePeriod ? ` (${quarterShort(u.milestonePeriod)})` : ''}`}>{u.nextMilestone}</Kv>}
        {u?.blocker && (
          <div className="mt-2 rounded-md border border-red-500/40 bg-red-500/5 px-2.5 py-2 text-xs">
            <div className="font-semibold text-red-500">Blocker flag · {u.blocker.category}{u.blocker.otherLabel ? ` (${u.blocker.otherLabel})` : ''}</div>
            <div className="text-muted-foreground mt-0.5">{blockerDurationKnown(env) ? <>Raised in {quarterShort(u.blocker.raisedInPeriod)} · standing {quartersStanding(u.blocker.raisedInPeriod, env.period.key)} quarter(s)</> : "First-raised quarter is not recorded; duration is not established."}</div>
            {env.dataClass !== 'official' && <p className="text-foreground mt-1">{u.blocker.details}</p>}
          </div>
        )}
      </Block>
      <Block title="Across quarters" chip={<ClassChip kind="synthetic" />}>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${hist.length}, minmax(0, 1fr))` }}>
          {hist.map((h) => (
            <button key={h.periodKey} type="button" onClick={() => view.set({ q: h.periodKey })} className={`rounded-md border px-1.5 py-1.5 text-center hover:border-emerald-500/50 ${h.periodKey === env.period.key ? 'border-emerald-500/60 bg-emerald-500/5' : 'border-border/50'}`}>
              <div className="text-[10px] text-muted-foreground">{h.label}</div>
              {h.structured ? <><div className="text-sm font-semibold tabular-nums text-foreground">{h.progressPct === null ? '—' : `${h.progressPct}%`}</div><div className="text-[9px] leading-tight text-muted-foreground truncate">{h.status}</div></> : <div className="text-[9px] italic text-muted-foreground py-1.5">Narrative only</div>}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Migrated narrative is on file for {narrativeQuarters} quarter{narrativeQuarters === 1 ? '' : 's'} (availability only; the text is not shown and never counts as a submitted report).</p>
      </Block>
      {step && step.tracks.length > 0 && (
        <Block title={`Tracks (${step.tracks.length})`} chip={<Layers className="w-3.5 h-3.5 text-muted-foreground" />}>
          <ItemTable items={step.tracks.map((t) => findItem(env, t.id)!).filter(Boolean)} onOpen={(id) => view.set({ item: id })} max={30} extra={(i) => (i.update ? `Reported ${fmtPct(i.update.progressPct)}` : 'No update this quarter')} />
        </Block>
      )}
      <Block title={`Indicators (${ref.indicators.length})`} chip={<Ruler className="w-3.5 h-3.5 text-muted-foreground" />}>
        {ref.indicators.length ? <div className="space-y-1.5">{ref.indicators.map((i) => <IndicatorLine key={i.id} ind={i} onOpen={(id) => view.set({ item: id })} />)}</div> : <EmptyNote>No indicator is recorded at this level.</EmptyNote>}
      </Block>
      <Block title={`Budget lines (${lines.length})`} chip={<ClassChip kind="institutional" />}>
        {lines.length === 0 ? <EmptyNote>No budget line is recorded. This is not a zero budget.</EmptyNote> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-[10px] uppercase tracking-wide text-muted-foreground text-left"><th className="py-1 pr-2 font-medium">Year</th><th className="py-1 pr-2 font-medium">Classification</th><th className="py-1 pr-2 font-medium text-right">Planned</th><th className="py-1 pr-2 font-medium text-right">Allocated*</th><th className="py-1 font-medium text-right">Utilized*</th></tr></thead>
              <tbody>
                {[...lines].sort((a, b) => a.planYear - b.planYear).map((b) => { const c = classifyLine(b); return (
                  <tr key={b.id} className="border-t border-border/40">
                    <td className="py-1.5 pr-2 tabular-nums text-foreground">Y{b.planYear}{b.recordedAt === 'track' && step ? <span className="text-muted-foreground"> · Track</span> : null}</td>
                    <td className="py-1.5 pr-2"><span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: BUDGET_CLASS_COLOR[c] }} />{BUDGET_CLASS_LABEL[c]}</span></td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-foreground">{c === 'fixed_positive' || c === 'genuine_zero' ? fmtUSD(b.amount, false) : c === 'estimated_range' ? `${fmtUSD(b.amountMin)}–${fmtUSD(b.amountMax)}` : '—'}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-amber-500">{(b.execution?.allocated ?? b.allocated) != null ? fmtUSD(b.execution?.allocated ?? b.allocated, false) : '—'}</td>
                    <td className="py-1.5 text-right tabular-nums text-amber-500">{(b.execution?.utilized ?? b.utilized) != null ? fmtUSD(b.execution?.utilized ?? b.utilized, false) : '—'}</td>
                  </tr>
                ); })}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-muted-foreground">{env.dataClass === 'official' ? '* Allocated and utilized amounts as recorded; a missing amount is not zero.' : '* Allocated and utilized amounts are synthetic illustrative values. The institution has recorded none.'}</p>
          </div>
        )}
      </Block>
    </div>
  );
}

export function ItemDetailSheet({ view }: { view: HcView }) {
  const { env, item } = view; const open = !!env && !!item;
  const kpi = open && item!.startsWith('ind:') ? findIndicator(env!, item!.slice(4)) : null;
  const it = open && !kpi ? findItem(env!, item!) : null;
  const goal = env && (it || kpi) ? env.body.goals.find((g) => g.code === (it?.goalCode ?? kpi!.goalCode)) : null;
  const crumbs = it ? [`Goal ${it.goalCode}`, `Action ${it.actionCode}`, `Step ${it.stepCode}`, ...(it.kind === 'track' ? [`Track ${it.code}`] : [])] : kpi ? [`Goal ${kpi.goalCode}`, `Action ${kpi.actionCode}`, ...(kpi.ownerCode === kpi.actionCode ? [] : [`${kpi.indicator.level === 'track' ? 'Track' : 'Step'} ${kpi.ownerCode}`])] : [];
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) view.set({ item: null }); }}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto bg-background border-l border-border" data-testid="hc-detail">
        <SheetHeader className="mb-3 text-left">
          <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            {crumbs.map((c, i) => <span key={c} className="inline-flex items-center gap-1">{i > 0 && <ChevronRight className="w-3 h-3" />}{it && it.kind === 'track' && i === 2 ? <button type="button" className="underline decoration-dotted hover:text-foreground" onClick={() => view.set({ item: it.stepId })}>{c}</button> : c}</span>)}
          </div>
          <SheetTitle className="text-base leading-snug text-foreground">{it ? it.title : kpi ? `${kpi.indicator.level[0].toUpperCase()}${kpi.indicator.level.slice(1)} indicator · ${kpi.ownerCode}` : 'Record not found in this quarter'}</SheetTitle>
          <SheetDescription className="text-xs">{goal ? `${goal.title} · Champion: ${goal.champion ?? 'not recorded'}` : 'The address names a record that is not part of this quarter.'}</SheetDescription>
        </SheetHeader>
        <div className="mb-3"><DataRibbon env={env} compact /></div>
        {it && <StepOrTrackDetail item={it} view={view} />}
        {kpi && <IndicatorDetail row={kpi} view={view} />}
      </SheetContent>
    </Sheet>
  );
}

export function ListSheet({ view }: { view: HcView }) {
  const { env, list } = view; const data = env && list ? namedList(list, env, view.previous, view.scope, view.model) : null;
  return (
    <Sheet open={!!env && !!list} onOpenChange={(o) => { if (!o) view.set({ list: null }); }}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto bg-background border-l border-border" data-testid="hc-list">
        <SheetHeader className="mb-3 text-left">
          <SheetTitle className="flex items-center gap-2 text-base text-foreground"><ListTree className="w-4 h-4 text-emerald-500" />{data?.title ?? 'List not available'}</SheetTitle>
          <SheetDescription className="text-xs">{data ? <><span className="font-semibold text-foreground tabular-nums" data-testid="hc-list-count">{data.items.length}</span> record{data.items.length === 1 ? '' : 's'} · {env!.period.label}. {data.note}</> : 'This list cannot be built for the selected quarter.'}</SheetDescription>
        </SheetHeader>
        <div className="mb-3"><DataRibbon env={env} compact /></div>
        {data && <ItemTable items={data.items} max={200} onOpen={(id) => view.set({ item: id })} extra={(i) => data.reasons[i.id] ?? `Goal ${i.goalCode} · Action ${i.actionCode}${i.update ? ` · reported ${fmtPct(i.update.progressPct)}` : ''}`} />}
      </SheetContent>
    </Sheet>
  );
}

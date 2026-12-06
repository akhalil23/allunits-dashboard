/** Healthcare V3 — Quarterly Execution: four independent coverage measures (never a funnel), quarter by quarter. */
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { BASIS, milestonesByPeriod, namedList, pctOf, periodSeries, STATUS_ORDER, summarize } from '@/lib/healthcare/calc';
import { NOT_REPORTED } from '@/lib/healthcare/contract/types';
import { useHealthcareData } from '@/lib/healthcare/HealthcareDataProvider';
import { quarterShort, STATUS_COLOR } from '@/lib/healthcare/status';
import { BasisChip, ClassChip, EmptyNote, ItemTable, Jump, NarrativeOnlyNote, Section, StatusBar, StatusLegend } from '../parts';
import type { HcView } from '../use-hc-view';
import { AXIS, GRID, HatchDefs, HBar, Ring, TIP } from '../viz';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const Cell = ({ n, total, color }: { n: number; total: number; color: string }) => (
  <div><div className="flex items-baseline justify-between text-[11px] tabular-nums"><span className="font-semibold text-foreground">{total ? `${Math.round((n / total) * 100)}%` : '—'}</span><span className="text-muted-foreground">{n} of {total}</span></div><div className="mt-1"><HBar value={total ? (n / total) * 100 : null} color={color} height={6} /></div></div>
);

export default function QuarterlyExecution({ view }: { view: HcView }) {
  const { env, previous, periods, agg, model, set } = view; const { publications } = useHealthcareData();
  if (!env) return null;
  const s = summarize(env, agg, model); const c = s.coverage; const narrative = !c.structuredReporting;
  const series = periodSeries(periods, agg, model);
  const stack = series.map((p) => ({ key: p.key, label: p.label, ...(p.structured ? Object.fromEntries(STATUS_ORDER.map((st) => [st, p.dist[st]])) : { narrative: p.dist.total }), narrativeItems: p.narrativeItems, total: p.dist.total }));
  const goals = env.body.goals.filter((g) => agg.goal === undefined || g.code === agg.goal).map((g) => ({ g, s: summarize(env, { ...agg, goal: g.code }, model) }));
  const unreported = namedList('unreported', env, previous, agg, model)!; const parents = namedList('parents-unreported', env, previous, agg, model)!;
  const milestones = milestonesByPeriod(env, agg, model); const mMax = Math.max(1, ...milestones.map((m) => m.items.length));
  const reportedStates = STATUS_ORDER.filter((st) => st !== NOT_REPORTED && s.dist[st] > 0).length;
  const current = new Set(periods.map((p) => p.publication.id));

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="tab-quarterly">
      {narrative && <NarrativeOnlyNote label={env.period.label} narrativeItems={c.narrativeItems} />}

      <Section title="Four coverage measures" subtitle="Each answers a different question and has its own denominator. They are independent: none is a stage of another, and they are never multiplied or added." right={<ClassChip kind="derived" from={['institutional', 'synthetic']} />}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <button type="button" onClick={() => set({ list: 'unreported' })} className="rounded-lg border border-border/60 bg-background/40 p-3 text-left hover:border-emerald-500/50" data-measure="submission">
            <div className="flex flex-wrap items-center justify-between gap-1"><h4 className="text-xs font-semibold text-foreground whitespace-nowrap">1 · Submission coverage</h4><BasisChip compact basis={BASIS.submission} /></div>
            <div className="mt-2 flex items-center gap-3"><Ring n={c.submission.n} total={narrative ? 0 : c.submission.total} color="#3B82F6" size={96} /><div className="text-[11px] text-muted-foreground leading-snug">Obligations with a submitted structured update.<br /><span className="text-foreground font-medium tabular-nums" data-figure="q-submission">{c.submission.n} of {c.submission.total}</span> ({model === 'leaf' ? 'leaf items' : 'Steps and Tracks'})<br />Parent Steps beside: <span className="text-foreground font-medium tabular-nums" data-figure="q-parents">{c.parentSteps.n} of {c.parentSteps.total}</span></div></div>
          </button>
          <button type="button" onClick={() => set({ list: 'no-reporter' })} className="rounded-lg border border-border/60 bg-background/40 p-3 text-left hover:border-emerald-500/50" data-measure="assignment">
            <div className="flex flex-wrap items-center justify-between gap-1"><h4 className="text-xs font-semibold text-foreground whitespace-nowrap">2 · Reporter assignment</h4><BasisChip compact basis={BASIS.assignment} /></div>
            <div className="mt-2 flex items-center gap-3"><Ring n={c.assignment.yes} total={c.assignment.total - c.assignment.unknown} color="#8B5CF6" size={96} /><div className="text-[11px] text-muted-foreground leading-snug">Obligations with a named Reporter (yes/no only; never a name).<br /><span className="text-foreground font-medium tabular-nums" data-figure="q-assignment">{c.assignment.yes} yes · {c.assignment.no} no · {c.assignment.unknown} not known</span><br />Backup named: <span className="tabular-nums">{c.backup.yes}</span>. Not a measure of ability to report.</div></div>
          </button>
          <div className="rounded-lg border border-border/60 bg-background/40 p-3" data-measure="distribution">
            <div className="flex flex-wrap items-center justify-between gap-1"><h4 className="text-xs font-semibold text-foreground whitespace-nowrap">3 · Reporting-state distribution</h4><BasisChip compact basis={BASIS.distribution} /></div>
            <div className="mt-3"><StatusBar dist={s.dist} height={22} onPick={(st) => set({ list: `status:${st}` })} /></div>
            <p className="mt-2 text-[11px] text-muted-foreground leading-snug"><span className="text-foreground font-medium tabular-nums">{reportedStates}</span> reported statuses in use across <span className="tabular-nums">{s.dist.total}</span> obligations; <span className="text-foreground font-medium tabular-nums">{s.dist[NOT_REPORTED]}</span> Not Reported (hatched). Select a segment to open its records.</p>
          </div>
          <div className="rounded-lg border border-border/60 bg-background/40 p-3" data-measure="spoc">
            <div className="flex flex-wrap items-center justify-between gap-1"><h4 className="text-xs font-semibold text-foreground whitespace-nowrap">4 · Action SPOC coverage</h4><BasisChip compact basis={BASIS.spoc} /></div>
            <div className="mt-2 flex items-center gap-3"><Ring n={c.spoc.n} total={narrative ? 0 : c.spoc.total} color="#14B8A6" size={96} /><div className="text-[11px] text-muted-foreground leading-snug">Actions with a submitted Action update.<br /><span className="text-foreground font-medium tabular-nums" data-figure="q-spoc">{c.spoc.n} of {c.spoc.total}</span> Actions<br />A separate report from the Step and Track updates.</div></div>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">No deadline is recorded for a quarter, so no overdue or timeliness figure is shown.</p>
      </Section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-3" title="Reporting state by quarter" subtitle="The obligations of each quarter by reported status. A narrative-only quarter is drawn hatched: it holds migrated narrative, not structured updates. Select a column to open that quarter." right={<BasisChip basis={BASIS.distribution} />}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stack} margin={{ top: 10, right: 8, left: -14, bottom: 0 }} onClick={(e: { activeLabel?: string }) => { const k = stack.find((x) => x.label === e?.activeLabel)?.key; if (k) set({ q: k }); }} className="cursor-pointer">
                <HatchDefs /><CartesianGrid {...GRID} vertical={false} /><XAxis dataKey="label" {...AXIS} /><YAxis {...AXIS} allowDecimals={false} />
                <ChartTooltip {...TIP} formatter={(v: number, n: string, x: { payload?: (typeof stack)[number] }) => (n === 'narrative' ? [`No structured reporting · narrative on file for ${x.payload?.narrativeItems} items`, 'Narrative-only quarter'] : [`${v} of ${x.payload?.total}`, n])} />
                {STATUS_ORDER.filter((st) => st !== NOT_REPORTED).map((st) => <Bar key={st} dataKey={st} stackId="s" fill={STATUS_COLOR[st]} maxBarSize={56} isAnimationActive={false} />)}
                <Bar dataKey={NOT_REPORTED} stackId="s" fill="url(#hc-hatch)" maxBarSize={56} isAnimationActive={false} />
                <Bar dataKey="narrative" stackId="s" fill="url(#hc-hatch)" stroke="rgba(148,163,184,0.6)" strokeDasharray="4 3" maxBarSize={56} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2"><StatusLegend dist={s.dist} onPick={(st) => set({ list: `status:${st}` })} /></div>
        </Section>

        <Section className="lg:col-span-2" title="Coverage by Goal" subtitle="The three count-based measures for each Goal, each on its own denominator." right={<ClassChip kind="derived" from={['institutional', 'synthetic']} />}>
          <div className="grid grid-cols-[auto_1fr_1fr_1fr] gap-x-3 gap-y-2.5 items-center">
            <span /><span className="text-[10px] uppercase tracking-wide text-muted-foreground">Submission</span><span className="text-[10px] uppercase tracking-wide text-muted-foreground">Named Reporter</span><span className="text-[10px] uppercase tracking-wide text-muted-foreground">SPOC updates</span>
            {goals.map(({ g, s: gs }) => (
              <div key={g.id} className="contents">
                <button type="button" onClick={() => set({ goal: g.code, action: null })} title={g.title} className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400 hover:underline text-left">G{g.code}</button>
                <Cell n={gs.coverage.submission.n} total={narrative ? 0 : gs.coverage.submission.total} color="#3B82F6" />
                <Cell n={gs.coverage.assignment.yes} total={gs.coverage.assignment.total - gs.coverage.assignment.unknown} color="#8B5CF6" />
                <Cell n={gs.coverage.spoc.n} total={narrative ? 0 : gs.coverage.spoc.total} color="#14B8A6" />
              </div>
            ))}
          </div>
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Section className="lg:col-span-2" title="Obligations without a submitted update" subtitle={`${unreported.items.length} of ${c.submission.total} obligations${narrative ? ' (the whole quarter is narrative-only)' : ''}. Parent Steps without an update are listed apart: ${parents.items.length} of ${c.parentSteps.total}.`} right={<>{unreported.items.length > 8 && <Jump onClick={() => set({ list: 'unreported' })}>All {unreported.items.length}</Jump>}{parents.items.length > 0 && <Jump onClick={() => set({ list: 'parents-unreported' })}>Parent Steps</Jump>}</>}>
          {narrative ? <EmptyNote>Structured reporting did not exist in this quarter. Open a later quarter to see individual obligations.</EmptyNote> : <ItemTable items={unreported.items} max={8} onOpen={(id) => set({ item: id })} extra={(i) => `Goal ${i.goalCode} · Action ${i.actionCode} · named Reporter: ${i.assignment.primary === null ? 'not known' : i.assignment.primary ? 'yes' : 'no'}`} />}
        </Section>

        <Section title="Next milestones stated" subtitle="Obligations whose update names a next milestone, by the quarter it names. Stated intentions only; no deadline is implied." right={<ClassChip kind="synthetic" />}>
          {milestones.length ? (
            <div className="space-y-2">
              {milestones.map((m) => (
                <button key={m.period ?? 'none'} type="button" onClick={() => set({ list: `milestone:${m.period ?? 'none'}` })} className="w-full text-left rounded-md px-1.5 py-1 hover:bg-muted/40">
                  <div className="flex justify-between text-xs"><span className="text-foreground">{m.period ? quarterShort(m.period) : 'No quarter stated'}</span><span className="tabular-nums font-semibold text-foreground">{m.items.length}</span></div>
                  <div className="mt-1"><HBar value={(m.items.length / mMax) * 100} color="#3B82F6" height={6} /></div>
                </button>
              ))}
            </div>
          ) : <EmptyNote>No update states a next milestone in this quarter.</EmptyNote>}
        </Section>
      </div>

      <Section title="Publications" subtitle={env.dataClass === 'official' ? 'Latest accepted official version per quarter. Earlier versions remain securely preserved; administrators can inspect delivery receipts.' : 'Every accepted demonstration publication; screens read the version in force.'} right={<ClassChip kind="synthetic" />}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[640px]">
            <thead><tr className="text-[10px] uppercase tracking-wide text-muted-foreground text-left"><th className="py-1.5 pr-3 font-medium">Quarter</th><th className="py-1.5 pr-3 font-medium">Version</th><th className="py-1.5 pr-3 font-medium">State</th><th className="py-1.5 pr-3 font-medium">Reporting</th><th className="py-1.5 pr-3 font-medium">Published</th><th className="py-1.5 font-medium">Re-issue reason</th></tr></thead>
            <tbody>
              {publications.map((p) => { const inForce = current.has(p.publication.id); return (
                <tr key={p.publication.id} className={`border-t border-border/40 ${p.period.key === env.period.key && inForce ? 'bg-emerald-500/5' : ''}`}>
                  <td className="py-1.5 pr-3 font-medium text-foreground">{p.period.label}</td>
                  <td className="py-1.5 pr-3 tabular-nums">v{p.publication.version}</td>
                  <td className="py-1.5 pr-3">{inForce ? <span className="text-emerald-600 dark:text-emerald-400 font-medium">In force</span> : <span className="text-muted-foreground italic">Replaced</span>}</td>
                  <td className="py-1.5 pr-3 text-muted-foreground">{p.dataClass === 'official' ? 'Official structured' : p.period.reportingMode === 'narrative-only' ? 'Narrative only' : 'Illustrative'}</td>
                  <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">{day(p.publication.publishedAt)}</td>
                  <td className="py-1.5 text-muted-foreground">{p.publication.reissueReason ?? '—'}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

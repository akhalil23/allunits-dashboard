/** Healthcare V3 — Decisions & Blockers: four separate counts, blockers by category and age, and the records behind them. */
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { Explanation } from '../Explanation';
import { MessageSquareWarning } from 'lucide-react';
import { actionsIn, BASIS, blockerDurationKnown, blockerAging, blockerMatrix, namedList, periodSeries, signals } from '@/lib/healthcare/calc';
import { BLOCKER_CATEGORIES } from '@/lib/healthcare/contract/types';
import { STATUS_COLOR } from '@/lib/healthcare/status';
import { BasisChip, ClassChip, EmptyNote, ItemTable, Jump, NarrativeOnlyNote, Section, Stat, StatusPill } from '../parts';
import type { HcView } from '../use-hc-view';
import { AXIS, GRID, TIP } from '../viz';

const AGE = [{ key: 'q1', label: 'Raised this quarter', color: '#FCA5A5' }, { key: 'q2', label: 'Standing 2 quarters', color: '#EF4444' }, { key: 'q3', label: 'Standing 3 or more', color: '#991B1B' }] as const;
const SHORT: Record<string, string> = { 'Budget / Funding': 'Budget', 'Staffing / Capacity': 'Staffing', 'Approval / Governance': 'Approval', 'External Dependency': 'External', 'Technology / Systems': 'Technology', Other: 'Other' };

export default function DecisionBlockersBoard({ view }: { view: HcView }) {
  const { env, previous, periods, agg, model, set } = view;
  if (!env) return null;
  const durationKnown = blockerDurationKnown(env);
  const sg = signals(env, previous, agg, model);
  const aging = blockerAging(env, agg, model);
  const agingData = BLOCKER_CATEGORIES.map((c) => { const a = aging.find((x) => x.category === c); return { category: c, short: SHORT[c], q1: a?.standing[0] ?? 0, q2: a?.standing[1] ?? 0, q3: a?.standing[2] ?? 0, total: a?.total ?? 0 }; });
  const matrix = blockerMatrix(env, agg, model); const mMax = Math.max(1, ...matrix.flatMap((m) => Object.values(m.byCategory) as number[]));
  const series = periodSeries(periods, agg, model).filter((p) => p.structured).map((p) => ({ key: p.key, label: p.label, 'Reported At Risk': p.reportedAtRisk, 'Blocked status': p.blockedStatus, 'Blocker flags': p.blockerFlags }));
  const lists = (['status:Blocked', 'status:At Risk', 'status:Deferred', 'attention'] as const).map((k) => ({ k, l: namedList(k, env, previous, agg, model)! }));
  const challenges = actionsIn(env, agg).filter((x) => x.action.update?.challenges);
  const narrative = env.period.reportingMode === 'narrative-only';

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="tab-blockers">
      {narrative && <NarrativeOnlyNote label={env.period.label} narrativeItems={0} />}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat figure="b-at-risk" label="Reported At Risk" value={String(sg.reportedAtRisk)} color={STATUS_COLOR['At Risk']} chip={<BasisChip compact basis={BASIS.signals} />} onClick={() => set({ list: 'status:At Risk' })} tooltip="Obligations whose submitted update states At Risk." />
        <Stat figure="b-blocked" label="Blocked status" value={String(sg.blockedStatus)} color={STATUS_COLOR.Blocked} chip={<BasisChip compact basis={BASIS.signals} />} onClick={() => set({ list: 'status:Blocked' })} tooltip="Obligations whose submitted update states Blocked." />
        <Stat figure="b-flags" label="Blocker flags" value={String(sg.blockerFlags)} color="#F87171" chip={<BasisChip compact basis={BASIS.signals} />} onClick={() => set({ list: 'blockers' })} tooltip="A blocker with a category, recorded on the update. It may sit on an update that is not Blocked." />
        <Stat figure="b-attention" label="Derived attention signals" value={String(sg.attention.length)} color="#A78BFA" chip={<BasisChip compact basis={BASIS.signals} />} onClick={() => set({ list: 'attention' })} tooltip={durationKnown ? 'A blocker standing two quarters or more, missing updates, or a move to At Risk or Blocked.' : 'Missing updates in consecutive publications, or a move to At Risk or Blocked. Blocker duration is not recorded.'} />
      </section>
      <div className="flex items-center gap-1 text-xs text-muted-foreground"><span>Independent counts</span><Explanation label="Independent counts">One obligation can appear in several counts. They are never added together and no composite risk score is calculated.</Explanation></div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-3" title={durationKnown ? 'Blockers by category and age' : 'Blockers by category'} subtitle={durationKnown ? 'Blocker flags by the six categories, split by how many quarters each has stood.' : 'First-raised quarters are not recorded; blocker duration is not established.'} right={<BasisChip basis={BASIS.signals} />}>
          {!durationKnown ? <div className="space-y-2">{blockerMatrix(env, agg, model).length > 0 && BLOCKER_CATEGORIES.map(c => <Jump key={c} onClick={() => set({ list: `blocker:${c}` })}>{c}</Jump>)}</div> : sg.blockerFlags ? (
            <>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={agingData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid {...GRID} horizontal={false} /><XAxis type="number" {...AXIS} allowDecimals={false} /><YAxis type="category" dataKey="short" width={78} {...AXIS} />
                    <ChartTooltip {...TIP} labelFormatter={(l: string) => agingData.find((a) => a.short === l)?.category ?? l} />
                    {AGE.map((a) => <Bar key={a.key} dataKey={a.key} name={a.label} stackId="a" fill={a.color} maxBarSize={22} isAnimationActive={false} className="cursor-pointer" onClick={(d: { category?: string }) => d?.category && set({ list: `blocker:${d.category}` })} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">{AGE.map((a) => <span key={a.key} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: a.color }} />{a.label}</span>)}</div>
            </>
          ) : <EmptyNote>No blocker is flagged in this view.</EmptyNote>}
        </Section>

        <Section className="lg:col-span-2" title="Where the blockers sit" explanation="Blocker flags by Goal and category. Deeper red = more flags." right={<BasisChip basis={BASIS.signals} />}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-separate border-spacing-1">
              <thead><tr><th />{BLOCKER_CATEGORIES.map((c) => <th key={c} title={c} className="text-[10px] font-medium text-muted-foreground pb-1">{SHORT[c]}</th>)}<th className="text-[10px] font-medium text-muted-foreground pb-1">All</th></tr></thead>
              <tbody>
                {matrix.map((m) => (
                  <tr key={m.goalCode}>
                    <td className="pr-1 text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400"><button type="button" className="hover:underline" onClick={() => set({ goal: m.goalCode, action: null })}>G{m.goalCode}</button></td>
                    {BLOCKER_CATEGORIES.map((c) => { const n = m.byCategory[c] ?? 0; return <td key={c} className="h-8 rounded text-center tabular-nums" style={n ? { background: `rgba(239,68,68,${0.15 + (n / mMax) * 0.6})`, color: 'white', fontWeight: 600 } : { background: 'hsl(var(--muted) / 0.25)', color: 'hsl(var(--muted-foreground))' }}>{n || '·'}</td>; })}
                    <td className="h-8 text-center tabular-nums font-semibold text-foreground">{m.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {lists.map(({ k, l }) => (
          <Section key={k} title={`${l.title} (${l.items.length})`} subtitle={l.note} right={l.items.length > 5 ? <Jump onClick={() => set({ list: k })}>All {l.items.length}</Jump> : undefined}>
            <ItemTable items={l.items} max={5} onOpen={(id) => set({ item: id })} extra={(i) => l.reasons[i.id] ?? (i.update?.blocker ? `Blocker: ${i.update.blocker.category}` : `Goal ${i.goalCode} · Action ${i.actionCode}`)} />
          </Section>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Section className="lg:col-span-3" title="The three reported counts by quarter" explanation="Each line is its own count; the lines are not stacked or summed. Narrative-only quarters hold no structured figure." right={<BasisChip basis={BASIS.signals} />}>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid {...GRID} vertical={false} /><XAxis dataKey="label" {...AXIS} /><YAxis {...AXIS} allowDecimals={false} /><ChartTooltip {...TIP} />
                <Line type="linear" dataKey="Reported At Risk" stroke={STATUS_COLOR['At Risk']} strokeWidth={2} dot={{ r: 3.5 }} isAnimationActive={false} />
                <Line type="linear" dataKey="Blocked status" stroke={STATUS_COLOR.Blocked} strokeWidth={2} dot={{ r: 3.5 }} isAnimationActive={false} />
                <Line type="linear" dataKey="Blocker flags" stroke="#F87171" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3.5 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5" style={{ background: STATUS_COLOR['At Risk'] }} />Reported At Risk</span><span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5" style={{ background: STATUS_COLOR.Blocked }} />Blocked status</span><span className="inline-flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-red-400" />Blocker flags</span></div>
        </Section>

        <Section className="lg:col-span-2" title={durationKnown ? `Challenges raised by Action SPOCs (${challenges.length})` : 'Confidential challenges withheld'} subtitle={durationKnown ? 'From comprehensive Action updates. The wording is synthetic demonstration text.' : 'Only authorized Action summaries are published, in the Goal Explorer.'} right={<ClassChip kind="synthetic" />}>
          {challenges.length ? (
            <div className="space-y-2">
              {challenges.map(({ goal, action }) => (
                <button key={action.id} type="button" onClick={() => set({ tab: 'explorer', goal: goal.code, action: action.code })} className="w-full text-left rounded-md border border-border/50 bg-background/40 px-2.5 py-2 hover:border-emerald-500/50">
                  <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-foreground truncate"><MessageSquareWarning className="inline w-3.5 h-3.5 mr-1 text-amber-500" />Action {action.code} · {action.title}</span><StatusPill status={action.update!.status} /></div>
                  <p className="mt-1 text-[11px] text-muted-foreground leading-snug">{action.update!.challenges}</p>
                </button>
              ))}
            </div>
          ) : <EmptyNote>No Action update raises a challenge in this view.</EmptyNote>}
          <div className="mt-3 flex items-center gap-1 text-xs text-muted-foreground"><span>Decision register unavailable</span><Explanation label="Decision register">No decision register is recorded yet, so decisions taken or pending are not shown.</Explanation></div>
        </Section>
      </div>
    </div>
  );
}

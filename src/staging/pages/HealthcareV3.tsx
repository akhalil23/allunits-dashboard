import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarCheck, FileCheck2, Lock } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { can, scopes } from '../engine';
import { feedReceipts, periodChanges, publishedPeriods, replacedVersions, scopedPeriod, summarize, type FeedStatus, type PublishedPeriod } from '../healthcare-feed';
import { useHub } from '../context';
import { SYNTHETIC_RECEIVED } from '../synthetic';

const STATUS_COLOR: Record<FeedStatus, string> = { Done: 'hsl(161 100% 32%)', 'In Progress': 'hsl(190 60% 50%)', 'Not Started': 'hsl(215 12% 55%)', Blocked: 'hsl(0 70% 55%)' };
const ORDER: FeedStatus[] = ['Done', 'In Progress', 'Not Started', 'Blocked'];
const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/** Reusable: one figure with its label. */
function Figure({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return <div className="rounded-xl border border-border bg-card p-4"><p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
    <p className="font-display text-2xl font-semibold mt-1 tabular-nums">{value}</p>{hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}</div>;
}
/** Reusable: share of steps in each published status. */
function StatusBar({ status, total }: { status: Record<FeedStatus, number>; total: number }) {
  return (
    <div>
      <div className="flex h-3 rounded-full overflow-hidden bg-muted" role="img" aria-label={ORDER.map((s) => `${s} ${status[s]}`).join(', ')}>
        {ORDER.map((s) => status[s] > 0 && <div key={s} style={{ width: `${(status[s] / total) * 100}%`, background: STATUS_COLOR[s] }} />)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">{ORDER.map((s) => <span key={s} className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full inline-block" style={{ background: STATUS_COLOR[s] }} />{s} <b className="tabular-nums">{status[s]}</b></span>)}</div>
    </div>
  );
}
/** Reusable: a goal with its actions and steps exactly as published. */
function GoalPanel({ goal }: { goal: PublishedPeriod['goals'][number] }) {
  const steps = goal.actions.flatMap((a) => a.steps);
  const status = Object.fromEntries(ORDER.map((s) => [s, steps.filter((x) => x.status === s).length])) as Record<FeedStatus, number>;
  return (
    <section className="rounded-xl border border-border bg-card" aria-label={`Goal ${goal.code}`}>
      <header className="p-4 border-b border-border">
        <div className="flex flex-wrap items-baseline gap-2"><Badge variant="outline">Goal {goal.code}</Badge><h3 className="font-display font-semibold">{goal.title}</h3><span className="text-xs text-muted-foreground ml-auto">{goal.champion}</span></div>
        <div className="mt-3"><StatusBar status={status} total={steps.length} /></div>
      </header>
      <div className="divide-y divide-border/60">
        {goal.actions.map((a) => (
          <div key={a.code} className="p-4">
            <p className="text-sm font-medium"><span className="text-muted-foreground font-mono text-xs mr-2">{a.code}</span>{a.title}</p>
            <ul className="mt-2.5 space-y-2">
              {a.steps.map((s) => (
                <li key={s.code} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 items-center text-sm">
                  <span className="min-w-0"><span className="text-muted-foreground font-mono text-xs mr-2">{s.code}</span>{s.title}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full border" style={{ borderColor: STATUS_COLOR[s.status], color: STATUS_COLOR[s.status] }}>{s.status}</span>
                  <div className="col-span-2 flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full" style={{ width: `${s.progressPct}%`, background: STATUS_COLOR[s.status] }} /></div><span className="text-xs tabular-nums text-muted-foreground w-9 text-right">{s.progressPct}%</span></div>
                  {s.kpi && <p className="col-span-2 text-xs text-muted-foreground">{s.kpi.label}: <b className="text-foreground">{s.kpi.actual}</b> of {s.kpi.target} {s.kpi.unit}</p>}
                  {s.blocker && <p className="col-span-2 text-xs text-red-200 flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />{s.blocker.category} — {s.blocker.details} (since {s.blocker.raisedIn})</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function HealthcareV3() {
  const { state, me } = useHub();
  const [params, setParams] = useSearchParams();
  const held = scopes(state, me, 'healthcare.data.read');
  const periods = publishedPeriods(SYNTHETIC_RECEIVED);
  const current = periods.find((p) => p.period.code === params.get('period')) ?? periods[periods.length - 1];
  const view = current ? scopedPeriod(current, held) : null;
  if (!view) {
    return <div className="rounded-2xl border border-dashed border-border p-8 text-center"><Lock className="w-6 h-6 mx-auto text-muted-foreground" />
      <p className="font-display font-semibold mt-3">Healthcare data is not part of this account's access</p></div>;
  }
  const goalFilter = view.goals.some((g) => g.code === params.get('goal')) ? params.get('goal') : null;
  const shown = goalFilter ? { ...view, goals: view.goals.filter((g) => g.code === goalFilter) } : view;
  const m = summarize(shown);
  const previousFull = periods[periods.indexOf(current) - 1];
  const previous = previousFull ? scopedPeriod(previousFull, held) : null;
  const changes = previous ? periodChanges(previous, view).filter((c) => !goalFilter || c.goal === goalFilter) : [];
  const replaced = replacedVersions(SYNTHETIC_RECEIVED, current);
  const receipts = can(state, me, 'healthcare.data.manage') ? feedReceipts(SYNTHETIC_RECEIVED) : [];
  const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const setGoal = (code: string | null) => setParams((prev) => { const n = new URLSearchParams(prev); if (code) n.set('goal', code); else n.delete('goal'); return n; }, { replace: true });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Healthcare Dashboard V3 · design preview</p>
          <h1 className="font-display text-2xl font-semibold mt-1">Healthcare Strategic Plan</h1>
          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1.5"><CalendarCheck className="w-4 h-4" />Published period {view.period.label} · issued {new Date(view.period.publishedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} · version {view.period.version}</p>
          {replaced.length > 0 && <p className="text-xs text-muted-foreground mt-1">Re-issued: this version replaces version {replaced[0].version} of {date(replaced[0].publishedAt)}. Only the newest version is shown.</p>}
        </div>
        <div className="flex rounded-lg border border-border p-0.5 bg-card" role="tablist" aria-label="Published period">
          {periods.map((p) => <button key={p.period.code} role="tab" aria-selected={p === current} onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); n.set('period', p.period.code); return n; }, { replace: true })}
            className={`px-3 py-1.5 text-xs rounded-md ${p === current ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{p.period.label}</button>)}
        </div>
      </div>
      <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-100 text-xs px-3 py-2">Synthetic figures in a provisional layout. Calculation methods, the data model and publication rules are not final and no real Healthcare data is connected.</p>
      {view.goals.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Goal filter">
          {[{ code: null as string | null, label: 'All goals' }, ...view.goals.map((g) => ({ code: g.code as string | null, label: `Goal ${g.code}` }))].map((g) => (
            <button key={g.label} aria-pressed={goalFilter === g.code} onClick={() => setGoal(g.code)} className={`px-3 py-1.5 rounded-full border text-xs transition-colors ${goalFilter === g.code ? 'border-primary bg-primary/20 text-foreground' : 'border-border text-muted-foreground hover:text-foreground'}`}>{g.label}</button>))}
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Figure label="Goals" value={m.goals} hint={`${m.actions} actions`} /><Figure label="Action steps" value={m.steps} hint={`${m.status.Done} done`} />
        <Figure label="Blocked" value={m.status.Blocked} hint="need a decision" /><Figure label="High risk flags" value={m.highRisk} hint="rated by champions" />
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-xl border border-border bg-card p-4 lg:col-span-3" aria-label="Step status"><h2 className="text-sm font-medium mb-3">Step status as published</h2><StatusBar status={m.status} total={m.steps} />
          <h2 className="text-sm font-medium mt-6 mb-2">Blockers</h2>
          {m.blockers.length === 0 ? <p className="text-xs text-muted-foreground">None reported.</p> : <ul className="space-y-2">{m.blockers.map(({ step }) => <li key={step.code} className="text-xs"><b className="text-sm font-medium">{step.title}</b><br /><span className="text-muted-foreground">{step.blocker!.category} · {step.blocker!.details}</span></li>)}</ul>}
        </section>
        <section className="rounded-xl border border-border bg-card p-4 lg:col-span-2" aria-label="Budget by year"><h2 className="text-sm font-medium mb-3">Planned budget by year</h2>
          <div className="h-44"><ResponsiveContainer width="100%" height="100%"><BarChart data={m.budgetByYear} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(215 6% 36%)" vertical={false} /><XAxis dataKey="year" tick={{ fill: 'hsl(210 6% 88%)', fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: 'hsl(210 6% 88%)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v / 1000}k`} width={48} />
            <Tooltip formatter={(v: number) => money(v)} contentStyle={{ background: 'hsl(218 8% 30%)', border: '1px solid hsl(215 6% 36%)', borderRadius: 8, fontSize: 12 }} cursor={{ fill: 'hsl(215 8% 34% / 0.4)' }} />
            <Bar dataKey="amount" fill="hsl(161 100% 32%)" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </section>
      </div>
      {m.kpis.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4" aria-label="Published indicators">
          <h2 className="text-sm font-medium">Indicators as published</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {m.kpis.map((k) => (
              <div key={k.step} className="rounded-lg border border-border bg-background/40 p-3">
                <p className="text-xs text-muted-foreground"><span className="font-mono mr-1.5">{k.step}</span>{k.label}</p>
                <p className="mt-1.5 font-display text-xl font-semibold tabular-nums">{k.actual}<span className="text-sm font-normal text-muted-foreground"> {k.unit}</span></p>
                <p className="text-xs text-muted-foreground">Target {k.target} {k.unit}</p>
              </div>))}
          </div>
          <p className="text-[11px] text-muted-foreground mt-3">Reported value next to its target, exactly as published. No achievement rate is calculated here.</p>
        </section>
      )}
      <section className="rounded-xl border border-border bg-card p-4" aria-label="Changes since the previous period">
        <h2 className="text-sm font-medium">What changed since {previous ? previous.period.label : 'the previous period'}</h2>
        {!previous ? <p className="text-xs text-muted-foreground mt-2">This is the first published period; there is nothing to compare with.</p>
          : changes.length === 0 ? <p className="text-xs text-muted-foreground mt-2">Nothing changed in what was published.</p>
          : <ul className="mt-3 divide-y divide-border/60">{changes.map((c) => (
              <li key={`${c.step}-${c.kind}`} className="py-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="text-muted-foreground font-mono text-xs">{c.step}</span><span className="flex-1 basis-48 min-w-0">{c.title}</span>
                <span className="text-xs flex items-center gap-1.5 text-muted-foreground">{c.kind === 'status' ? <>{c.from}<ArrowRight className="w-3 h-3" /><b className="text-foreground font-medium">{c.to}</b></>
                  : c.kind === 'blocker raised' ? <b className="text-red-200 font-medium">Blocker raised · {c.to}</b> : c.kind === 'blocker cleared' ? <b className="text-foreground font-medium">Blocker cleared</b>
                  : <b className="text-foreground font-medium capitalize">{c.kind}</b>}</span>
              </li>))}</ul>}
        <p className="text-[11px] text-muted-foreground mt-3">A plain comparison of two published periods. No score is derived from it.</p>
      </section>
      <div className="space-y-4">{shown.goals.map((g) => <GoalPanel key={g.code} goal={g} />)}</div>
      {receipts.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4" aria-label="Publication log">
          <h2 className="text-sm font-medium flex items-center gap-2"><FileCheck2 className="w-4 h-4 text-primary" />Publication log <span className="text-xs font-normal text-muted-foreground">· Healthcare administrators only</span></h2>
          <ul className="mt-3 divide-y divide-border/60">
            {receipts.map((r, i) => (
              <li key={`${r.code}-${r.version}-${i}`} className="py-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                <span className="font-medium basis-24">{r.label}</span>
                <span className="text-xs text-muted-foreground">version {r.version ?? '—'}{r.publishedAt ? ` · ${date(r.publishedAt)}` : ''}</span>
                <Badge variant="outline" className={`ml-auto ${r.state === 'shown' ? 'border-primary/60' : r.state === 'refused' ? 'border-destructive/70 text-red-200' : 'text-muted-foreground'}`}>{r.state === 'shown' ? 'Shown' : r.state === 'replaced' ? 'Replaced by a later version' : 'Not shown'}</Badge>
                {r.reasons.length > 0 && <p className="basis-full text-xs text-muted-foreground">Reason: {r.reasons.join('; ')}.</p>}
              </li>))}
          </ul>
          <p className="text-[11px] text-muted-foreground mt-3">A period appears on the dashboard only when it is published and complete. Drafts and payloads that break the agreed format are never shown, not even in part.</p>
        </section>
      )}
    </div>
  );
}

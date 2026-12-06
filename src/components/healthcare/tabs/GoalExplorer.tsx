/** Healthcare V3 — Goal Explorer: Goal → Action → Step → Track, each level with its own figures. */
import { useEffect, useState } from 'react';
import { ChevronDown, CornerDownRight, FileText, User } from 'lucide-react';
import { BASIS, classifyLine, periodSeries, presentationStatus, rollup, stepLines, stepProgress, summarize, type BudgetClass } from '@/lib/healthcare/calc';
import { NOT_REPORTED, type Action, type Goal, type PresentationStatus, type Step } from '@/lib/healthcare/contract/types';
import { BUDGET_CLASS_COLOR, fmtPct, fmtUSD, priorityLabel } from '@/lib/healthcare/status';
import { IndicatorLine } from '../ItemDetail';
import { BasisChip, ClassChip, EmptyNote, NarrativeOnlyNote, ProgressMeter, Section, StatusBar, StatusPill } from '../parts';
import type { HcView } from '../use-hc-view';
import { HBar, Kv, Spark } from '../viz';

function BudgetDots({ step }: { step: Step }) {
  const lines = stepLines(step);
  if (!lines.length) return <span className="text-[10px] italic text-muted-foreground whitespace-nowrap" title="No budget line recorded (not a zero)">no line</span>;
  const classes = [...new Set(lines.map(classifyLine))] as BudgetClass[];
  return <span className="inline-flex items-center gap-1" title={`${lines.length} budget line(s)`}>{classes.map((c) => <span key={c} className="w-2 h-2 rounded-sm" style={{ background: BUDGET_CLASS_COLOR[c] }} />)}<span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">{lines.length} line{lines.length === 1 ? '' : 's'}</span></span>;
}

function StepRows({ step, view, statusOk }: { step: Step; view: HcView; statusOk: (s: PresentationStatus) => boolean }) {
  const sp = stepProgress(step); const st = presentationStatus(step.update);
  const showStep = view.scope.level !== 'track';
  return (
    <>
      {showStep && (
        <button type="button" onClick={() => view.set({ item: step.id })} data-step-row={step.code}
          className={`w-full grid grid-cols-12 items-center gap-2 rounded-md border border-border/50 bg-background/50 px-2.5 py-2 text-left hover:border-emerald-500/50 hover:bg-muted/30 transition-colors ${statusOk(st) ? '' : 'opacity-45'}`}>
          <span className="col-span-7 md:col-span-5 min-w-0">
            <span className="flex items-center gap-2"><span className="text-[11px] font-mono tabular-nums text-muted-foreground">{step.code}</span><span className="text-[10px] rounded border border-border/60 px-1 text-muted-foreground">{priorityLabel(step.priority)}</span>{step.tracks.length > 0 && <span className="text-[10px] text-muted-foreground">{step.tracks.length} Tracks</span>}</span>
            <span className="block text-xs text-foreground truncate mt-0.5">{step.title}</span>
          </span>
          <span className="hidden md:block md:col-span-3">
            <span className="flex items-baseline justify-between text-[11px] tabular-nums"><span className={sp.value === null ? 'italic text-muted-foreground' : 'font-semibold text-foreground'}>{fmtPct(sp.value)}</span>{sp.trackDerived && <span className="text-[10px] text-muted-foreground" title="Mean of the reporting Tracks: a separate measure, never substituted for the Step's own value">Tracks {fmtPct(sp.trackDerived.mean)} · {sp.trackDerived.n} of {sp.trackDerived.m}</span>}</span>
            <span className="block mt-1"><HBar value={sp.value} height={6} /></span>
          </span>
          <span className="hidden md:flex md:col-span-2 items-center justify-between gap-2"><BudgetDots step={step} /><span className="text-[10px] text-muted-foreground tabular-nums">{step.indicators.length} ind.</span></span>
          <span className="col-span-5 md:col-span-2 flex justify-end"><StatusPill status={st} /></span>
        </button>
      )}
      {step.tracks.map((t) => { const ts = presentationStatus(t.update); return (
        <button key={t.id} type="button" onClick={() => view.set({ item: t.id })} data-track-row={t.code}
          className={`w-full grid grid-cols-12 items-center gap-2 rounded-md border border-border/30 bg-background/20 pl-6 pr-2.5 py-1.5 text-left hover:border-emerald-500/50 hover:bg-muted/30 transition-colors ${statusOk(ts) ? '' : 'opacity-45'}`}>
          <span className="col-span-7 md:col-span-5 min-w-0 flex items-center gap-2"><CornerDownRight className="w-3 h-3 text-muted-foreground shrink-0" /><span className="text-[10px] font-mono tabular-nums text-muted-foreground shrink-0">{t.code}</span><span className="text-[11px] text-foreground truncate">{t.title}</span></span>
          <span className="hidden md:block md:col-span-3"><span className={`text-[11px] tabular-nums ${t.update?.progressPct == null ? 'italic text-muted-foreground' : 'text-foreground'}`}>{fmtPct(t.update?.progressPct)}</span><span className="block mt-0.5"><HBar value={t.update?.progressPct ?? null} height={4} color="#14B8A6" /></span></span>
          <span className="hidden md:block md:col-span-2 text-[10px] text-muted-foreground">Track · {priorityLabel(t.priority)}</span>
          <span className="col-span-5 md:col-span-2 flex justify-end"><StatusPill status={ts} /></span>
        </button>
      ); })}
    </>
  );
}

function ActionCard({ goal, action, view, open, onToggle }: { goal: Goal; action: Action; view: HcView; open: boolean; onToggle: () => void }) {
  const { env, scope, model } = view; const sc = { ...view.agg, goal: goal.code, action: action.code };
  const s = summarize(env!, sc, model);
  const steps = action.steps.filter((st) => scope.priority === undefined || (scope.priority === 'unassigned' ? st.priority === null : st.priority === scope.priority)).filter((st) => scope.level !== 'track' || st.tracks.length > 0);
  const statusOk = (st: PresentationStatus) => scope.status === undefined || st === scope.status;
  const visible = steps.filter((st) => scope.status === undefined || statusOk(presentationStatus(st.update)) || st.tracks.some((t) => statusOk(presentationStatus(t.update))));
  const r = rollup(steps); const u = action.update;
  return (
    <div className="rounded-lg border border-border/60 bg-card/70 overflow-hidden" data-action-card={action.code}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full text-left p-3 sm:p-4 hover:bg-muted/20 transition-colors">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5 min-w-0">
            <div className="flex items-center gap-2"><span className="rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-bold px-1.5 py-0.5 tabular-nums">{action.code}</span><StatusPill status={u ? u.status : NOT_REPORTED} /><span className="text-[10px] text-muted-foreground">Action status, as reported by the SPOC</span></div>
            <div className="mt-1 text-sm font-medium text-foreground leading-snug">{action.title}</div>
            <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><User className="w-3 h-3 shrink-0" /><span className="truncate">SPOC: {action.spoc ?? 'not recorded'}</span></div>
          </div>
          <div className="md:col-span-3">
            <ProgressMeter rollup={r} compact />
            <div className="mt-1 text-[10px] text-muted-foreground tabular-nums">SPOC-reported beside it: <span className="text-foreground font-medium" data-figure={`spoc-${action.code}`}>{u?.progressPct == null ? 'not reported' : `${u.progressPct}%`}</span></div>
          </div>
          <div className="md:col-span-3">
            <StatusBar dist={s.dist} height={10} />
            <div className="mt-1 text-[10px] text-muted-foreground tabular-nums">{s.coverage.submission.n} of {s.coverage.submission.total} obligations updated · {s.blockerFlags} blocker flag{s.blockerFlags === 1 ? '' : 's'}</div>
          </div>
          <div className="md:col-span-1 flex md:flex-col items-center md:items-end justify-between gap-1 text-[11px] tabular-nums text-muted-foreground">
            <span><span className="font-semibold text-foreground">{fmtUSD(s.budget.knownFixed)}</span></span>
            <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </div>
        </div>
      </button>
      {open && (
        <div className="border-t border-border/60 p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-3">
            <div className="rounded-lg border border-border/60 bg-background/40 p-3">
              <div className="flex items-center justify-between mb-1.5"><h4 className="text-xs font-semibold uppercase tracking-wide text-foreground flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" />Action update</h4><ClassChip kind={u?.prov.dataClass ?? 'synthetic'} /></div>
              {u ? (
                <>
                  <Kv k="Format">{u.format === 'comprehensive' ? 'Comprehensive' : 'Brief'}</Kv>
                  <Kv k="Reported status"><StatusPill status={u.status} /></Kv>
                  <Kv k="SPOC-reported progress">{fmtPct(u.progressPct)}</Kv>
                  <Kv k="Step roll-up (separate figure)">{fmtPct(r.mean, 0)} · {r.counted} of {r.total} Steps</Kv>
                  {u.summary && (
                    <div className="mt-2 rounded-md border border-emerald-500/40 bg-emerald-500/5 px-2.5 py-2 text-[11px] text-foreground leading-relaxed">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-300 mb-0.5">Authorized Summary</div>
                      <p>{u.summary}</p>
                    </div>
                  )}
                  {u.challenges && <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-[11px] text-foreground">{u.challenges}</p>}
                </>
              ) : <p className="text-xs text-muted-foreground">No Action update was submitted for this quarter.</p>}
            </div>
            <div className="rounded-lg border border-border/60 bg-background/40 p-3">
              <div className="flex items-center justify-between mb-1.5"><h4 className="text-xs font-semibold uppercase tracking-wide text-foreground">Action indicators ({action.indicators.length})</h4><ClassChip kind="institutional" /></div>
              {action.indicators.length ? <div className="space-y-1.5">{action.indicators.map((i) => <IndicatorLine key={i.id} ind={i} onOpen={(id) => view.set({ item: id })} />)}</div> : <EmptyNote>No indicator is recorded at Action level.</EmptyNote>}
            </div>
          </div>
          <div className="lg:col-span-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-muted-foreground px-1"><span>Steps and Tracks ({visible.length} of {action.steps.length} Steps shown)</span><span className="hidden md:inline">reported progress · budget lines · indicators · status</span></div>
            {visible.length ? visible.map((st) => <StepRows key={st.id} step={st} view={view} statusOk={statusOk} />) : <EmptyNote>No Step of this Action matches the filters.</EmptyNote>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function GoalExplorer({ view }: { view: HcView }) {
  const { env, periods, scope, model, set } = view;
  const [open, setOpen] = useState<string[]>(scope.action ? [scope.action] : []);
  useEffect(() => { if (scope.action) setOpen((o) => (o.includes(scope.action!) ? o : [...o, scope.action!])); }, [scope.action]);
  if (!env) return null;
  const goal = env.body.goals.find((g) => g.code === scope.goal) ?? env.body.goals[0];
  const gs = { ...view.agg, goal: goal.code, action: undefined };
  const s = summarize(env, gs, model);
  const series = periodSeries(periods, gs, model);
  const actions = goal.actions.filter((a) => scope.action === undefined || a.code === scope.action);
  return (
    <div className="space-y-4" data-testid="tab-explorer">
      {env.period.reportingMode === 'narrative-only' && <NarrativeOnlyNote label={env.period.label} narrativeItems={s.coverage.narrativeItems} />}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Goal">
        {env.body.goals.map((g) => { const on = g.code === goal.code; const m = summarize(env, { ...view.agg, goal: g.code, action: undefined }, model).progress.mean; return (
          <button key={g.id} type="button" role="tab" aria-selected={on} onClick={() => set({ goal: g.code, action: null })} title={g.title}
            className={`rounded-lg border px-3 py-1.5 text-left transition-colors ${on ? 'border-emerald-500 bg-emerald-500/10' : 'border-border/60 bg-card/60 hover:border-emerald-500/50'}`}>
            <span className={`block text-xs font-bold tabular-nums ${on ? 'text-emerald-600 dark:text-emerald-300' : 'text-foreground'}`}>Goal {g.code}</span>
            <span className="block text-[10px] text-muted-foreground tabular-nums">{fmtPct(m, 0)}</span>
          </button>
        ); })}
      </div>

      <Section title={`Goal ${goal.code} · ${goal.title}`} subtitle={<span className="inline-flex items-center gap-1"><User className="w-3 h-3" />Champion: {goal.champion ?? 'not recorded'} · {s.actions} Actions · {s.steps} Steps · {s.tracks} Tracks</span>} right={<><ClassChip kind="institutional" /><BasisChip basis={BASIS.progress} /></>}>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div><ProgressMeter rollup={s.progress} /><div className="mt-1 text-[10px] text-muted-foreground">Step-balanced: every Step of the Goal counts once</div></div>
          <div><StatusBar dist={s.dist} onPick={(st) => set({ status: st })} /><div className="mt-1 text-[10px] text-muted-foreground tabular-nums">{s.coverage.submission.n} of {s.coverage.submission.total} obligations updated · parent Steps {s.coverage.parentSteps.n} of {s.coverage.parentSteps.total}</div></div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['At Risk', s.reportedAtRisk], ['Blocked', s.blockedStatus], ['Blocker flags', s.blockerFlags]].map(([l, n]) => <div key={l as string} className="rounded-md border border-border/50 py-1.5"><div className="text-lg font-semibold tabular-nums text-foreground leading-none">{n}</div><div className="text-[9px] uppercase tracking-wide text-muted-foreground mt-1">{l}</div></div>)}
          </div>
          <div className="flex items-center justify-between gap-3"><div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">Reported progress by quarter</div><div className="text-[10px] text-muted-foreground mt-0.5">{series[0]?.label} to {series[series.length - 1]?.label}; {env.dataClass === 'official' ? 'only accepted published quarters are shown' : 'gaps are narrative-only quarters'}</div></div><Spark values={series.map((p) => p.progress.mean)} width={110} height={36} /></div>
        </div>
      </Section>

      <div className="space-y-3">
        {actions.map((a) => <ActionCard key={a.id} goal={goal} action={a} view={view} open={open.includes(a.code)} onToggle={() => setOpen((o) => (o.includes(a.code) ? o.filter((x) => x !== a.code) : [...o, a.code]))} />)}
      </div>
    </div>
  );
}

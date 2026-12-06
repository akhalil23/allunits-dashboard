import { Button } from '@/components/ui/button';
import { DatabaseZap, Loader2, ShieldAlert } from 'lucide-react';
import HealthcareSidebar from '@/components/healthcare/HealthcareSidebar';
import HealthcareHeader from '@/components/healthcare/HealthcareHeader';
import DataRibbon, { SyntheticMark } from '@/components/healthcare/DataRibbon';
import FilterBar from '@/components/healthcare/FilterBar';
import { ItemDetailSheet, ListSheet } from '@/components/healthcare/ItemDetail';
import ExecutiveSnapshot from '@/components/healthcare/tabs/ExecutiveSnapshot';
import StrategicGoalsOverview from '@/components/healthcare/tabs/StrategicGoalsOverview';
import GoalExplorer from '@/components/healthcare/tabs/GoalExplorer';
import QuarterlyExecution from '@/components/healthcare/tabs/QuarterlyExecution';
import DecisionBlockersBoard from '@/components/healthcare/tabs/DecisionBlockersBoard';
import KPIIntelligence from '@/components/healthcare/tabs/KPIIntelligence';
import BudgetIntelligence from '@/components/healthcare/tabs/BudgetIntelligence';
import { useHcView, type HCTabId } from '@/components/healthcare/use-hc-view';
import { HealthcareDataProvider, useHealthcareData, type HcDataState } from '@/lib/healthcare/HealthcareDataProvider';

const TITLES: Record<HCTabId, { title: string; subtitle: string }> = {
  snapshot:  { title: 'Healthcare Executive Snapshot',  subtitle: 'The Healthcare Strategic Plan in one view: progress, coverage, signals, budget and indicators' },
  goals:     { title: 'Strategic Goals Overview',       subtitle: 'The seven Goals side by side, and every Action at a glance' },
  explorer:  { title: 'Goal Explorer',                  subtitle: 'Goal → Action → Step → Track, each level with its own reported figures' },
  quarterly: { title: 'Quarterly Execution',            subtitle: 'Four independent coverage measures, quarter by quarter' },
  blockers:  { title: 'Decisions & Blockers',           subtitle: 'Four separate counts, blockers by category and age, and the records behind them' },
  kpi:       { title: 'KPI Intelligence',               subtitle: 'Indicators at Action, Step and Track level: wording, versions, result states and trends' },
  budget:    { title: 'Budget Intelligence',            subtitle: 'Six classifications, known fixed amounts, concentration and illustrative execution' },
};

const UNAVAILABLE: Record<Exclude<HcDataState, 'ready'>, { title: string; text: string }> = {
  loading:     { title: 'Loading the Healthcare dataset', text: 'The dataset is being requested for your account.' },
  refused:     { title: 'Healthcare dataset refused', text: 'The dataset files failed validation, so nothing is shown. A payload is accepted whole or not at all.' },
  unavailable: { title: 'Healthcare dataset not available', text: 'No dataset was delivered for this account: either the account is not authorized for Healthcare data, or no dataset has been published yet. No figure is shown and nothing is invented in its place.' },
  not_loaded:  { title: 'Healthcare dataset not loaded', text: 'The dataset files are not present in this copy, so no figure is shown and nothing is invented in their place.' },
};

function Unavailable({ state, problems, mode }: { state: Exclude<HcDataState, 'ready'>; problems: string[]; mode: string }) {
  const refused = state === 'refused';
  const Icon = state === 'loading' ? Loader2 : refused ? ShieldAlert : DatabaseZap;
  return (
    <div className="mx-auto mt-10 max-w-xl rounded-xl border border-dashed border-border bg-card/60 p-8 text-center" data-testid={state === 'loading' ? 'hc-dataset-loading' : 'hc-dataset-missing'} data-state={state}>
      <Icon className={`mx-auto h-9 w-9 text-muted-foreground ${state === 'loading' ? 'animate-spin' : ''}`} />
      <h3 className="mt-3 text-lg font-semibold text-foreground">{UNAVAILABLE[state].title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">{UNAVAILABLE[state].text}</p>
      {refused && <ul className="mt-3 text-left text-xs text-muted-foreground list-disc pl-5 space-y-1">{problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}{problems.length > 8 && <li>and {problems.length - 8} more</li>}</ul>}
    </div>
  );
}

function NotPublished({ quarter }: { quarter: string }) {
  return (
    <div className="mx-auto mt-10 max-w-xl rounded-xl border border-dashed border-border bg-card/60 p-8 text-center" data-testid="hc-quarter-not-published">
      <DatabaseZap className="mx-auto h-9 w-9 text-muted-foreground" />
      <h3 className="mt-3 text-lg font-semibold text-foreground">Quarter Not Published</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        No official publication has been received for {quarter}. Strategic reporting figures appear only once an authorized publication is received from the Reporting Studio.
      </p>
    </div>
  );
}

function HealthcareBody() {
  const view = useHcView();
  const { state, problems, source, mode } = useHealthcareData();
  const { tab, env } = view;
  return (
    <div className="flex h-screen bg-background" style={{ overflow: 'clip' }}>
      <HealthcareSidebar activeTab={tab} onTabChange={(t) => view.set({ tab: t === 'snapshot' ? null : t, item: null, list: null })} />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 min-h-0">
        <HealthcareHeader title={TITLES[tab].title} subtitle={TITLES[tab].subtitle} view={view} />
        {state === 'ready' && env && <DataRibbon env={env} />}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 md:p-6" data-testid="hc-main">
          {state !== 'ready' ? (
            <Unavailable state={state} problems={problems} mode={mode} />
          ) : !env ? (
            <><div className="flex flex-wrap gap-2">{view.periods.map(p => <Button key={p.period.key} variant="outline" size="sm" onClick={() => view.set({ q: p.period.key })}>{p.period.label}</Button>)}</div><NotPublished quarter={view.get('q') || 'this quarter'} /></>
          ) : (
            <>
              <FilterBar view={view} />
              {tab === 'snapshot'  && <ExecutiveSnapshot view={view} />}
              {tab === 'goals'     && <StrategicGoalsOverview view={view} />}
              {tab === 'explorer'  && <GoalExplorer view={view} />}
              {tab === 'quarterly' && <QuarterlyExecution view={view} />}
              {tab === 'blockers'  && <DecisionBlockersBoard view={view} />}
              {tab === 'kpi'       && <KPIIntelligence view={view} />}
              {tab === 'budget'    && <BudgetIntelligence view={view} />}
              <footer className="mt-6 pb-2 text-center text-[10px] text-muted-foreground">Healthcare Dashboard V3 · {source === 'server' ? 'stakeholder testing' : 'development preview'} · all methods provisional until approved · {mode === 'official' ? 'official Reporting Studio publications' : 'reported results are synthetic'}</footer>
              <ListSheet view={view} />
              <ItemDetailSheet view={view} />
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function HealthcareDashboard() {
  return (
    <HealthcareDataProvider>
      <HealthcareBody />
    </HealthcareDataProvider>
  );
}

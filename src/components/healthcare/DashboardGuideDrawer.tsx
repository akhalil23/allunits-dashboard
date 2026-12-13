import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, BookOpen, CheckCircle2, Clock, Ban } from 'lucide-react';
import { createContext, useContext, useState } from 'react';
import { BASIS, PARTIAL_SHARE_LABEL, BUDGET_CLASS_LABEL, BUDGET_CLASSES, KPI_STATE_LABEL, STATUS_ORDER, type Basis, type KpiState } from '@/lib/healthcare/calc';
import type { PeriodEnvelope } from '@/lib/healthcare/contract/types';
import { BUDGET_CLASS_COLOR, KPI_STATE_COLOR, NOT_REPORTED_FILL, STATUS_NOTE } from '@/lib/healthcare/status';
import DataRibbon from './DataRibbon';
import { ClassChip, StatusDot } from './parts';

interface Props { open: boolean; onOpenChange: (v: boolean) => void; env?: PeriodEnvelope | null; /** Every section open (printing, review, tests). */ expanded?: boolean }

const Expanded = createContext(false);
const Section = ({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) => {
  const all = useContext(Expanded);
  const [open, setOpen] = useState(defaultOpen || all);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border border-border/60 rounded-lg bg-card/60">
      <CollapsibleTrigger className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-card transition-colors">
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </CollapsibleTrigger>
      <CollapsibleContent className="px-4 pb-4 pt-1 text-xs text-muted-foreground leading-relaxed space-y-2">{children}</CollapsibleContent>
    </Collapsible>
  );
};
const Kbd = ({ children }: { children: React.ReactNode }) => <code className="px-1.5 py-0.5 rounded bg-muted/60 text-foreground text-[11px]">{children}</code>;
const Pill = ({ tone, children }: { tone: 'ok' | 'pending' | 'none'; children: React.ReactNode }) => {
  const cls = tone === 'ok' ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5' : tone === 'pending' ? 'border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/5' : 'border-border text-muted-foreground bg-muted/20';
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'pending' ? Clock : Ban;
  return <Badge variant="outline" className={`${cls} text-[10px] font-medium`}><Icon className="w-3 h-3 mr-1" />{children}</Badge>;
};
/** The method sentence comes from the calculation module itself, so the Guide cannot drift from the figures. */
const Method = ({ name, basis, children }: { name: string; basis: Basis; children?: React.ReactNode }) => (
  <div className="rounded-md border border-border/50 bg-background/40 px-3 py-2" data-guide-method={name}>
    <div className="flex items-center justify-between gap-2"><span className="font-semibold text-foreground">{name}</span><span className="flex items-center gap-1"><ClassChip kind="derived" from={basis.from} /><Pill tone={basis.provisional ? 'pending' : 'ok'}>{basis.provisional ? 'Provisional' : 'Settled'}</Pill></span></div>
    <p className="mt-1 text-foreground">{basis.method}.</p>
    {children && <div className="mt-1 space-y-1">{children}</div>}
  </div>
);

export const GUIDE_DISABLED = ['Expected progress', 'On Target / Below Target', 'Weighted completion', 'Composite risk score or index', 'Timeliness and overdue figures', 'Carry-forward of an earlier quarter\'s value', 'Attainment of institutional indicators'];

export default function DashboardGuideDrawer({ open, onOpenChange, env = null, expanded = false }: Props) {
  const official = env?.dataClass === 'official';
  return (
    <Expanded.Provider value={expanded}>
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto bg-background border-l border-border" data-testid="hc-guide">
        <SheetHeader className="mb-3 text-left">
          <SheetTitle className="flex items-center gap-2 text-foreground"><BookOpen className="w-4 h-4 text-emerald-500" />Healthcare Dashboard Guide · V3</SheetTitle>
          <SheetDescription>What each screen shows, where every value comes from, how each figure is calculated, and which methods are provisional or disabled.</SheetDescription>
        </SheetHeader>
        <div className="mb-3"><DataRibbon env={env} compact /></div>

        <div className="space-y-2.5">
          <Section title="1. Purpose and plan hierarchy" defaultOpen>
            <p>The dashboard gives Healthcare leadership one traceable view of the Strategic Plan: what was reported, what was not, and where attention is warranted. It reports; it does not judge performance.</p>
            <p><b className="text-foreground">Hierarchy:</b> <Kbd>Goal</Kbd> → <Kbd>Action</Kbd> → <Kbd>Step</Kbd> → <Kbd>Track</Kbd>. The plan holds 7 Goals, 21 Actions, 98 Steps and 58 Tracks. Tracks are optional: 14 Steps are divided into Tracks, the others are not.</p>
            <p><b className="text-foreground">Who reports what:</b> a Step or Track is updated by its Reporter each quarter; an Action is updated separately by its SPOC. Each Goal has a Champion. Only the Champion and SPOC text is shown; Reporter names, stakeholder lists and narrative text never are.</p>
          </Section>

          {official ? <Section title="2. Official publications" defaultOpen>
            <p>The Reporting Studio publishes a quarter while it is open for reporting and again once it is closed. A quarter still open is marked <b className="text-foreground">In progress</b>: its figures change as updates are submitted, and they are final only when the quarter is closed. Each accepted Contract 2.1.0 version carries its own plan structure, results, checksum and provenance.</p>
            <p>Corrections create new immutable versions. Failed transfers retain the last accepted version. An unpublished quarter has no official figures; synthetic results are never substituted.</p>
            <p>Official activation is separate from acceptance and requires owner authorization. The demonstration edition is preserved securely, not mixed with official results.</p>
            <p>Only authorized Action summaries are published. Confidential blocker descriptions, Reporter identities and other withheld fields are excluded. First-raised blocker quarters are not recorded, so duration is not established.</p>
          </Section> : (
          <Section title="2. Demonstration data: institutional, synthetic, derived" defaultOpen>
            <p>This version runs on an <b className="text-foreground">offline demonstration dataset</b>. Nothing is read from, or written to, a live system. Three classes of information are kept apart on every record and every figure:</p>
            <div className="space-y-1.5">
              <div><ClassChip kind="institutional" /> The plan structure from the authorized export: Goals, Actions, Steps, Tracks, priorities, indicator wording and versions, planned budget lines, Champion and SPOC text, and yes/no flags saying whether a Reporter is named.</div>
              <div><ClassChip kind="synthetic" /> Everything reported: statuses, progress values, blockers, milestones, Action updates, indicator results, illustrative targets, allocated and utilized amounts. Generated by rule for the demonstration; none of it is real.</div>
              <div><ClassChip kind="derived" /> Every calculated figure. Its chip names the classes it is built on, for example “Derived · institutional + synthetic”.</div>
            </div>
            <p><b className="text-foreground">Quarters:</b> Q1 and Q2 2026 are <i>narrative-only</i>: they hold migrated narrative and no structured report, so their figures read “Not reported”. Q3 2026, Q4 2026 (opened by default) and Q1 2027 are illustrative scenario quarters. Q3 2026 was re-issued: version 2 is in force and version 1 is kept on record as replaced.</p>
            <p>The amber “Synthetic demonstration data” ribbon stays on every tab, drill-down, this Guide and every Advisor answer.</p>
          </Section>
)}

          <Section title="3. Finding your way: tabs, filters, drill-downs">
            <p><b className="text-foreground">Seven tabs:</b> Executive Snapshot, Goals Overview, Goal Explorer, Quarterly Execution, Decisions &amp; Blockers, KPI Intelligence, Budget Intelligence.</p>
            <p><b className="text-foreground">Filters</b> are the same on every tab: quarter, Goal, Action, priority, status and level (Steps or Tracks), plus the obligation model (142 or 156). They are kept in the page address, so a view can be reloaded or shared with someone who has access.</p>
            <p><b className="text-foreground">The status filter</b> narrows lists and the Explorer only. Totals and charts always keep every status, otherwise a coverage figure would describe only the items already selected.</p>
            <p><b className="text-foreground">Drill-down:</b> every count opens the records behind it; every record opens its detail (plan structure, this quarter's report, history across quarters, Tracks, indicators, budget lines). An indicator opens its wording, versions and trend.</p>
          </Section>

          <Section title="4. Statuses and colours">
            <p>Seven statuses are shown exactly as reported, plus one presentation state for silence. Each has one colour on every tab.</p>
            <div className="space-y-1">
              {STATUS_ORDER.map((s) => <div key={s} className="flex items-start gap-2" data-guide-status={s}><span className="mt-0.5"><StatusDot status={s} /></span><span><b className="text-foreground">{s}</b> — {STATUS_NOTE[s]}</span></div>)}
            </div>
            <p>“Not Reported” is drawn hatched <span className="inline-block w-6 h-2.5 align-middle rounded-sm" style={{ background: NOT_REPORTED_FILL }} /> wherever it appears, so missing information is never read as a zero or as a reported value. Deferred is neutral: a decision, not a failure.</p>
          </Section>

          <Section title="5. Coverage: four independent measures">
            <p>Four questions with four denominators. They are <b className="text-foreground">not a funnel</b>: none is a stage of another and they are never multiplied or added.</p>
            <Method name="Submission coverage" basis={BASIS.submission}>
              <p>An <b className="text-foreground">obligation</b> is an item expected to report. Default model: the 142 leaf items (Tracks, and Steps without Tracks). Updates submitted by the 14 parent Steps are shown beside the figure, never inside it. Alternative model: 156 items (every Step and every Track), selectable in the filter bar.</p>
              <p>Migrated narrative never counts as a submitted report.</p>
            </Method>
            <Method name="Reporter assignment coverage" basis={BASIS.assignment}><p>It says whether a Reporter is named, not whether the item can report. “Not known” is kept apart from “no”.</p></Method>
            <Method name="Reporting-state distribution" basis={BASIS.distribution} />
            <Method name="Action SPOC coverage" basis={BASIS.spoc}><p>A separate report from the Step and Track updates.</p></Method>
            <p>No deadline is recorded for a quarter, so no overdue or timeliness figure exists.</p>
          </Section>

          <Section title="6. Reported progress">
            <Method name="Step-balanced roll-up" basis={BASIS.progress}>
              <p>A Goal, Action or plan figure is the mean over its eligible Steps <b className="text-foreground">directly</b>, never a mean of Action or Goal means. It is always shown with “counted of total” Steps.</p>
              <p><b className="text-foreground">A Step's value follows its configured source.</b> Direct: the Step's own reported value; if that is missing the Step is Not reported and Track progress is not substituted. Derived: the mean of its reporting Tracks, with “n of m” and the possible range. All 98 Steps are configured as direct today.</p>
              <p>For a direct Step with Tracks, the Track-derived figure is shown beside it as a separate measure.</p>
              <p>The progress the SPOC reports for an Action is shown beside the roll-up and never merged with it. Nothing is carried forward from an earlier quarter.</p>
            </Method>
            <p><b className="text-foreground">Alternative not used:</b> a flat mean over every reporting Step and Track together would let a Step with many Tracks weigh more than a Step with none.</p>
          </Section>

          <Section title="7. Signals: four separate counts">
            <Method name="Signals" basis={BASIS.signals}>
              <p><b className="text-foreground">Reported At Risk</b>: the update states At Risk. <b className="text-foreground">Blocked status</b>: the update states Blocked. <b className="text-foreground">Blocker flag</b>: a blocker with one of six categories is recorded on the update, whatever its status.</p>
              <p><b className="text-foreground">Derived attention signals</b>: {official ? "missing updates or moves to At Risk or Blocked across consecutive publications. Blocker duration is not used." : "a blocker standing two quarters or more; missing updates or moves to At Risk or Blocked across consecutive quarters."}</p>
              <p>One obligation can appear in several counts. No composite risk score is calculated.</p>
            </Method>
          </Section>

          <Section title="8. Budget">
            <p>Every Step falls into one or more of six classifications. Each line is counted once; a Track's line is counted under its Step; totals come from lines only, never from rolled-up levels.</p>
            <div className="space-y-1">
              {BUDGET_CLASSES.map((c) => <div key={c} className="flex items-start gap-2" data-guide-budget={c}><span className="mt-1 w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: c === 'missing_line' ? NOT_REPORTED_FILL : BUDGET_CLASS_COLOR[c] }} /><span><b className="text-foreground">{BUDGET_CLASS_LABEL[c]}</b> — {({ fixed_positive: 'a recorded amount above zero; enters the total.', genuine_zero: 'a recorded amount of $0; a value, not a gap.', estimated_range: 'a minimum and maximum; shown beside the total, never inside it.', tbd: 'recorded as to be determined; no amount enters the total, even where a note mentions one.', missing_line: 'nothing recorded for the Step; not a zero and not “no budget required”.', no_budget_required: 'recorded as needing no budget.' } as const)[c]}</span></div>)}
            </div>
            <Method name="Known Fixed Planned Budget" basis={BASIS.budgetPlan}><p>The known part of the plan's budget, not its total cost. Planned amounts are not expenditure.</p></Method>
            <Method name="Allocation and utilization ratios" basis={BASIS.budgetExecution}><p>The institution has recorded no allocated or utilized amount. The execution panel uses synthetic amounts on a few lines to show how it would read. A line with $0 allocated forms no ratio.</p></Method>
            <p>Each Action's own reported progress is shown beside its budget (an earlier version showed the Goal's figure there).</p>
          </Section>

          <Section title="9. Indicators (KPI Intelligence)">
            <p>Indicators exist at Action, Step and Track level and are shown with their wording exactly as recorded. When an indicator is redefined, each result stays tied to the version it was measured against; a change between quarters is stated only inside one version.</p>
            <Method name="Result states" basis={BASIS.kpi}>
              <div className="flex flex-wrap gap-x-3 gap-y-1">{(Object.keys(KPI_STATE_LABEL) as KpiState[]).map((k) => <span key={k} className="inline-flex items-center gap-1.5" data-guide-kpi={k}><span className="w-2.5 h-2.5 rounded-sm" style={{ background: k === 'no_result' ? NOT_REPORTED_FILL : KPI_STATE_COLOR[k] }} /><b className="text-foreground">{KPI_STATE_LABEL[k]}</b></span>)}</div>
              <p>Measured, Not Measured and Not Applicable are answers recorded by the reporter. No Result means nothing was recorded.</p>
            </Method>
            <Method name="Illustrative attainment" basis={BASIS.achievement}><p>No structured target is on record for any institutional indicator, so institutional attainment is not calculated. A small number of indicators carry a target invented for the demonstration, always labelled illustrative. Against such a target a measured value is <b className="text-foreground">Met</b>, <b className="text-foreground">Partially met</b> (at least {PARTIAL_SHARE_LABEL} of the way to the target: value ÷ target when higher is better, target ÷ value when lower is better) or <b className="text-foreground">Not met</b>; an indicator with no measured value in the quarter is counted apart. The {PARTIAL_SHARE_LABEL} line is a demonstration convention, not an institutional rule.</p></Method>
          </Section>

          <Section title="10. Method status">
            <div className="flex items-center gap-2"><Pill tone="ok">Settled</Pill> Known Fixed Planned Budget (a sum of recorded lines); counts of records.</div>
            <div className="flex items-start gap-2"><Pill tone="pending">Provisional</Pill><span>The 142-obligation model; Step-balanced progress; the four coverage measures; the attention signals; budget ratios; result-state counts. Each awaits stakeholder approval and is defined in one place, so it can change without touching the screens.</span></div>
            <div><Pill tone="none">Disabled</Pill><ul className="mt-1 list-disc pl-5 space-y-0.5">{GUIDE_DISABLED.map((d) => <li key={d} data-guide-disabled>{d}</li>)}</ul><p className="mt-1">These need an approved method, target or deadline that the plan record does not hold. No University dashboard calculation is used here.</p></div>
          </Section>

          <Section title="11. The Advisor">
            <p>{official && <b className="text-foreground">The demonstration Advisor is disabled for official publications. </b>}The Advisor in this version is a <b className="text-foreground">local demonstration alternative</b>, not an AI model. It recognises a fixed set of topics, reads its answers from the same calculations as the screens for the quarter and filters in view, and calls no external service.</p>
            <p>It does not explain causes, judge performance, forecast or recommend, and it does not calculate disabled methods. Every answer carries the synthetic-data label. The live AI Advisor is deferred until the production data path is approved.</p>
          </Section>
        </div>
      </SheetContent>
    </Sheet>
    </Expanded.Provider>
  );
}

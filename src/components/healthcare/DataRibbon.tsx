import { FlaskConical, ShieldCheck } from 'lucide-react';
import type { PeriodEnvelope } from '@/lib/healthcare/contract/types';
import { ClassChip } from './parts';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Shown on every tab, drill-down, the Guide and every Advisor answer: results are synthetic. */
export function SyntheticMark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-sm bg-amber-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-black whitespace-nowrap ${className}`} data-testid="synthetic-mark">
      <FlaskConical className="w-3 h-3" />Synthetic demonstration data
    </span>
  );
}

/** Shown when an official publication is active. */
export function OfficialMark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-sm bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-foreground whitespace-nowrap ${className}`} data-testid="official-mark">
      <ShieldCheck className="w-3 h-3" />Official publication
    </span>
  );
}

export default function DataRibbon({ env, compact }: { env: PeriodEnvelope | null; compact?: boolean }) {
  if (compact || !env) {
    const isOfficial = env?.dataClass === 'official';
    return (
      <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2.5 py-1.5 text-[11px] text-foreground ${isOfficial ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-amber-500/50 bg-amber-500/10'}`} data-testid="hc-ribbon-compact">
        {isOfficial ? <OfficialMark /> : <SyntheticMark />}
        <span className="text-muted-foreground">
          {isOfficial ? `Official Reporting Studio publication${env ? ` · ${env.period.label} · v${env.publication.version}${env.period.institutionalState === 'open' ? ' · quarter in progress' : ''}` : ''}` : `Reported results are illustrative${env ? ` · ${env.period.label} · publication v${env.publication.version}` : ''}. The plan structure is institutional.`}
        </span>
      </div>
    );
  }
  const narrative = env.period.reportingMode === 'narrative-only';
  const isOfficial = env.dataClass === 'official';

  return (
    <div className={`shrink-0 border-b px-3 sm:px-5 md:px-6 py-2 bg-background ${isOfficial ? 'border-emerald-500/50' : 'border-amber-500/50'}`} data-testid="hc-ribbon"
      style={{ backgroundImage: isOfficial ? 'none' : 'repeating-linear-gradient(135deg, rgba(245,158,11,0.10) 0 10px, rgba(245,158,11,0.03) 10px 20px)' }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
        {isOfficial ? <OfficialMark /> : <SyntheticMark />}
        <span className="font-semibold text-foreground">{env.period.label}</span>
        {isOfficial && env.period.institutionalState === 'open' && <span className="rounded-sm border border-amber-500/60 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground whitespace-nowrap" data-testid="hc-in-progress">In progress</span>}
        <span className="text-muted-foreground">Publication v{env.publication.version}{env.publication.version > 1 ? ` (${env.publication.reissueReason ? `Corrected: ${env.publication.reissueReason}` : 'Corrected'})` : ''} · {day(env.publication.publishedAt)}</span>
        <span className="text-muted-foreground hidden md:inline">
          {isOfficial ? `Source: Reporting Studio (official)${env.period.institutionalState === 'open' ? ' · quarter in progress, figures update as reports are submitted' : ''}` : (narrative ? 'Narrative-only quarter: no structured reporting exists' : `Scenario: ${env.scenario?.name ?? '—'}${env.scenario ? ` · generated ${day(env.scenario.generatedAt)}` : ''}`)}
        </span>
        <span className="text-muted-foreground hidden xl:inline">Structure as of {day(env.structureAsOf)}</span>
        <span className="ml-auto flex items-center gap-1.5">
          <ClassChip kind="institutional" /><span className="text-muted-foreground hidden lg:inline">plan structure</span>
          <ClassChip kind={isOfficial ? 'institutional' : 'synthetic'} /><span className="text-muted-foreground hidden lg:inline">reported results</span>
          <ClassChip kind="derived" /><span className="text-muted-foreground hidden lg:inline">calculated</span>
        </span>
      </div>
    </div>
  );
}

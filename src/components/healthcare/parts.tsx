/** Shared Healthcare V3 presentation parts. One wording and one colour per status everywhere. */
import { useHealthcareData } from '@/lib/healthcare/HealthcareDataProvider';
import type { ReactNode } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip as ChartTooltip } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Explanation } from './Explanation';
import { InfoTip } from '@/components/ui/info-tip';
import { STATUS_ORDER, type Basis, type Distribution, type Item, type Rollup } from '@/lib/healthcare/calc';
import { NOT_REPORTED, type DataClass, type PresentationStatus } from '@/lib/healthcare/contract/types';
import { fmtPct, NOT_REPORTED_FILL, priorityLabel, STATUS_COLOR } from '@/lib/healthcare/status';

const CLASS_STYLE: Record<DataClass, string> = {
  institutional: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/5',
  synthetic: 'border-amber-600/60 dark:border-amber-500/50 text-amber-800 dark:text-amber-300 bg-amber-500/10',
  derived: 'border-sky-500/40 text-sky-700 dark:text-sky-300 bg-sky-500/5',
};
const CLASS_LABEL: Record<DataClass, string> = { institutional: 'Institutional', synthetic: 'Synthetic', derived: 'Derived' };

/** Data class of a record or figure. For a derived figure, `from` says which layers it is built on. */
export function ClassChip({ kind, from, className = '', compact }: { kind: DataClass; from?: readonly DataClass[]; className?: string; compact?: boolean }) {
  const { mode } = useHealthcareData();
  if (mode === 'official') { kind = kind === 'synthetic' ? 'institutional' : kind; from = from ? [...new Set(from.map(f => f === 'synthetic' ? 'institutional' as const : f))] : from; }
  const full = kind === 'derived' && from?.length ? `Derived · ${from.map((f) => CLASS_LABEL[f].toLowerCase()).join(' + ')}` : CLASS_LABEL[kind];
  const text = compact && kind === 'derived' && from && from.length > 1 ? 'Derived · incl. synthetic' : full;
  const tone = kind === 'derived' && from?.includes('synthetic') ? CLASS_STYLE.synthetic : CLASS_STYLE[kind];
  return <Badge variant="outline" title={full} className={`text-[9px] font-medium uppercase tracking-wide px-1.5 py-0 h-4 whitespace-nowrap ${tone} ${className}`}>{text}</Badge>;
}
export const BasisChip = ({ basis, compact }: { basis: Basis; compact?: boolean }) => <ClassChip kind="derived" from={basis.from} compact={compact} />;

export function Section({ title, subtitle, explanation, right, children, className = '' }: { title: string; subtitle?: ReactNode; explanation?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={`border-border/60 bg-card/70 ${className}`}>
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 mb-3">
          <div className="min-w-[min(100%,15rem)] flex-1">
            <div className="flex items-center gap-1"><h3 className="text-sm font-semibold text-foreground leading-tight">{title}</h3>{explanation && <Explanation label={title}>{explanation}</Explanation>}</div>
            {subtitle && <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{subtitle}</p>}
          </div>
          {right && <div className="flex items-center gap-1.5 max-w-full flex-wrap justify-end">{right}</div>}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

export interface StatProps { label: string; value: string; sub?: ReactNode; color?: string; tooltip?: string; chip?: ReactNode; onClick?: () => void; muted?: boolean; figure?: string }
export function Stat({ label, value, sub, color, tooltip, chip, onClick, muted, figure }: StatProps) {
  const body = (
    <Card className={`border-border/60 bg-card/70 h-full text-left ${onClick ? 'transition-colors hover:border-emerald-500/50 hover:bg-card' : ''}`}>
      <CardContent className="p-3 sm:p-4 flex flex-col h-full">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[10px] sm:text-[11px] uppercase tracking-wide text-muted-foreground leading-tight">{label}</span>
          {tooltip && <InfoTip text={tooltip} />}
        </div>
        <div data-figure={figure} className={`mt-1.5 font-semibold tabular-nums leading-tight ${muted ? 'text-base text-muted-foreground italic' : 'text-2xl sm:text-[28px]'}`} style={muted ? undefined : { color }}>{value}</div>
        {sub && <div className="mt-1 text-[11px] text-muted-foreground leading-snug">{sub}</div>}
        {chip && <div className="mt-auto pt-2">{chip}</div>}
      </CardContent>
    </Card>
  );
  return onClick ? <button type="button" onClick={onClick} className="block w-full h-full rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60">{body}</button> : body;
}

export function StatusDot({ status, size = 10 }: { status: PresentationStatus; size?: number }) {
  return <span className="inline-block rounded-sm shrink-0" style={{ width: size, height: size, background: status === NOT_REPORTED ? NOT_REPORTED_FILL : STATUS_COLOR[status], border: status === NOT_REPORTED ? '1px dashed rgba(148,163,184,0.8)' : undefined }} />;
}
export function StatusPill({ status }: { status: PresentationStatus }) {
  const none = status === NOT_REPORTED;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${none ? 'border border-dashed border-slate-400/60 text-muted-foreground italic' : ''}`}
      style={none ? undefined : { background: `${STATUS_COLOR[status]}22`, color: STATUS_COLOR[status], border: `1px solid ${STATUS_COLOR[status]}55` }}>
      <StatusDot status={status} size={7} />{status}
    </span>
  );
}
export function StatusLegend({ dist, onPick, active }: { dist: Distribution; onPick?: (s: PresentationStatus) => void; active?: PresentationStatus }) {
  return (
    <div className="grid grid-cols-2 gap-x-2 sm:gap-x-4 gap-y-1.5">
      {STATUS_ORDER.map((s) => (
        <button key={s} type="button" disabled={!onPick} onClick={() => onPick?.(s)}
          className={`flex items-center justify-between gap-2 text-xs rounded px-1.5 py-1 text-left ${onPick ? 'hover:bg-muted/50' : ''} ${active === s ? 'bg-muted/60' : ''}`}>
          <span className="flex items-center gap-2 min-w-0"><StatusDot status={s} /><span className={`truncate ${s === NOT_REPORTED ? 'italic text-muted-foreground' : 'text-foreground'}`}>{s}</span></span>
          <span className="tabular-nums font-semibold text-foreground whitespace-nowrap shrink-0">{dist[s]}<span className="text-muted-foreground font-normal"> · {dist.total ? Math.round((dist[s] / dist.total) * 100) : 0}%</span></span>
        </button>
      ))}
    </div>
  );
}
/** Stacked comparison bar. Not Reported is hatched, so silence is never read as a reported value. */
export function StatusBar({ dist, height = 14, onPick }: { dist: Distribution; height?: number; onPick?: (s: PresentationStatus) => void }) {
  if (!dist.total) return <div className="text-[11px] italic text-muted-foreground">No obligation in this view</div>;
  return (
    <div className="flex w-full overflow-hidden rounded-sm bg-muted/30" style={{ height }} role="img" aria-label={STATUS_ORDER.map((s) => `${s} ${dist[s]}`).join(', ')}>
      {STATUS_ORDER.filter((s) => dist[s] > 0).map((s) => (
        <div key={s} title={`${s}: ${dist[s]} of ${dist.total}`} onClick={onPick ? (e) => { e.stopPropagation(); onPick(s); } : undefined}
          className={onPick ? 'cursor-pointer hover:opacity-80' : ''} style={{ width: `${(dist[s] / dist.total) * 100}%`, background: s === NOT_REPORTED ? NOT_REPORTED_FILL : STATUS_COLOR[s] }} />
      ))}
    </div>
  );
}
export function StatusDonut({ dist, onPick, centre }: { dist: Distribution; onPick?: (s: PresentationStatus) => void; centre?: { value: string; label: string } }) {
  const data = STATUS_ORDER.filter((s) => dist[s] > 0).map((s) => ({ name: s, value: dist[s] }));
  return (
    <div className="relative h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <defs>
            <pattern id="hc-not-reported" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="#94A3B8" fillOpacity="0.16" /><rect width="3.5" height="8" fill="#94A3B8" fillOpacity="0.75" />
            </pattern>
          </defs>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="92%" strokeWidth={0} paddingAngle={1} isAnimationActive={false}
            onClick={(d: { name?: string }) => d?.name && onPick?.(d.name as PresentationStatus)} className={onPick ? 'cursor-pointer' : ''}>
            {data.map((d) => <Cell key={d.name} fill={d.name === NOT_REPORTED ? 'url(#hc-not-reported)' : STATUS_COLOR[d.name as PresentationStatus]} />)}
          </Pie>
          <ChartTooltip contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12, color: 'hsl(var(--popover-foreground))' }}
            itemStyle={{ color: 'hsl(var(--popover-foreground))' }} formatter={(v: number, n: string) => [`${v} of ${dist.total}`, n]} />
        </PieChart>
      </ResponsiveContainer>
      {centre && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums text-foreground">{centre.value}</span>
          <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{centre.label}</span>
        </div>
      )}
    </div>
  );
}

/** Reported progress with "counted of total". Nothing reported is drawn as a hatched mark, never as a zero bar. */
export function ProgressMeter({ rollup, unit = 'Steps', color = '#10B981', compact }: { rollup: Rollup; unit?: string; color?: string; compact?: boolean }) {
  const none = rollup.mean === null;
  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between gap-2">
        <span className={none ? 'text-xs italic text-muted-foreground' : `${compact ? 'text-sm' : 'text-base'} font-semibold tabular-nums text-foreground`}>{fmtPct(rollup.mean)}</span>
        <span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">{rollup.counted} of {rollup.total} {unit}</span>
      </div>
      <div className="mt-1 h-2 w-full rounded-sm overflow-hidden" style={none ? { background: NOT_REPORTED_FILL, border: '1px dashed rgba(148,163,184,0.6)' } : { background: 'hsl(var(--muted) / 0.5)' }}>
        {!none && <div className="h-full rounded-sm" style={{ width: `${rollup.mean}%`, background: color }} />}
      </div>
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground">{children}</div>;
}

/** List of Steps and Tracks; a row opens the item's detail. */
export function ItemTable({ items, onOpen, max = 12, extra }: { items: Item[]; onOpen: (id: string) => void; max?: number; extra?: (i: Item) => ReactNode }) {
  if (!items.length) return <EmptyNote>No item in this view.</EmptyNote>;
  return (
    <div className="space-y-1">
      {items.slice(0, max).map((i) => (
        <button key={i.id} type="button" onClick={() => onOpen(i.id)} className="w-full text-left flex items-center gap-2.5 rounded-md border border-border/50 bg-background/40 px-2.5 py-1.5 hover:border-emerald-500/50 hover:bg-muted/30 transition-colors">
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground w-16 shrink-0">{i.code}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-xs text-foreground truncate">{i.title}</span>
            {extra && <span className="block text-[10px] text-muted-foreground truncate">{extra(i)}</span>}
          </span>
          <span className="hidden md:inline text-[10px] text-muted-foreground whitespace-nowrap">{i.kind === 'track' ? 'Track' : 'Step'} · {priorityLabel(i.priority)}</span>
          <StatusPill status={i.status} />
        </button>
      ))}
      {items.length > max && <div className="text-[11px] text-muted-foreground pt-1">and {items.length - max} more — narrow the view with the filters above.</div>}
    </div>
  );
}

/** Shown when the selected quarter holds migrated narrative only: no structured figure exists for it. */
export function NarrativeOnlyNote({ label, narrativeItems }: { label: string; narrativeItems: number }) {
  return (
    <div className="mb-4 rounded-lg border border-dashed border-slate-400/60 bg-muted/20 px-4 py-3 text-xs text-muted-foreground" data-testid="hc-narrative-only">
      <span className="font-semibold text-foreground">{label} is a narrative-only quarter.</span> No structured update, indicator result or Action update exists for it, so reported figures read “Not reported”.
      Migrated narrative is on file for <span className="font-semibold text-foreground tabular-nums">{narrativeItems}</span> active items (availability only: the text is not shown and never counts as a submitted report). The plan structure and planned budget below are institutional and unchanged.
    </div>
  );
}
export function Jump({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap">{children} →</button>;
}

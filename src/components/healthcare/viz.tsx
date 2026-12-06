/** Healthcare V3 chart parts shared by every tab: one tooltip, one axis style, one hatch for "nothing recorded". */
import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { fmtDelta, NOT_REPORTED_FILL } from '@/lib/healthcare/status';

export const TIP = {
  contentStyle: { background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12, color: 'hsl(var(--popover-foreground))', boxShadow: '0 8px 24px rgba(0,0,0,0.25)' },
  itemStyle: { color: 'hsl(var(--popover-foreground))', padding: 0 },
  labelStyle: { color: 'hsl(var(--popover-foreground))', fontWeight: 600, marginBottom: 4 },
  cursor: { fill: 'hsl(var(--muted) / 0.35)' },
} as const;
export const AXIS = { tick: { fill: 'hsl(var(--muted-foreground))', fontSize: 11 }, axisLine: { stroke: 'hsl(var(--border))' }, tickLine: false } as const;
export const GRID = { stroke: 'hsl(var(--border))', strokeDasharray: '3 3', strokeOpacity: 0.6 } as const;

/** SVG pattern for recharts fills; use fill="url(#hc-hatch)". */
export function HatchDefs() {
  return (
    <defs>
      <pattern id="hc-hatch" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
        <rect width="8" height="8" fill="#94A3B8" fillOpacity="0.16" /><rect width="3.5" height="8" fill="#94A3B8" fillOpacity="0.75" />
      </pattern>
    </defs>
  );
}

/** Ring showing "n of total". An empty denominator is drawn dashed, never as 0%. */
export function Ring({ n, total, color, size = 112, children }: { n: number; total: number; color: string; size?: number; children?: ReactNode }) {
  const r = size / 2 - 9; const c = 2 * Math.PI * r; const pct = total > 0 ? n / total : null;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="hsl(var(--muted))" strokeOpacity={0.6} strokeWidth={9} strokeDasharray={pct === null ? '3 5' : undefined} />
        {pct !== null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        {children ?? <><span className="text-xl font-semibold tabular-nums text-foreground">{pct === null ? '—' : `${Math.round(pct * 100)}%`}</span><span className="text-[10px] text-muted-foreground tabular-nums">{n} of {total}</span></>}
      </div>
    </div>
  );
}

export interface MixPart { key: string; label: string; value: number; color: string; hatched?: boolean }
/** Stacked share bar. A hatched part means "nothing recorded". */
export function MixBar({ parts, height = 16, onPick, unit = '' }: { parts: MixPart[]; height?: number; onPick?: (key: string) => void; unit?: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return <div className="h-4 rounded-sm border border-dashed border-border/70" />;
  return (
    <div className="flex w-full overflow-hidden rounded-sm" style={{ height }} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
      {parts.filter((p) => p.value > 0).map((p) => (
        <div key={p.key} title={`${p.label}: ${p.value}${unit} of ${total}${unit}`} onClick={onPick ? () => onPick(p.key) : undefined}
          className={`border-r border-background/60 last:border-r-0 ${onPick ? 'cursor-pointer hover:opacity-80' : ''}`} style={{ width: `${(p.value / total) * 100}%`, background: p.hatched ? NOT_REPORTED_FILL : p.color }} />
      ))}
    </div>
  );
}
export function MixLegend({ parts, onPick, cols = 2, showZero = true }: { parts: MixPart[]; onPick?: (key: string) => void; cols?: 1 | 2 | 3; showZero?: boolean }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className={`grid gap-x-4 gap-y-1 ${cols === 1 ? 'grid-cols-1' : cols === 3 ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-2'}`}>
      {parts.filter((p) => showZero || p.value > 0).map((p) => (
        <button key={p.key} type="button" disabled={!onPick || !p.value} onClick={() => onPick?.(p.key)} className={`flex items-center justify-between gap-2 text-xs rounded px-1.5 py-1 text-left ${onPick && p.value ? 'hover:bg-muted/50' : ''}`}>
          <span className="flex items-center gap-2 min-w-0">
            <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.hatched ? NOT_REPORTED_FILL : p.color, border: p.hatched ? '1px dashed rgba(148,163,184,0.8)' : undefined }} />
            <span className={`truncate ${p.value ? 'text-foreground' : 'text-muted-foreground'}`}>{p.label}</span>
          </span>
          <span className="tabular-nums font-semibold text-foreground whitespace-nowrap shrink-0">{p.value}<span className="text-muted-foreground font-normal"> · {total ? Math.round((p.value / total) * 100) : 0}%</span></span>
        </button>
      ))}
    </div>
  );
}

/** Change against the previous quarter. Direction only; no target is implied. */
export function Delta({ value, unit = ' pts', vs, neutral }: { value: number | null; unit?: string; vs?: string; neutral?: boolean }) {
  if (value === null) return <span className="text-[11px] text-muted-foreground">No earlier figure to compare</span>;
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : ArrowRight;
  const tone = neutral || value === 0 ? 'text-muted-foreground' : value > 0 ? 'text-emerald-500' : 'text-amber-500';
  return <span className={`inline-flex items-center gap-0.5 text-[11px] tabular-nums ${tone}`}><Icon className="w-3 h-3" />{fmtDelta(value, unit)}{vs && <span className="text-muted-foreground">&nbsp;vs {vs}</span>}</span>;
}

/** Small trend line; a quarter without a value leaves a gap. */
export function Spark({ values, color = '#10B981', width = 96, height = 28, max = 100, groups }: { values: (number | null)[]; color?: string; width?: number; height?: number; max?: number; /** The line breaks where the group changes (e.g. a new definition version). */ groups?: (string | number)[] }) {
  const x = (i: number) => (values.length > 1 ? 3 + (i * (width - 6)) / (values.length - 1) : width / 2); const y = (v: number) => height - 3 - (v / max) * (height - 6);
  const segs: string[] = []; let cur: string[] = [];
  values.forEach((v, i) => { if (groups && i > 0 && groups[i] !== groups[i - 1] && cur.length) { segs.push(cur.join(' ')); cur = []; } if (v === null) { if (cur.length) segs.push(cur.join(' ')); cur = []; } else cur.push(`${x(i)},${y(v)}`); });
  if (cur.length) segs.push(cur.join(' '));
  return (
    <svg width={width} height={height} className="shrink-0" role="img" aria-label="Trend across quarters">
      {segs.map((s, i) => <polyline key={i} points={s} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />)}
      {values.map((v, i) => (v === null ? <line key={i} x1={x(i)} x2={x(i)} y1={height - 6} y2={height - 2} stroke="rgba(148,163,184,0.7)" strokeDasharray="1 2" /> : <circle key={i} cx={x(i)} cy={y(v)} r={i === values.length - 1 ? 2.6 : 1.6} fill={color} />))}
    </svg>
  );
}

/** Horizontal bar with an optional marker for the previous quarter. `value === null` is drawn hatched. */
export function HBar({ value, previous, color = '#10B981', height = 10 }: { value: number | null; previous?: number | null; color?: string; height?: number }) {
  return (
    <div className="relative w-full rounded-sm" style={{ height, ...(value === null ? { background: NOT_REPORTED_FILL, border: '1px dashed rgba(148,163,184,0.6)' } : { background: 'hsl(var(--muted) / 0.5)' }) }}>
      {value !== null && <div className="h-full rounded-sm transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />}
      {previous !== null && previous !== undefined && <div className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-foreground/70" style={{ left: `${Math.max(0, Math.min(100, previous))}%` }} title={`Previous quarter: ${previous.toFixed(0)}%`} />}
    </div>
  );
}

export function Kv({ k, children }: { k: string; children: ReactNode }) {
  return <div className="flex items-start justify-between gap-3 py-1 text-xs border-b border-border/40 last:border-b-0"><span className="text-muted-foreground shrink-0">{k}</span><span className="text-foreground text-right min-w-0">{children}</span></div>;
}

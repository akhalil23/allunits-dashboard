import { FilterX, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { STATUS_ORDER } from '@/lib/healthcare/calc';
import { StatusDot } from './parts';
import type { HcView } from './use-hc-view';

const ALL = 'all';
function Pick({ label, value, onChange, options, width = 'w-[150px]' }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: React.ReactNode }[]; width?: string }) {
  const on = value !== ALL;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={`h-8 ${width} text-xs bg-card/70 ${on ? 'border-emerald-500/60 text-foreground' : 'border-border/70 text-muted-foreground'}`}>
        <span className="truncate"><span className="text-muted-foreground">{label}: </span><SelectValue /></span>
      </SelectTrigger>
      <SelectContent className="max-h-80">
        <SelectItem value={ALL} className="text-xs">All</SelectItem>
        {options.map((o) => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** The same filters on every tab; all of them live in the address. */
export default function FilterBar({ view }: { view: HcView }) {
  const { env, periods, scope, model, set } = view;
  if (!env) return null;
  const goals = env.body.goals;
  const actions = goals.filter((g) => scope.goal === undefined || g.code === scope.goal).flatMap((g) => g.actions);
  const v = (x: string | number | undefined) => (x === undefined ? ALL : String(x));
  const put = (k: string) => (val: string) => set({ [k]: val === ALL ? null : val, ...(k === 'goal' ? { action: null } : {}) });
  return (
    <div className="mb-4 space-y-2" data-testid="hc-filters">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-border/70 bg-card/70 p-0.5" role="group" aria-label="Quarter">
          {periods.map((p) => {
            const on = p.period.key === env.period.key; const narrative = p.period.reportingMode === 'narrative-only';
            return (
              <button key={p.period.key} type="button" onClick={() => set({ q: p.period.key })} aria-pressed={on} title={narrative ? 'Narrative-only quarter: no structured reporting' : p.dataClass === 'official' ? 'Official publication' : 'Illustrative quarter'}
                className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums transition-colors ${on ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'} ${narrative && !on ? 'italic opacity-70' : ''}`}>
                {p.period.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center rounded-lg border border-border/70 bg-card/70 p-0.5" role="group" aria-label="Obligation model" title="What counts as a reporting obligation. 142 = leaf items (default, provisional). 156 = every Step and every Track.">
          {(['142', '156'] as const).map((m) => {
            const on = (m === '156') === (model === 'step-and-track');
            return <button key={m} type="button" aria-pressed={on} onClick={() => set({ model: m === '156' ? '156' : null })} className={`px-2 py-1 rounded-md text-xs tabular-nums ${on ? 'bg-muted text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}>{m}</button>;
          })}
          <span className="px-1.5 text-[10px] text-muted-foreground hidden sm:inline">obligations</span>
        </div>
        {view.activeFilters > 0 && (
          <Button variant="ghost" size="sm" onClick={view.clearFilters} className="h-8 text-xs gap-1.5 text-muted-foreground hover:text-foreground ml-auto">
            <FilterX className="w-3.5 h-3.5" />Clear {view.activeFilters} filter{view.activeFilters === 1 ? '' : 's'}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground hidden sm:block" />
        <Pick label="Goal" value={v(scope.goal)} onChange={put('goal')} options={goals.map((g) => ({ value: String(g.code), label: `Goal ${g.code}` }))} width="w-[124px]" />
        <Pick label="Action" value={v(scope.action)} onChange={put('action')} options={actions.map((a) => ({ value: a.code, label: `Action ${a.code}` }))} width="w-[140px]" />
        <Pick label="Priority" value={v(scope.priority)} onChange={put('priority')} options={[{ value: '1', label: 'P1' }, { value: '2', label: 'P2' }, { value: '3', label: 'P3' }, { value: 'unassigned', label: 'Unassigned' }]} width="w-[150px]" />
        <Pick label="Status" value={v(scope.status)} onChange={put('status')} options={STATUS_ORDER.map((s) => ({ value: s, label: <span className="inline-flex items-center gap-2"><StatusDot status={s} size={8} />{s}</span> }))} width="w-[176px]" />
        <Pick label="Level" value={v(scope.level)} onChange={put('level')} options={[{ value: 'step', label: 'Steps' }, { value: 'track', label: 'Tracks' }]} width="w-[130px]" />
        {scope.status && <span className="text-[11px] text-muted-foreground">Status narrows lists and the Explorer; totals and charts keep every status.</span>}
      </div>
    </div>
  );
}

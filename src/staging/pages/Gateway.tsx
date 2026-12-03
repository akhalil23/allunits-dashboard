import { Link } from 'react-router-dom';
import { ArrowUpRight, BarChart3, FileText, GraduationCap, HeartPulse, Info, KeyRound, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ROLE, WORKSPACE_LABEL, type Workspace } from '../catalogue';
import { accountOk, openGrants } from '../engine';
import { destinationsFor, type Destination } from '../destinations';
import { useHub } from '../context';

const scopeLabel = (t: string, id: string | null) => (t === 'all' ? 'Whole workspace' : t === 'unit' ? `Unit ${id}` : t === 'pillar' ? `Pillar ${id}` : `Goal ${id}`);

function Tile({ d }: { d: Destination }) {
  const { base, query, hubLinks } = useHub();
  const target = d.inside ? `${base}/${d.inside}${query ? `${d.inside.includes('?') ? '&' : '?'}${query.slice(1)}` : ''}` : d.to && hubLinks ? d.to : null;
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium text-sm leading-snug">{d.title}</p>
        {target ? <ArrowUpRight className="w-4 h-4 text-muted-foreground shrink-0 group-hover:text-foreground transition-colors" /> : d.note ? <Info className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" aria-label="Information" /> : <Lock className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" aria-label="Not available here" />}
      </div>
      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{d.description}</p>
      {d.note && <p className="text-[11px] text-amber-200/80 mt-2">{d.note}</p>}
    </>
  );
  const cls = 'group block h-full rounded-lg border border-border bg-background/40 p-3.5 text-left transition-colors';
  if (!target) return <div className={cls}>{body}</div>;
  return <Link to={target} className={`${cls} hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}>{body}</Link>;
}

function Column({ icon: Icon, title, hint, items }: { icon: typeof BarChart3; title: string; hint: string; items: Destination[] }) {
  const { hubLinks } = useHub();
  if (!items.length) return null;
  // Many unit pages are shown as a compact directory instead of one tile each.
  const unitPages = items.filter((d) => d.id.startsWith('u-unit-'));
  const directory = unitPages.length > 2;
  const tiles = directory ? items.filter((d) => !d.id.startsWith('u-unit-') && !d.id.startsWith('u-lab-')) : items;
  return (
    <section aria-label={title}>
      <div className="flex items-center gap-2 mb-1"><Icon className="w-4 h-4 text-primary" /><h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground/90">{title}</h3></div>
      <p className="text-xs text-muted-foreground mb-3">{hint}</p>
      <div className="grid gap-2.5 sm:grid-cols-2">{tiles.map((d) => <Tile key={d.id} d={d} />)}</div>
      {directory && (
        <div className="mt-2.5 rounded-lg border border-border bg-background/40 p-3.5" aria-label="Unit dashboards">
          <p className="font-medium text-sm">Unit Dashboards <span className="text-muted-foreground font-normal">· {unitPages.length} units, each with its Evolution Lab</span></p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {unitPages.map((d) => hubLinks
              ? <Link key={d.id} to={d.to!} className="px-2 py-1 rounded-md border border-border text-xs hover:border-primary/60 hover:bg-primary/5 transition-colors">{d.id.replace('u-unit-', '').replace(/_/g, ' ')}</Link>
              : <span key={d.id} className="px-2 py-1 rounded-md border border-border text-xs text-muted-foreground">{d.id.replace('u-unit-', '').replace(/_/g, ' ')}</span>)}
          </div>
        </div>
      )}
    </section>
  );
}

function WorkspaceCard({ ws, icon: Icon, tagline, items, accent, edge }: { ws: Workspace; icon: typeof GraduationCap; tagline: string; items: Destination[]; accent: string; edge: string }) {
  const { state, me } = useHub();
  const grants = openGrants(state, me).filter((g) => ROLE[g.role].workspace === ws);
  return (
    <article className="rounded-2xl border border-border bg-card overflow-hidden border-t-4" style={{ borderTopColor: edge }} aria-label={`${WORKSPACE_LABEL[ws]} workspace`}>
      <div className="px-5 py-4 border-b border-border flex flex-wrap items-center gap-3" style={{ background: `linear-gradient(100deg, ${accent}, transparent 70%)` }}>
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center"><Icon className="w-5 h-5 text-white" /></div>
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="font-display text-lg font-semibold leading-tight">{WORKSPACE_LABEL[ws]}</h2>
          <p className="text-xs text-muted-foreground">{tagline}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {grants.map((g) => <Badge key={g.id} variant="outline" className="border-white/25 bg-white/5 text-[11px] font-medium">{ROLE[g.role].name.replace(`${WORKSPACE_LABEL[ws]} `, '')} · {scopeLabel(g.scopeType, g.scopeId)}</Badge>)}
        </div>
      </div>
      <div className="p-5 grid gap-7 lg:grid-cols-2">
        <Column icon={BarChart3} title="Strategic intelligence" hint="Dashboards and analysis built from published periods" items={items.filter((d) => d.section === 'intelligence')} />
        <Column icon={FileText} title="Reporting" hint="Where progress is reported and official reports are issued" items={items.filter((d) => d.section === 'reporting')} />
      </div>
    </article>
  );
}

export default function Gateway() {
  const { state, me, people, gatewayNote } = useHub();
  const all = destinationsFor(state, me);
  const person = people.find((p) => p.id === me) ?? { id: me, name: 'Signed-in account', title: '' };
  const admin = all.filter((d) => d.section === 'administration');
  const uni = all.filter((d) => d.workspace === 'university' && d.section !== 'administration');
  const hc = all.filter((d) => d.workspace === 'healthcare' && d.section !== 'administration');
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Welcome</p>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold mt-1">{person.name}</h1>
        {person.title && person.title !== person.name && <p className="text-sm text-muted-foreground mt-1">{person.title}</p>}
        {gatewayNote && <p className="text-xs text-muted-foreground mt-2">{gatewayNote}</p>}
      </div>
      {uni.length > 0 && <WorkspaceCard ws="university" icon={GraduationCap} tagline="University Strategic Plan · published monthly" items={uni} accent="hsl(161 100% 20% / 0.55)" edge="hsl(161 100% 30%)" />}
      {hc.length > 0 && <WorkspaceCard ws="healthcare" icon={HeartPulse} tagline="Healthcare Strategic Plan · published by period" items={hc} accent="hsl(190 70% 28% / 0.55)" edge="hsl(190 75% 45%)" />}
      {admin.length > 0 && (
        <article className="rounded-2xl border border-border bg-card p-5" aria-label="Administration">
          <div className="flex items-center gap-2 mb-1"><KeyRound className="w-4 h-4 text-primary" /><h2 className="text-xs font-semibold uppercase tracking-[0.14em]">Administration</h2></div>
          <p className="text-xs text-muted-foreground mb-3">Each workspace is administered separately. Administering the platform gives no access to data.</p>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">{admin.map((d) => <Tile key={d.id} d={d} />)}</div>
        </article>
      )}
      {all.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-8 text-center">
          <Lock className="w-6 h-6 mx-auto text-muted-foreground" />
          <p className="font-display font-semibold mt-3">{accountOk(state, me) ? 'No access has been granted yet' : 'This account is suspended'}</p>
          <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">Access is given by the administrator of each workspace. Until then nothing is shown and nothing can be opened.</p>
        </div>
      )}
    </div>
  );
}

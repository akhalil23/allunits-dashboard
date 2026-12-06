// Presentation of the SP Hub home page. The look is the Phase 2 gateway's (src/staging/pages/Gateway.tsx),
// without its access engine: these parts only draw the list they are given.
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BarChart3, FileText } from 'lucide-react';
import type { HubDestination } from '@/lib/hub-destinations';

const TILE = 'group block h-full rounded-lg border border-border bg-background/40 p-3.5 text-left transition-colors hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** A page of the Hub opens in place; a separate application opens in a new window with no link back to this one. */
function Go({ d, className, children }: { d: HubDestination; className: string; children: React.ReactNode }) {
  if (d.href) return <a href={d.href} target="_blank" rel="noopener noreferrer" className={className} data-testid={`hub-dest-${d.id}`}>{children}</a>;
  return <Link to={d.to!} className={className} data-testid={`hub-dest-${d.id}`}>{children}</Link>;
}

export function Tile({ d }: { d: HubDestination }) {
  return (
    <Go d={d} className={TILE}>
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium text-sm leading-snug">{d.title}</p>
        <ArrowUpRight className="w-4 h-4 text-muted-foreground shrink-0 group-hover:text-foreground transition-colors" />
      </div>
      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{d.description}</p>
      {d.note && <p className="text-[11px] text-amber-200/80 mt-2">{d.note}</p>}
    </Go>
  );
}

export function Column({ icon: Icon, title, hint, items }: { icon: typeof BarChart3; title: string; hint: string; items: HubDestination[] }) {
  if (!items.length) return null;
  // Many unit pages are shown as a compact directory instead of one tile each.
  const unitPages = items.filter((d) => d.id.startsWith('u-unit-'));
  const directory = unitPages.length > 2;
  const tiles = directory ? items.filter((d) => !d.id.startsWith('u-unit-') && !d.id.startsWith('u-lab-')) : items;
  return (
    <section aria-label={title}>
      <div className="flex items-center gap-2 mb-1"><Icon className="w-4 h-4 text-primary" /><h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground/90">{title}</h3></div>
      <p className="text-xs text-muted-foreground mb-3">{hint}</p>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">{tiles.map((d) => <Tile key={d.id} d={d} />)}</div>
      {directory && (
        <div className="mt-2.5 rounded-lg border border-border bg-background/40 p-3.5" aria-label="Unit dashboards">
          <p className="font-medium text-sm">Unit Dashboards <span className="text-muted-foreground font-normal">· {unitPages.length} units, each with its Evolution Lab</span></p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {unitPages.map((d) => <Link key={d.id} to={d.to!} className="px-2 py-1 rounded-md border border-border text-xs hover:border-primary/60 hover:bg-primary/5 transition-colors">{d.title.replace(' Unit Dashboard', '')}</Link>)}
          </div>
        </div>
      )}
    </section>
  );
}

export function WorkspaceCard({ id, name, icon: Icon, tagline, accent, edge, action, children }: {
  id: string; name: string; icon: typeof BarChart3; tagline: string; accent: string; edge: string; action?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-border bg-card overflow-hidden border-t-4" style={{ borderTopColor: edge }} aria-label={`${name} workspace`} data-testid={`hub-ws-${id}`}>
      <div className="px-5 py-4 border-b border-border flex flex-wrap items-center gap-3" style={{ background: `linear-gradient(100deg, ${accent}, transparent 70%)` }}>
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center"><Icon className="w-5 h-5 text-white" /></div>
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="font-display text-lg font-semibold leading-tight">{name}</h2>
          <p className="text-xs text-muted-foreground">{tagline}</p>
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </article>
  );
}

/** The two-column body every workspace shares: what is analysed, and where reporting happens. */
export function WorkspaceColumns({ items }: { items: HubDestination[] }) {
  const intelligence = items.filter((d) => d.section === 'intelligence');
  const reporting = items.filter((d) => d.section === 'reporting');
  return (
    <div className={`grid gap-7 ${intelligence.length && reporting.length ? 'lg:grid-cols-2' : ''}`}>
      <Column icon={BarChart3} title="Strategic intelligence" hint="Dashboards and analysis built from published periods" items={intelligence} />
      <Column icon={FileText} title="Reporting" hint="Where progress is reported and official reports are issued" items={reporting} />
    </div>
  );
}

/** A main destination of a workspace, shown large. */
export function FeatureCard({ d, icon: Icon, kicker, action }: { d: HubDestination; icon: typeof BarChart3; kicker: string; action: string }) {
  return (
    <Go d={d} className="group flex h-full flex-col rounded-xl border border-border bg-background/40 p-5 transition-colors hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-primary" /></div>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{kicker}</p>
          <h3 className="font-display text-base sm:text-lg font-semibold leading-tight">{d.title}</h3>
        </div>
      </div>
      <p className="text-sm text-muted-foreground mt-3 leading-relaxed flex-1">{d.description}</p>
      {d.note && <p className="text-xs text-amber-200/80 mt-2">{d.note}</p>}
      <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
        {action}{d.href ? <ArrowUpRight className="w-4 h-4" /> : <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />}
      </span>
    </Go>
  );
}

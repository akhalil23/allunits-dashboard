// SP Hub home page: the workspaces the signed-in person may open. It holds no data and decides no access;
// it lists the pages the page guard would open (src/lib/hub-destinations.ts). The Phase 2 gateway takes
// over this same address at its cut-over.
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, ExternalLink, GraduationCap, HeartPulse, KeyRound, LayoutDashboard, LogOut } from 'lucide-react';
import lauLogo from '@/assets/lau-logo-white.png';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/use-user-role';
import { hubDestinations, hubWorkspaces } from '@/lib/hub-destinations';
import { FeatureCard, Tile, WorkspaceCard, WorkspaceColumns } from '@/components/hub/HubParts';
import '@/components/healthcare/healthcare-hub.css';

const OPEN_WORKSPACE = 'inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/10 transition-colors';

export default function Hub() {
  const { user } = useAuth();
  const { data: userRole } = useUserRole();
  const [params] = useSearchParams();
  const all = hubDestinations(userRole);
  const workspaces = hubWorkspaces(all);
  const asked = params.get('workspace');
  // A workspace is shown on its own only when this account has something to open in it.
  const focus = workspaces.find((w) => w === asked) ?? (workspaces.length === 1 && workspaces[0] === 'healthcare' ? 'healthcare' : null);
  const uni = all.filter((d) => d.workspace === 'university');
  const hc = all.filter((d) => d.workspace === 'healthcare');
  const admin = all.filter((d) => d.section === 'administration');
  const dashboard = hc.find((d) => d.id === 'h-dash');
  const studio = hc.find((d) => d.id === 'h-studio');
  const hcOther = hc.filter((d) => d !== dashboard && d !== studio);
  const name = (user?.email ?? '').split('@')[0];
  const showUni = uni.length > 0 && focus !== 'healthcare';
  const showHc = hc.length > 0 && focus !== 'university';

  return (
    <div className={`${focus === 'healthcare' ? 'healthcare-hub' : 'dark'} min-h-screen bg-background text-foreground font-body`} data-testid="hub-home">
      <header className="border-b border-border" style={{ background: 'linear-gradient(120deg, hsl(161 100% 14%), hsl(161 100% 20%) 55%, hsl(174 40% 22%))' }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
          <Link to="/hub" className="flex items-center gap-3 min-w-0">
            <img src={lauLogo} alt="Lebanese American University" className="h-8 sm:h-9 w-auto shrink-0" />
            <div className="min-w-0 border-l border-white/25 pl-3 shrink-0">
              <p className="font-display font-semibold text-white leading-tight whitespace-nowrap">{focus === 'healthcare' ? 'Healthcare Hub' : 'SP Hub'}</p>
              <p className="hidden sm:block text-[11px] uppercase tracking-[0.18em] text-white/60">Strategic Planning</p>
            </div>
          </Link>
          <div className="ml-auto flex items-center gap-1 sm:gap-2 min-w-0">
            {name && <span className="text-xs text-white/85 truncate max-w-[40vw]" aria-label="Signed in as">{name}</span>}
            <Button asChild variant="ghost" size="icon" className="h-9 w-9 text-white/80 hover:text-white hover:bg-white/10"><Link to="/logout" aria-label="Sign out"><LogOut className="w-4 h-4" /></Link></Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {focus ? (
          <div>
            <nav aria-label="You are here" className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Link to="/hub" className="hover:text-foreground hover:underline">SP Hub</Link>
              <ChevronRight className="w-3 h-3" aria-hidden />
              <span className="text-foreground/90">{focus === 'healthcare' ? 'Healthcare' : 'University'}</span>
            </nav>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold mt-2">{focus === 'healthcare' ? 'Healthcare Hub' : 'University Strategic Plan'}</h1>
            <p className="text-sm text-muted-foreground mt-1">{focus === 'healthcare' ? 'Healthcare Strategic Plan' : 'Dashboards built from each month’s published figures.'}</p>
          </div>
        ) : (
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Welcome</p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold mt-1">Strategic Planning Hub</h1>
            <p className="text-sm text-muted-foreground mt-1">Lebanese American University · choose a workspace to continue</p>
          </div>
        )}

        {showUni && (
          <WorkspaceCard id="university" name="University" icon={GraduationCap} tagline="University Strategic Plan · published monthly" accent="hsl(161 100% 20% / 0.55)" edge="hsl(161 100% 30%)"
            action={!focus && workspaces.length > 1 ? <Link to="/hub?workspace=university" className={OPEN_WORKSPACE}>Open workspace<ChevronRight className="w-3.5 h-3.5" /></Link> : undefined}>
            <WorkspaceColumns items={uni} />
          </WorkspaceCard>
        )}

        {showHc && (
          <WorkspaceCard id="healthcare" name="Healthcare" icon={HeartPulse} tagline="Healthcare Strategic Plan · published by period" accent="hsl(190 70% 28% / 0.55)" edge="hsl(190 75% 45%)"
            action={!focus && workspaces.length > 1 ? <Link to="/hub?workspace=healthcare" className={OPEN_WORKSPACE}>Open workspace<ChevronRight className="w-3.5 h-3.5" /></Link> : undefined}>
            <div className="grid gap-4 md:grid-cols-2">
              {dashboard && <FeatureCard d={dashboard} icon={LayoutDashboard} kicker="Strategic intelligence" action="Open dashboard" />}
              {studio && <FeatureCard d={studio} icon={ExternalLink} kicker="Reporting · opens in a new window" action="Open Reporting Studio" />}
            </div>
            {hcOther.length > 0 && <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{hcOther.map((d) => <Tile key={d.id} d={d} />)}</div>}
            {studio && (
              <p className="mt-4 text-xs text-muted-foreground leading-relaxed">
                The Reporting Studio is a separate application. It asks for its own sign-in and decides who may use it; an SP Hub account does not open it, and it can be reached directly without one.
              </p>
            )}
          </WorkspaceCard>
        )}

        {!focus && admin.length > 0 && (
          <article className="rounded-2xl border border-border bg-card p-5" aria-label="Administration" data-testid="hub-administration">
            <div className="flex items-center gap-2 mb-1"><KeyRound className="w-4 h-4 text-primary" /><h2 className="text-xs font-semibold uppercase tracking-[0.14em]">Administration</h2></div>
            <p className="text-xs text-muted-foreground mb-3">Accounts and platform operations.</p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">{admin.map((d) => <Tile key={d.id} d={d} />)}</div>
          </article>
        )}
      </main>
    </div>
  );
}

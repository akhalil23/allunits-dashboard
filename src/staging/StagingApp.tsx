import { lazy, Suspense } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { FlaskConical, LayoutGrid, LogOut, RotateCcw, ShieldCheck, Stethoscope } from 'lucide-react';
import lauLogo from '@/assets/lau-logo-white.png';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { StagingProvider } from './store';
import { useHub } from './context';
import { accountOk, can, has } from './engine';
import Gateway from './pages/Gateway';
import AccessCenter from './pages/AccessCenter';
import HealthcareV3 from './pages/HealthcareV3';

function Shell() {
  const { state, me, setMe, reset, mode, people, nameOf, signOut } = useHub();
  const isolated = mode === 'server';
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const q = isolated ? '' : `?as=${me}`;
  const administers = (['platform', 'university', 'healthcare'] as const).some((w) => can(state, me, `${w}.grants.manage`));
  const tabs = [
    { to: `/staging${q}`, label: 'Gateway', icon: LayoutGrid, show: true, end: true },
    { to: `/staging/access${q}`, label: 'Access', icon: ShieldCheck, show: administers, end: false },
    { to: `/staging/healthcare${q}`, label: 'Healthcare V3', icon: Stethoscope, show: has(state, me, 'healthcare.data.read'), end: false },
  ].filter((t) => t.show);
  return (
    <div className="dark min-h-screen bg-background text-foreground font-body">
      <div className={cn('border-b text-[11px] sm:text-xs px-3 py-1.5 flex items-center justify-center gap-2 text-center', isolated ? 'bg-sky-500/15 border-sky-500/30 text-sky-100' : 'bg-amber-500/15 border-amber-500/30 text-amber-100')}>
        <FlaskConical className="w-3.5 h-3.5 shrink-0" />
        <span>{isolated ? 'Isolated test backend · signed in with a synthetic account · every decision is taken by its server · separate from the live Hub' : 'Staging preview · synthetic people and figures · nothing here reads or changes the live Hub'}</span>
      </div>
      <header className="border-b border-border" style={{ background: 'linear-gradient(120deg, hsl(161 100% 14%), hsl(161 100% 20%) 55%, hsl(174 40% 22%))' }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
          <Link to={`/staging${q}`} className="flex items-center gap-3 min-w-0">
            <img src={lauLogo} alt="Lebanese American University" className="h-8 sm:h-9 w-auto shrink-0" />
            <div className="min-w-0 border-l border-white/25 pl-3 shrink-0">
              <p className="font-display font-semibold text-white leading-tight whitespace-nowrap">SP Hub <span className="text-white/70 font-normal">2.0</span></p>
              <p className="hidden sm:block text-[11px] uppercase tracking-[0.18em] text-white/60">Strategic Planning</p>
            </div>
          </Link>
          <div className="ml-auto flex items-center gap-1 sm:gap-2 min-w-0">
            {setMe ? (
              <Select value={me} onValueChange={setMe}>
                <SelectTrigger aria-label="View as" className="h-9 w-[118px] sm:w-[230px] bg-white/10 border-white/20 text-white text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {people.map((p) => <SelectItem key={p.id} value={p.id} className="text-xs">{p.name}<span className="text-muted-foreground"> · {p.title}</span></SelectItem>)}
                </SelectContent>
              </Select>
            ) : <span className="text-xs text-white/85 truncate max-w-[40vw]" aria-label="Signed in as">{nameOf(me)}</span>}
            <Button variant="ghost" size="icon" onClick={reset} aria-label={isolated ? 'Reload from the isolated server' : 'Reset staging data'} className="h-9 w-9 text-white/80 hover:text-white hover:bg-white/10"><RotateCcw className="w-4 h-4" /></Button>
            {signOut && <Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out" className="h-9 w-9 text-white/80 hover:text-white hover:bg-white/10"><LogOut className="w-4 h-4" /></Button>}
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-2 sm:px-4 flex gap-1 overflow-x-auto" aria-label="Staging sections">
          {tabs.map((t) => (
            <NavLink key={t.label} to={t.to} end={t.end} className={({ isActive }) => cn('flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm whitespace-nowrap border-b-2 transition-colors',
              isActive ? 'border-white text-white font-medium' : 'border-transparent text-white/65 hover:text-white')}>
              <t.icon className="w-4 h-4" />{t.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8" key={pathname + (params.get('as') ?? '')}>
        {!accountOk(state, me) && (
          <div role="alert" className="mb-6 rounded-xl border border-destructive/50 bg-destructive/15 px-4 py-3 text-sm">
            {state.credentialPending.includes(me) ? 'This account must set a new password before anything is shown.' : `${nameOf(me)}'s account is suspended. A suspended account receives nothing, whatever grants it still holds.`}
          </div>
        )}
        <Routes>
          <Route index element={<Gateway />} />
          <Route path="access" element={<AccessCenter />} />
          <Route path="healthcare" element={<HealthcareV3 />} />
          <Route path="*" element={<Gateway />} />
        </Routes>
      </main>
    </div>
  );
}

// The isolated mode exists only when the test harness starts the app with its local stack switched on.
const IsolatedProvider = import.meta.env.VITE_ISOLATED_STACK === '1' ? lazy(() => import('./isolated/IsolatedProvider')) : null;

export default function StagingApp() {
  if (IsolatedProvider) return <Suspense fallback={null}><IsolatedProvider><Shell /></IsolatedProvider></Suspense>;
  return <StagingProvider><Shell /></StagingProvider>;
}

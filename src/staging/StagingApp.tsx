import { Link, NavLink, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { FlaskConical, LayoutGrid, RotateCcw, ShieldCheck, Stethoscope } from 'lucide-react';
import lauLogo from '@/assets/lau-logo-white.png';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { StagingProvider, useStaging } from './store';
import { PEOPLE, PERSON } from './synthetic';
import { accountOk, can, has } from './engine';
import Gateway from './pages/Gateway';
import AccessCenter from './pages/AccessCenter';
import HealthcareV3 from './pages/HealthcareV3';

function Shell() {
  const { state, me, setMe, reset } = useStaging();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const q = `?as=${me}`;
  const administers = (['platform', 'university', 'healthcare'] as const).some((w) => can(state, me, `${w}.grants.manage`));
  const tabs = [
    { to: `/staging${q}`, label: 'Gateway', icon: LayoutGrid, show: true, end: true },
    { to: `/staging/access${q}`, label: 'Access', icon: ShieldCheck, show: administers, end: false },
    { to: `/staging/healthcare${q}`, label: 'Healthcare V3', icon: Stethoscope, show: has(state, me, 'healthcare.data.read'), end: false },
  ].filter((t) => t.show);
  return (
    <div className="dark min-h-screen bg-background text-foreground font-body">
      <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-100 text-[11px] sm:text-xs px-3 py-1.5 flex items-center justify-center gap-2 text-center">
        <FlaskConical className="w-3.5 h-3.5 shrink-0" />
        <span>Staging preview · synthetic people and figures · nothing here reads or changes the live Hub</span>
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
            <Select value={me} onValueChange={setMe}>
              <SelectTrigger aria-label="View as" className="h-9 w-[118px] sm:w-[230px] bg-white/10 border-white/20 text-white text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PEOPLE.map((p) => <SelectItem key={p.id} value={p.id} className="text-xs">{p.name}<span className="text-muted-foreground"> · {p.title}</span></SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="ghost" size="icon" onClick={reset} aria-label="Reset staging data" className="h-9 w-9 text-white/80 hover:text-white hover:bg-white/10"><RotateCcw className="w-4 h-4" /></Button>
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
            {PERSON[me].name}'s account is suspended. A suspended account receives nothing, whatever grants it still holds.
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

export default function StagingApp() {
  return <StagingProvider><Shell /></StagingProvider>;
}

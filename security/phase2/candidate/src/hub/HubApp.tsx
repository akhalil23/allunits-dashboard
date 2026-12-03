// SP Hub gateway and Access Management Center for the signed-in person. Everything shown comes from the
// server: the grants it holds for this account and the administration actions it accepts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { LayoutGrid, Loader2, LogOut, RotateCcw, ShieldCheck } from 'lucide-react';
import lauLogo from '@/assets/lau-logo-white.png';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import AccessNotice from '@/components/auth/AccessNotice';
import { HubContext, refusalText, type Ctx, type Ops, type Person } from '@/hub/context';
import type { AccessState } from '@/hub/engine';
import { can } from '@/hub/engine';
import { loadState } from '@/hub/load-state';
import Gateway from '@/hub/pages/Gateway';
import AccessCenter from '@/hub/pages/AccessCenter';
import { adminAction, Refused, transport } from './backend';

const SETTING_KEY = { multiGrantEnabled: 'multi_grant_enabled', twoPersonPlatformAdmin: 'two_person_platform_admin' } as const;
const BASE = '/hub';

export default function HubApp() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<{ state: AccessState; people: Person[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const userId = user?.id ?? '';
  const username = (user?.email ?? '').split('@')[0];

  const reload = useCallback(async () => {
    if (!userId) return;
    try { const d = await loadState(transport, { userId, username }); setData({ state: d.state, people: d.people }); setFailed(false); }
    catch { setFailed(true); }
  }, [userId, username]);
  useEffect(() => { void reload(); }, [reload]);

  const run = useCallback(async (label: string, body: Record<string, unknown>) => {
    try { await adminAction(body); toast.success(label); await reload(); return true; }
    catch (e) {
      if (!(e instanceof Refused)) throw e;
      toast.error('Refused', { description: refusalText(e.code) }); await reload(); return false;
    }
  }, [reload]);

  const value = useMemo<Ctx | null>(() => {
    if (!data || !userId) return null;
    const nameOf = (id: string | null) => (id ? data.people.find((p) => p.id === id)?.name ?? 'Another account' : 'System');
    const ops: Ops = {
      grant: (target, role, scope_type, scope_id, validUntil, reason) => run(`Access granted to ${nameOf(target)}`, { action: 'grant', target, role, scope_type, scope_id, valid_until: validUntil ? new Date(validUntil).toISOString() : null, reason }),
      revoke: (grant_id, reason) => run('Access revoked', { action: 'revoke', grant_id, reason }),
      setSuspended: (target, suspended, reason) => run(suspended ? 'Account suspended' : 'Account reactivated', { action: suspended ? 'suspend' : 'reactivate', target, reason }),
      decidePending: (pending_id, approve) => run(approve ? 'Request approved' : 'Request rejected', { action: 'decide_pending', pending_id, approve }),
      reviewOpen: (workspace, title) => run('Access review opened', { action: 'review_open', workspace, title }),
      reviewDecide: (review_id, grant_id, decision, note) => run(decision === 'keep' ? 'Kept' : 'Revoked', { action: 'review_decide', review_id, grant_id, decision, note }),
      reviewClose: (review_id) => run('Review closed', { action: 'review_close', review_id }),
      setSetting: (key, on) => run('Switch saved', { action: 'set_setting', key: SETTING_KEY[key], on }),
    };
    return {
      mode: 'server', state: data.state, me: userId, people: data.people, nameOf, ops, base: BASE, query: '', hubLinks: true,
      rulesNote: 'Release switches. A Platform administrator changes them; every change is recorded in the history.',
      reset: () => { void reload().then(() => toast('Reloaded')); },
      signOut: () => { void logout().then(() => navigate('/login', { replace: true })); },
    };
  }, [data, userId, run, reload, logout, navigate]);

  if (failed) return <AccessNotice kind="unverified" onSignOut={() => logout()} />;
  if (!value) return <div className="dark min-h-screen bg-background text-foreground flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin" aria-label="Loading" /></div>;

  const { state, me } = value;
  const administers = (['platform', 'university', 'healthcare'] as const).some((w) => can(state, me, `${w}.grants.manage`));
  const tabs = [
    { to: BASE, label: 'My workspaces', icon: LayoutGrid, show: true, end: true },
    { to: `${BASE}/access`, label: 'Access management', icon: ShieldCheck, show: administers, end: false },
  ].filter((t) => t.show);
  return (
    <HubContext.Provider value={value}>
      <div className="dark min-h-screen bg-background text-foreground font-body">
        <header className="border-b border-border" style={{ background: 'linear-gradient(120deg, hsl(161 100% 14%), hsl(161 100% 20%) 55%, hsl(174 40% 22%))' }}>
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
            <Link to={BASE} className="flex items-center gap-3 min-w-0">
              <img src={lauLogo} alt="Lebanese American University" className="h-8 sm:h-9 w-auto shrink-0" />
              <div className="min-w-0 border-l border-white/25 pl-3 shrink-0">
                <p className="font-display font-semibold text-white leading-tight whitespace-nowrap">SP Hub</p>
                <p className="hidden sm:block text-[11px] uppercase tracking-[0.18em] text-white/60">Strategic Planning</p>
              </div>
            </Link>
            <div className="ml-auto flex items-center gap-1 sm:gap-2 min-w-0">
              <span className="text-xs text-white/85 truncate max-w-[40vw]" aria-label="Signed in as">{value.nameOf(me)}</span>
              <Button variant="ghost" size="icon" onClick={value.reset} aria-label="Reload" className="h-9 w-9 text-white/80 hover:text-white hover:bg-white/10"><RotateCcw className="w-4 h-4" /></Button>
              <Button variant="ghost" size="icon" onClick={value.signOut} aria-label="Sign out" className="h-9 w-9 text-white/80 hover:text-white hover:bg-white/10"><LogOut className="w-4 h-4" /></Button>
            </div>
          </div>
          {tabs.length > 1 && (
            <nav className="max-w-6xl mx-auto px-2 sm:px-4 flex gap-1 overflow-x-auto" aria-label="Hub sections">
              {tabs.map((t) => (
                <NavLink key={t.label} to={t.to} end={t.end} className={({ isActive }) => cn('flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm whitespace-nowrap border-b-2 transition-colors',
                  isActive ? 'border-white text-white font-medium' : 'border-transparent text-white/65 hover:text-white')}>
                  <t.icon className="w-4 h-4" />{t.label}
                </NavLink>
              ))}
            </nav>
          )}
        </header>
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <Routes>
            <Route index element={<Gateway />} />
            <Route path="access" element={<AccessCenter />} />
            <Route path="*" element={<Gateway />} />
          </Routes>
        </main>
      </div>
    </HubContext.Provider>
  );
}

// Isolated mode of the staging area: a real sign-in against the isolated test backend, and an Access
// Management Center whose every action is decided, applied and recorded by that backend. Loaded only when
// the test harness starts the app with the isolated stack switched on; never part of a published build.
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { FlaskConical, Loader2 } from 'lucide-react';
import lauLogo from '@/assets/lau-logo-white.png';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AccessState } from '../engine';
import { HubContext, refusalText, type Ctx, type Ops, type Person } from '../context';
import { loadState } from '../load-state';
import { adminAction, Refused, signIn, signOut, transport, type Session } from './client';

const SETTING_KEY = { multiGrantEnabled: 'multi_grant_enabled', twoPersonPlatformAdmin: 'two_person_platform_admin' } as const;

function SignIn({ onSession }: { onSession: (s: Session) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { onSession(await signIn(username, password)); }
    catch (err) {
      setError(err instanceof Refused && err.code === 'isolated_backend_unavailable' ? 'The isolated test backend is not running on this server.' : 'Invalid username or password.');
    } finally { setBusy(false); }
  };
  return (
    <div className="dark min-h-screen bg-background text-foreground font-body flex flex-col">
      <div className="bg-sky-500/15 border-b border-sky-500/30 text-sky-100 text-xs px-3 py-1.5 flex items-center justify-center gap-2 text-center">
        <FlaskConical className="w-3.5 h-3.5 shrink-0" /><span>Isolated test backend · synthetic accounts · separate from the live Hub</span>
      </div>
      <div className="flex-1 flex items-center justify-center p-4">
        <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 space-y-4" aria-label="Sign in to the isolated backend">
          <div className="flex items-center gap-3"><img src={lauLogo} alt="Lebanese American University" className="h-9 w-auto" />
            <div className="border-l border-border pl-3"><p className="font-display font-semibold leading-tight">SP Hub 2.0</p><p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Isolated sign-in</p></div></div>
          <div className="space-y-1.5"><Label htmlFor="iso-user">Username</Label><Input id="iso-user" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} required /></div>
          <div className="space-y-1.5"><Label htmlFor="iso-pass">Password</Label><Input id="iso-pass" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Sign in</Button>
        </form>
      </div>
    </div>
  );
}

export default function IsolatedProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<{ state: AccessState; people: Person[]; passwordChangeRequired: boolean } | null>(null);

  const reload = useCallback(async (s: Session) => {
    try { setData(await loadState(transport(s), s)); }
    catch (e) { setSession(null); setData(null); toast.error(e instanceof Refused && e.status === 401 ? 'The session has ended. Please sign in again.' : 'The isolated backend refused this session.'); }
  }, []);
  useEffect(() => { if (session) void reload(session); }, [session, reload]);

  const run = useCallback(async (label: string, body: Record<string, unknown>) => {
    if (!session) return false;
    try { await adminAction(session, body); toast.success(label); await reload(session); return true; }
    catch (e) {
      if (!(e instanceof Refused)) throw e;
      toast.error('Refused', { description: refusalText(e.code) }); await reload(session); return false;
    }
  }, [session, reload]);

  const value = useMemo<Ctx | null>(() => {
    if (!session || !data) return null;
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
      mode: 'server', state: data.state, me: session.userId, people: data.people, nameOf, ops, base: '/staging', query: '', hubLinks: false,
      gatewayNote: 'What is offered below comes from the grants the isolated server holds for this account. The server checks every request again.',
      rulesNote: 'Release switches of the isolated test backend. A Platform administrator changes them; every change is recorded in the history.',
      reset: () => { void reload(session).then(() => toast('Reloaded from the isolated server')); },
      signOut: () => { void signOut(session); setSession(null); setData(null); navigate('/staging', { replace: true }); },
    };
  }, [session, data, run, reload, navigate]);

  if (!session) return <SignIn onSession={setSession} />;
  if (!value) return <div className="dark min-h-screen bg-background text-foreground flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin" aria-label="Loading" /></div>;
  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}

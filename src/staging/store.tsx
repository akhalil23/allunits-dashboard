import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { ScopeType, Workspace } from './catalogue';
import { AccessError, decidePending, grant, REFUSAL_TEXT, reviewClose, reviewDecide, reviewOpen, revoke, setSetting, setSuspended, type AccessState } from './engine';
import { initialState, PEOPLE, type Person } from './synthetic';

export type SettingKey = 'multiGrantEnabled' | 'twoPersonPlatformAdmin';
/** Every administration action of the Access Management Center. Each resolves to true when it went through. */
export interface Ops {
  grant: (target: string, role: string, scopeType: ScopeType, scopeId: string | null, validUntil: number | null, reason: string) => Promise<boolean>;
  revoke: (grantId: string, reason: string) => Promise<boolean>;
  setSuspended: (target: string, suspended: boolean, reason: string) => Promise<boolean>;
  decidePending: (pendingId: string, approve: boolean) => Promise<boolean>;
  reviewOpen: (workspace: Workspace, title: string) => Promise<boolean>;
  reviewDecide: (reviewId: string, grantId: string, decision: 'keep' | 'revoke', note: string) => Promise<boolean>;
  reviewClose: (reviewId: string) => Promise<boolean>;
  setSetting: (key: SettingKey, on: boolean) => Promise<boolean>;
}
export interface Ctx {
  /** synthetic: decisions by the in-browser copy on invented people. isolated: a signed-in account of the isolated test backend, decisions by its server. */
  mode: 'synthetic' | 'isolated';
  state: AccessState; me: string; people: Person[]; nameOf: (id: string | null) => string; ops: Ops;
  /** Reload: synthetic data back to its start, or the latest state from the isolated server. */
  reset: () => void;
  setMe?: (id: string) => void; signOut?: () => void;
}
export const StagingContext = createContext<Ctx | null>(null);
export const refusalText = (code: string | null | undefined) => (code && REFUSAL_TEXT[code]) || 'The server refused this request.';

/** Synthetic mode: invented people, the in-browser copy of the rules, nothing leaves the browser. */
export function StagingProvider({ children }: { children: ReactNode }) {
  const ref = useRef<AccessState>(initialState());
  const [version, setVersion] = useState(0);
  const [params, setParams] = useSearchParams();
  const me = PEOPLE.some((p) => p.id === params.get('as')) ? params.get('as')! : 'nadia';
  const setMe = useCallback((id: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set('as', id); return n; }, { replace: true }), [setParams]);
  const act = useCallback((label: string, fn: (s: AccessState) => unknown) => {
    try { fn(ref.current); setVersion((v) => v + 1); toast.success(label); return Promise.resolve(true); }
    catch (e) {
      if (e instanceof AccessError) { toast.error('Refused', { description: refusalText(e.code) }); setVersion((v) => v + 1); return Promise.resolve(false); }
      throw e;
    }
  }, []);
  const nameOf = useCallback((id: string | null) => (id ? PEOPLE.find((p) => p.id === id)?.name ?? id : 'Migration'), []);
  const ops = useMemo<Ops>(() => ({
    grant: (target, role, scopeType, scopeId, validUntil, reason) => act(`Access granted to ${nameOf(target)}`, (s) => grant(s, me, target, role, scopeType, scopeId, validUntil, reason)),
    revoke: (grantId, reason) => act('Access revoked', (s) => revoke(s, me, grantId, reason)),
    setSuspended: (target, suspended, reason) => act(suspended ? 'Account suspended' : 'Account reactivated', (s) => setSuspended(s, me, target, suspended, reason)),
    decidePending: (id, approve) => act(approve ? 'Request approved' : 'Request rejected', (s) => decidePending(s, me, id, approve)),
    reviewOpen: (workspace, title) => act('Access review opened', (s) => reviewOpen(s, me, workspace, title)),
    reviewDecide: (reviewId, grantId, decision, note) => act(decision === 'keep' ? 'Kept' : 'Revoked', (s) => reviewDecide(s, me, reviewId, grantId, decision, note)),
    reviewClose: (reviewId) => act('Review closed', (s) => reviewClose(s, me, reviewId)),
    setSetting: (key, on) => act('Switch saved', (s) => setSetting(s, me, key, on)),
  }), [act, me, nameOf]);
  const reset = useCallback(() => { ref.current = initialState(); setVersion((v) => v + 1); toast('Staging data reset'); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo<Ctx>(() => ({ mode: 'synthetic', state: ref.current, me, people: PEOPLE, nameOf, ops, reset, setMe }), [version, me, nameOf, ops, reset, setMe]);
  return <StagingContext.Provider value={value}>{children}</StagingContext.Provider>;
}
export function useStaging(): Ctx {
  const c = useContext(StagingContext);
  if (!c) throw new Error('useStaging must be used within StagingProvider');
  return c;
}

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { AccessState } from './engine';
import { AccessError, decidePending, grant, reviewClose, reviewDecide, reviewOpen, revoke, setSetting, setSuspended } from './simulation';
import { HubContext, refusalText, type Ctx, type Ops } from './context';
import { initialState, PEOPLE } from './synthetic';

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
  const value = useMemo<Ctx>(() => ({ mode: 'preview', state: ref.current, me, people: PEOPLE, nameOf, ops, reset, setMe, base: '/staging', query: `?as=${me}`, hubLinks: true,
    rulesNote: 'Release switches. A Platform administrator changes them and every change is recorded; they are adjustable here so the behaviour can be reviewed.' }), [version, me, nameOf, ops, reset, setMe]);
  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AccessError, REFUSAL_TEXT, type AccessState } from './engine';
import { initialState, PEOPLE } from './synthetic';

interface Ctx {
  state: AccessState; me: string; setMe: (id: string) => void;
  /** Runs an administration action; a refusal is shown, never swallowed. Returns true when it went through. */
  act: (label: string, fn: (s: AccessState) => unknown) => boolean;
  reset: () => void; update: (fn: (s: AccessState) => void) => void;
}
const StagingContext = createContext<Ctx | null>(null);

export function StagingProvider({ children }: { children: ReactNode }) {
  const ref = useRef<AccessState>(initialState());
  const [version, setVersion] = useState(0);
  const [params, setParams] = useSearchParams();
  const me = PEOPLE.some((p) => p.id === params.get('as')) ? params.get('as')! : 'nadia';
  const setMe = useCallback((id: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set('as', id); return n; }, { replace: true }), [setParams]);
  const act = useCallback((label: string, fn: (s: AccessState) => unknown) => {
    try { fn(ref.current); setVersion((v) => v + 1); toast.success(label); return true; }
    catch (e) {
      if (e instanceof AccessError) { toast.error('Refused', { description: REFUSAL_TEXT[e.code] ?? e.code }); setVersion((v) => v + 1); return false; }
      throw e;
    }
  }, []);
  const update = useCallback((fn: (s: AccessState) => void) => { fn(ref.current); setVersion((v) => v + 1); }, []);
  const reset = useCallback(() => { ref.current = initialState(); setVersion((v) => v + 1); toast('Staging data reset'); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => ({ state: ref.current, me, setMe, act, reset, update }), [version, me, setMe, act, reset, update]);
  return <StagingContext.Provider value={value}>{children}</StagingContext.Provider>;
}
export function useStaging(): Ctx {
  const c = useContext(StagingContext);
  if (!c) throw new Error('useStaging must be used within StagingProvider');
  return c;
}

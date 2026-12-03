// What the gateway and the Access Management Center need from whoever feeds them: the access state, the
// signed-in person and the administration actions. The screens do not know where the answers come from.
import { createContext, useContext } from 'react';
import type { ScopeType, Workspace } from './catalogue';
import { REFUSAL_TEXT, type AccessState } from './engine';

export interface Person { id: string; name: string; title: string; legacy?: { role: string; unit?: string; active?: boolean } }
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
  /** preview: decisions by the in-browser copy on invented people. server: a signed-in account, every decision taken by the backend. */
  mode: 'preview' | 'server';
  state: AccessState; me: string; people: Person[]; nameOf: (id: string | null) => string; ops: Ops;
  /** Address the gateway is mounted at, and the query kept on its own links. */
  base: string; query: string;
  /** Whether the existing dashboard addresses can be opened from here. */
  hubLinks: boolean;
  /** Short explanations shown on the gateway and on the release switches. */
  gatewayNote?: string; rulesNote: string;
  /** Reload the data shown. */
  reset: () => void;
  setMe?: (id: string) => void; signOut?: () => void;
}
export const HubContext = createContext<Ctx | null>(null);
export const refusalText = (code: string | null | undefined) => (code && REFUSAL_TEXT[code]) || 'The server refused this request.';

export function useHub(): Ctx {
  const c = useContext(HubContext);
  if (!c) throw new Error('useHub must be used within a hub provider');
  return c;
}

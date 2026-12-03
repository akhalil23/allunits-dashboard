// What the signed-in person holds, as the server reports it (database function access_my_entitlements).
// It shapes pages and menus only: every data request is decided again by the server. Deny by default:
// an answer in an unexpected shape, an account that is not usable or an unknown capability opens nothing.
export interface EntitlementGrant { id: string; role: string; roleName: string; workspace: 'platform' | 'university' | 'healthcare'; scopeType: string; scopeId: string | null; validUntil: string | null }
export interface HeldCapability { capability: string; scopeType: string; scopeId: string | null }
export interface Entitlements { accountOk: boolean; grants: EntitlementGrant[]; capabilities: HeldCapability[] }

const WORKSPACES = ['platform', 'university', 'healthcare'];
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Reads the server's answer strictly. Anything unexpected gives null (no access), never a guess. */
export function parseEntitlements(raw: unknown): Entitlements | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.account_ok !== 'boolean' || !Array.isArray(r.grants) || !Array.isArray(r.capabilities)) return null;
  const grants: EntitlementGrant[] = [];
  for (const g of r.grants as Record<string, unknown>[]) {
    if (!g || !str(g.id) || !str(g.role) || !str(g.workspace) || !WORKSPACES.includes(g.workspace) || !str(g.scope_type)) return null;
    grants.push({ id: g.id, role: g.role, roleName: str(g.role_name) ? g.role_name : g.role, workspace: g.workspace as EntitlementGrant['workspace'],
      scopeType: g.scope_type, scopeId: str(g.scope_id) ? g.scope_id : null, validUntil: str(g.valid_until) ? g.valid_until : null });
  }
  const capabilities: HeldCapability[] = [];
  for (const c of r.capabilities as Record<string, unknown>[]) {
    if (!c || !str(c.capability) || !str(c.scope_type)) return null;
    capabilities.push({ capability: c.capability, scopeType: c.scope_type, scopeId: str(c.scope_id) ? c.scope_id : null });
  }
  // An account that is not usable holds nothing, whatever else the answer says.
  return r.account_ok ? { accountOk: true, grants, capabilities } : { accountOk: false, grants: [], capabilities: [] };
}

/** Unrestricted reach for a capability. */
export const can = (e: Entitlements | null | undefined, capability: string): boolean =>
  !!e && e.accountOk && e.capabilities.some((c) => c.capability === capability && c.scopeType === 'all');
/** Reach for one scope: met by a grant for exactly that scope or by an unrestricted one. */
export const canScope = (e: Entitlements | null | undefined, capability: string, scopeType: string, scopeId: string | null | undefined): boolean =>
  !!e && e.accountOk && !!scopeId && e.capabilities.some((c) => c.capability === capability && (c.scopeType === 'all' || (c.scopeType === scopeType && c.scopeId === scopeId)));
/** Holds the capability at any scope. */
export const holds = (e: Entitlements | null | undefined, capability: string): boolean =>
  !!e && e.accountOk && e.capabilities.some((c) => c.capability === capability);
/** The scopes of one type held for a capability: 'all', or the list of identifiers. */
export function scopeIds(e: Entitlements | null | undefined, capability: string, scopeType: string): 'all' | string[] {
  if (!e || !e.accountOk) return [];
  const mine = e.capabilities.filter((c) => c.capability === capability);
  if (mine.some((c) => c.scopeType === 'all')) return 'all';
  return [...new Set(mine.filter((c) => c.scopeType === scopeType && c.scopeId).map((c) => c.scopeId as string))].sort();
}
export const administers = (e: Entitlements | null | undefined): boolean =>
  WORKSPACES.some((w) => can(e, `${w}.grants.manage`));
/** Holds a current grant of this role (used only where a screen is worded for one kind of account). */
export const holdsRole = (e: Entitlements | null | undefined, role: string): boolean =>
  !!e && e.accountOk && e.grants.some((g) => g.role === role);

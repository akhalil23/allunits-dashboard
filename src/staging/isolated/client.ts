// Talks to the ISOLATED test backend only (local database, local sign-in service, local functions with
// synthetic accounts). Every request goes to a path under /__isolated on the page's own origin; that path
// exists only on the test harness's development server (supabase/tests/integrated/vite.isolated.config.ts),
// which forwards it to the local stack. This file holds no backend address and no key, never imports the
// app's backend client, and keeps the session in memory only. On any other server the path does not exist
// and sign-in simply fails.
import { ROLE, type ScopeType, type Workspace } from '../catalogue';
import type { AccessState, AuditEntry, Grant, PendingGrant, Review } from '../engine';
import type { Person } from '../synthetic';
import { UNIT_IDS } from '@/lib/unit-config';

const ROOT = '/__isolated';
export class Refused extends Error { constructor(public status: number, public code: string | null) { super(code ?? `refused (${status})`); } }

async function request<T>(path: string, init: { method?: string; token?: string | null; body?: unknown } = {}): Promise<T> {
  if (!path.startsWith('/') || path.includes('://')) throw new Error('isolated client: relative paths only');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const r = await fetch(ROOT + path, { method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const text = await r.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { throw new Refused(r.status, 'isolated_backend_unavailable'); }
  if (!r.ok) throw new Refused(r.status, (json as { code?: string; error_code?: string } | null)?.code ?? (json as { error_code?: string } | null)?.error_code ?? null);
  return json as T;
}

export interface Session { token: string; userId: string; username: string }

/** Same two steps as the live sign-in screen: username to sign-in address, then the password check by the sign-in service. */
export async function signIn(username: string, password: string): Promise<Session> {
  const email = await request<string | null>('/rest/v1/rpc/get_auth_email_by_username', { body: { _username: username.trim().toLowerCase() } });
  if (!email) throw new Refused(400, 'invalid_credentials');
  const s = await request<{ access_token: string; user: { id: string } }>('/auth/v1/token?grant_type=password', { body: { email, password } });
  return { token: s.access_token, userId: s.user.id, username: username.trim().toLowerCase() };
}
export const signOut = (s: Session) => request('/auth/v1/logout?scope=local', { method: 'POST', token: s.token }).catch(() => null);

/** One administration action, decided and recorded by the server. */
export const adminAction = (s: Session, body: Record<string, unknown>) => request<{ result: unknown }>('/functions/v1/access-admin', { token: s.token, body });

const ms = (t: string | null) => (t ? new Date(t).getTime() : null);
type Row = Record<string, any>;
const list = (s: Session, path: string) => request<Row[]>(`/rest/v1/${path}`, { token: s.token }).catch(() => [] as Row[]);

/** Everything the signed-in account is allowed to read about access, as the server returns it. */
export async function loadState(s: Session): Promise<{ state: AccessState; people: Person[]; passwordChangeRequired: boolean }> {
  let own: { account_ok: boolean; grants: Row[] } = { account_ok: false, grants: [] };
  let passwordChangeRequired = false;
  try { own = await adminAction(s, { action: 'me' }) as unknown as typeof own; }
  catch (e) { if (e instanceof Refused && e.code === 'password_change_required') passwordChangeRequired = true; else throw e; }
  const [grants, states, audit, pending, reviews, items, settings, directory, goals] = await Promise.all([
    list(s, 'access_grants?select=*&order=granted_at'), list(s, 'access_account_state?select=user_id,suspended'), list(s, 'access_audit?select=*&order=id.desc&limit=300'),
    list(s, 'access_pending_grants?select=*&order=requested_at'), list(s, 'access_reviews?select=*&order=opened_at'), list(s, 'access_review_items?select=*'),
    list(s, 'access_settings?select=key,value'), request<Row[]>('/rest/v1/rpc/access_directory', { token: s.token, body: {} }).catch(() => [] as Row[]), list(s, 'hc_goals?select=code&order=code'),
  ]);
  const people: Person[] = directory.map((d) => ({ id: d.user_id, name: d.display_name || d.username, title: d.username }));
  if (!people.some((p) => p.id === s.userId)) people.unshift({ id: s.userId, name: s.username, title: 'Signed-in account' });
  const setting = (k: string) => settings.find((x) => x.key === k)?.value === true;
  const toGrant = (g: Row): Grant => ({ id: g.id, userId: g.user_id, role: g.role_code, scopeType: g.scope_type as ScopeType, scopeId: g.scope_id, validUntil: ms(g.valid_until), grantedBy: g.granted_by,
    grantedAt: ms(g.granted_at)!, reason: g.reason, source: g.source, revokedAt: ms(g.revoked_at), revokedBy: g.revoked_by, revokeReason: g.revoke_reason });
  const state: AccessState = {
    accounts: people.map((p) => p.id), units: UNIT_IDS, hcGoals: goals.map((g) => String(g.code)),
    grants: grants.filter((g) => ROLE[g.role_code]).map(toGrant),
    suspended: [...new Set([...states.filter((x) => x.suspended).map((x) => x.user_id as string), ...directory.filter((d) => d.suspended).map((d) => d.user_id as string), ...(own.account_ok || passwordChangeRequired ? [] : [s.userId])])],
    credentialPending: passwordChangeRequired ? [s.userId] : [],
    audit: audit.reverse().map((a): AuditEntry => ({ id: a.id, at: ms(a.at)!, actor: a.actor, action: a.action, workspace: a.workspace as Workspace | null, targetUser: a.target_user, grantId: a.grant_id, detail: a.detail ?? {} })),
    pending: pending.map((p): PendingGrant => ({ id: p.id, userId: p.user_id, role: p.role_code, reason: p.reason, requestedBy: p.requested_by, decision: p.decision, decidedBy: p.decided_by })),
    reviews: reviews.map((r): Review => ({ id: r.id, workspace: r.workspace, title: r.title, openedBy: r.opened_by, openedAt: ms(r.opened_at)!, closedAt: ms(r.closed_at),
      items: items.filter((i) => i.review_id === r.id).map((i) => ({ grantId: i.grant_id, decision: i.decision, decidedBy: i.decided_by, note: i.note })) })),
    settings: { multiGrantEnabled: setting('multi_grant_enabled'), twoPersonPlatformAdmin: setting('two_person_platform_admin') },
    seq: 0,
  };
  // An account that holds no current grant but is not suspended simply has nothing; "suspended" is only what the server says.
  if (own.account_ok) state.suspended = state.suspended.filter((u) => u !== s.userId || states.some((x) => x.user_id === u && x.suspended));
  return { state, people, passwordChangeRequired };
}

// Turns what the server lets the signed-in account read about access into the state the screens show.
// It does not know how the server is reached: the caller supplies the two requests it needs.
import { ROLE, type ScopeType, type Workspace } from './catalogue';
import type { AccessState, AuditEntry, Grant, PendingGrant, Review } from './engine';
import type { Person } from './context';
import { UNIT_IDS } from '@/lib/unit-config';

export interface Transport {
  /** Data API: a table path with its query, or `rpc/<function>` with a body. Throws when refused. */
  rest: <T>(path: string, body?: unknown) => Promise<T>;
  /** One administration action, decided and recorded by the server. Throws an error carrying `code` when refused. */
  admin: (body: Record<string, unknown>) => Promise<unknown>;
}

const ms = (t: string | null) => (t ? new Date(t).getTime() : null);
type Row = Record<string, any>;

/** Everything the signed-in account is allowed to read about access, as the server returns it. */
export async function loadState(t: Transport, me: { userId: string; username: string }): Promise<{ state: AccessState; people: Person[]; passwordChangeRequired: boolean }> {
  const list = (path: string) => t.rest<Row[]>(path).catch(() => [] as Row[]);
  let own: { account_ok: boolean; grants: Row[] } = { account_ok: false, grants: [] };
  let passwordChangeRequired = false;
  try { own = await t.admin({ action: 'me' }) as unknown as typeof own; }
  catch (e) { if ((e as { code?: string } | null)?.code === 'password_change_required') passwordChangeRequired = true; else throw e; }
  const [grants, states, audit, pending, reviews, items, settings, directory, goals] = await Promise.all([
    list('access_grants?select=*&order=granted_at'), list('access_account_state?select=user_id,suspended'), list('access_audit?select=*&order=id.desc&limit=300'),
    list('access_pending_grants?select=*&order=requested_at'), list('access_reviews?select=*&order=opened_at'), list('access_review_items?select=*'),
    list('access_settings?select=key,value'), t.rest<Row[]>('rpc/access_directory', {}).catch(() => [] as Row[]), list('hc_goals?select=code&order=code'),
  ]);
  const people: Person[] = directory.map((d) => ({ id: d.user_id, name: d.display_name || d.username, title: d.username }));
  if (!people.some((p) => p.id === me.userId)) people.unshift({ id: me.userId, name: me.username, title: 'Signed-in account' });
  const setting = (k: string) => settings.find((x) => x.key === k)?.value === true;
  const toGrant = (g: Row): Grant => ({ id: g.id, userId: g.user_id, role: g.role_code, scopeType: g.scope_type as ScopeType, scopeId: g.scope_id, validUntil: ms(g.valid_until), grantedBy: g.granted_by,
    grantedAt: ms(g.granted_at)!, reason: g.reason, source: g.source, revokedAt: ms(g.revoked_at), revokedBy: g.revoked_by, revokeReason: g.revoke_reason });
  const state: AccessState = {
    accounts: people.map((p) => p.id), units: UNIT_IDS, hcGoals: goals.map((g) => String(g.code)),
    grants: grants.filter((g) => ROLE[g.role_code]).map(toGrant),
    suspended: [...new Set([...states.filter((x) => x.suspended).map((x) => x.user_id as string), ...directory.filter((d) => d.suspended).map((d) => d.user_id as string), ...(own.account_ok || passwordChangeRequired ? [] : [me.userId])])],
    credentialPending: passwordChangeRequired ? [me.userId] : [],
    audit: audit.reverse().map((a): AuditEntry => ({ id: a.id, at: ms(a.at)!, actor: a.actor, action: a.action, workspace: a.workspace as Workspace | null, targetUser: a.target_user, grantId: a.grant_id, detail: a.detail ?? {} })),
    pending: pending.map((p): PendingGrant => ({ id: p.id, userId: p.user_id, role: p.role_code, reason: p.reason, requestedBy: p.requested_by, decision: p.decision, decidedBy: p.decided_by })),
    reviews: reviews.map((r): Review => ({ id: r.id, workspace: r.workspace, title: r.title, openedBy: r.opened_by, openedAt: ms(r.opened_at)!, closedAt: ms(r.closed_at),
      items: items.filter((i) => i.review_id === r.id).map((i) => ({ grantId: i.grant_id, decision: i.decision, decidedBy: i.decided_by, note: i.note })) })),
    settings: { multiGrantEnabled: setting('multi_grant_enabled'), twoPersonPlatformAdmin: setting('two_person_platform_admin') },
    seq: 0,
  };
  // An account that holds no current grant but is not suspended simply has nothing; "suspended" is only what the server says.
  if (own.account_ok) state.suspended = state.suspended.filter((u) => u !== me.userId || states.some((x) => x.user_id === u && x.suspended));
  return { state, people, passwordChangeRequired };
}

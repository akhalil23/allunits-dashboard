// Permission simulation for the staging preview ONLY: an in-browser copy of the administration rules acting on
// invented people. It never talks to a backend and is never part of a published build. The authoritative
// rules are the database functions; the conformance test compares the two.
import { GRANTABLE_SCOPES, PILLARS, ROLE, type ScopeType, type Workspace } from './catalogue';
import { can, isOpenGrant, type AccessState, type Grant, type PendingGrant, type Review } from './engine';

export class AccessError extends Error { constructor(public code: string) { super(code); } }
const fail = (code: string): never => { throw new AccessError(code); };

function audit(s: AccessState, actor: string | null, action: string, workspace: Workspace | null, targetUser: string | null, grantId: string | null, detail: Record<string, unknown> = {}) {
  s.audit.push({ id: ++s.seq, at: Date.now(), actor, action, workspace, targetUser, grantId, detail });
}
const otherAdmins = (s: AccessState, role: string, except: string) =>
  new Set(s.grants.filter((g) => g.role === role && g.scopeType === 'all' && g.revokedAt === null && g.validUntil === null && g.userId !== except && !s.suspended.includes(g.userId)).map((g) => g.userId)).size;

function insertGrant(s: AccessState, actor: string | null, target: string, role: string, scopeType: ScopeType, scopeId: string | null, validUntil: number | null, reason: string, source: Grant['source'] = 'administrator', now = Date.now()) {
  const r = ROLE[role];
  if (!r.scopeTypes.includes(scopeType)) fail('scope_type_not_allowed_for_role');
  if (scopeType === 'unit' && !s.units.includes(scopeId ?? '')) fail('unknown_unit');
  if (scopeType === 'pillar' && !PILLARS.includes(scopeId ?? '')) fail('unknown_pillar');
  if (scopeType === 'hc_goal' && !s.hcGoals.includes(scopeId ?? '')) fail('unknown_healthcare_goal');
  for (const g of s.grants) {
    if (g.userId === target && g.role === role && g.scopeType === scopeType && g.scopeId === scopeId && g.revokedAt === null && g.validUntil !== null && g.validUntil <= now) {
      g.revokedAt = now; g.revokedBy = actor; g.revokeReason = 'expired; replaced'; audit(s, actor, 'revoke', r.workspace, target, g.id, { reason: g.revokeReason });
    }
  }
  const g: Grant = { id: `g${++s.seq}`, userId: target, role, scopeType, scopeId, validUntil, grantedBy: actor, grantedAt: now, reason, source, revokedAt: null, revokedBy: null, revokeReason: null };
  s.grants.push(g);
  audit(s, actor, 'grant', r.workspace, target, g.id, { role, scopeType, scopeId, validUntil, source, reason });
  return g.id;
}

export function grant(s: AccessState, actor: string, target: string, role: string, scopeType: ScopeType, scopeId: string | null, validUntil: number | null, reason: string, now = Date.now()) {
  const r = ROLE[role]; if (!r) fail('unknown_role');
  if (!actor || !target || actor === target) fail('self_grant_refused');
  if (!can(s, actor, `${r.workspace}.grants.manage`, 'all', null, now)) fail('not_authorized_for_workspace');
  if (!reason.trim()) fail('reason_required');
  if (!s.accounts.includes(target)) fail('unknown_account');
  if (!GRANTABLE_SCOPES[scopeType]) fail('scope_not_enforced_yet');
  if (validUntil !== null && validUntil <= now) fail('end_date_in_the_past');
  if (r.isAdministrator && validUntil !== null && otherAdmins(s, role, target) === 0) fail('last_administrator_cannot_expire');
  if (s.grants.some((g) => g.userId === target && g.role === role && isOpenGrant(g, now) && (g.scopeType === 'all' || (g.scopeType === scopeType && g.scopeId === scopeId)))) fail('already_covered');
  if (!s.settings.multiGrantEnabled && s.grants.some((g) => g.userId === target && isOpenGrant(g, now))) fail('multi_grant_disabled');
  if (role === 'platform_admin' && s.settings.twoPersonPlatformAdmin) {
    const p: PendingGrant = { id: `p${++s.seq}`, userId: target, role, reason, requestedBy: actor, decision: null, decidedBy: null };
    s.pending.push(p); audit(s, actor, 'grant_requested', 'platform', target, null, { pendingId: p.id, reason });
    return { status: 'pending_second_approval' as const, pendingId: p.id };
  }
  return { status: 'granted' as const, grantId: insertGrant(s, actor, target, role, scopeType, scopeId, validUntil, reason, 'administrator', now) };
}
export function decidePending(s: AccessState, actor: string, pendingId: string, approve: boolean) {
  const p = s.pending.find((x) => x.id === pendingId);
  if (!p || p.decision) return fail('not_pending');
  if (!actor || actor === p.requestedBy || actor === p.userId) fail('second_person_required');
  if (!can(s, actor, 'platform.grants.manage')) fail('not_authorized_for_workspace');
  p.decision = approve ? 'approved' : 'rejected'; p.decidedBy = actor;
  if (approve) return { status: 'granted' as const, grantId: insertGrant(s, actor, p.userId, p.role, 'all', null, null, p.reason) };
  audit(s, actor, 'grant_request_rejected', 'platform', p.userId, null, { pendingId });
  return { status: 'rejected' as const };
}
export function revoke(s: AccessState, actor: string, grantId: string, reason: string, now = Date.now()) {
  const g = s.grants.find((x) => x.id === grantId);
  if (!g || g.revokedAt !== null) return fail('not_an_open_grant');
  const r = ROLE[g.role];
  if (!actor || !can(s, actor, `${r.workspace}.grants.manage`, 'all', null, now)) fail('not_authorized_for_workspace');
  if (!reason.trim()) fail('reason_required');
  if (r.isAdministrator && g.scopeType === 'all' && g.validUntil === null && otherAdmins(s, g.role, g.userId) === 0) fail('last_administrator');
  g.revokedAt = now; g.revokedBy = actor; g.revokeReason = reason;
  audit(s, actor, 'revoke', r.workspace, g.userId, g.id, { role: g.role, reason });
  return { status: 'revoked' as const };
}
export function setSuspended(s: AccessState, actor: string, target: string, suspended: boolean, reason: string) {
  if (!actor || !target || actor === target) fail('own_account_refused');
  if (!can(s, actor, 'platform.accounts.manage')) fail('not_authorized_for_workspace');
  if (!reason.trim()) fail('reason_required');
  if (suspended && s.grants.some((g) => g.userId === target && ROLE[g.role].isAdministrator && g.scopeType === 'all' && g.revokedAt === null && g.validUntil === null && otherAdmins(s, g.role, target) === 0)) fail('last_administrator');
  s.suspended = suspended ? [...new Set([...s.suspended, target])] : s.suspended.filter((u) => u !== target);
  audit(s, actor, suspended ? 'suspend' : 'reactivate', 'platform', target, null, { reason });
  return { status: suspended ? 'suspended' as const : 'active' as const };
}
/** Release switches an administrator may change (same rules as the database function). */
export function setSetting(s: AccessState, actor: string, key: 'multiGrantEnabled' | 'twoPersonPlatformAdmin', on: boolean) {
  if (key !== 'multiGrantEnabled' && key !== 'twoPersonPlatformAdmin') fail('unknown_setting');
  if (!actor || !can(s, actor, 'platform.grants.manage')) fail('not_authorized_for_workspace');
  if (key === 'twoPersonPlatformAdmin' && on && otherAdmins(s, 'platform_admin', actor) === 0) fail('second_administrator_needed');
  s.settings[key] = on;
  audit(s, actor, 'setting_changed', 'platform', null, null, { key, on });
  return { status: 'saved' as const };
}
export function reviewOpen(s: AccessState, actor: string, workspace: Workspace, title: string, now = Date.now()) {
  if (!actor || !can(s, actor, `${workspace}.grants.manage`, 'all', null, now)) fail('not_authorized_for_workspace');
  const rv: Review = { id: `r${++s.seq}`, workspace, title: title.trim() || 'Access review', openedBy: actor, openedAt: now, closedAt: null,
    items: s.grants.filter((g) => ROLE[g.role].workspace === workspace && isOpenGrant(g, now)).map((g) => ({ grantId: g.id, decision: null, decidedBy: null, note: null })) };
  s.reviews.push(rv); audit(s, actor, 'review_opened', workspace, null, null, { reviewId: rv.id });
  return rv.id;
}
export function reviewDecide(s: AccessState, actor: string, reviewId: string, grantId: string, decision: 'keep' | 'revoke', note: string) {
  const rv = s.reviews.find((x) => x.id === reviewId);
  if (!rv || rv.closedAt !== null) return fail('review_not_open');
  if (!actor || !can(s, actor, `${rv.workspace}.grants.manage`)) fail('not_authorized_for_workspace');
  const item = rv.items.find((i) => i.grantId === grantId); const g = s.grants.find((x) => x.id === grantId);
  if (!item || !g) return fail('not_in_review');
  if (g.userId === actor) fail('own_grant_needs_another_reviewer');
  if (decision === 'revoke' && g.revokedAt === null) revoke(s, actor, grantId, `access review: ${note.trim() || rv.title}`);
  item.decision = decision; item.decidedBy = actor; item.note = note;
  audit(s, actor, `review_${decision}`, rv.workspace, g.userId, grantId, { reviewId, note });
  return { status: decision };
}
export function reviewClose(s: AccessState, actor: string, reviewId: string) {
  const rv = s.reviews.find((x) => x.id === reviewId);
  if (!rv || rv.closedAt !== null) return fail('review_not_open');
  if (!actor || !can(s, actor, `${rv.workspace}.grants.manage`)) fail('not_authorized_for_workspace');
  if (rv.items.some((i) => i.decision === null)) fail('undecided_items_remain');
  rv.closedAt = Date.now(); audit(s, actor, 'review_closed', rv.workspace, null, null, { reviewId });
  return { status: 'closed' as const };
}

/** Grants equal to today's single-role access (the migration backfill). */
export function backfill(s: AccessState, legacy: { user: string; role: string; unit?: string | null; active?: boolean }[]) {
  const byUser = new Map<string, typeof legacy>();
  for (const l of legacy) byUser.set(l.user, [...(byUser.get(l.user) ?? []), l]);
  for (const [user, rows] of byUser) {
    const l = rows[0];
    if (rows.length > 1) { audit(s, null, 'backfill_skipped', 'platform', user, null, { reason: 'more than one legacy role' }); continue; }
    if (l.role === 'unit_user' && !s.units.includes(l.unit ?? '')) { audit(s, null, 'backfill_skipped', 'platform', user, null, { reason: 'unit account without a registered unit' }); continue; }
    const roles = l.role === 'admin' ? ['platform_admin', 'university_admin', 'healthcare_admin'] : Object.values(ROLE).filter((r) => r.legacyRole === l.role).map((r) => r.code);
    for (const role of roles) insertGrant(s, null, user, role, l.role === 'unit_user' ? 'unit' : 'all', l.role === 'unit_user' ? l.unit! : null, null, `Migration from the single-role model: ${l.role}`, 'migration');
    if (l.active === false && !s.suspended.includes(user)) s.suspended.push(user);
  }
}
export const emptyState = (accounts: string[], units: string[], hcGoals: string[]): AccessState => ({
  accounts, units, hcGoals, grants: [], suspended: [], credentialPending: [], audit: [], pending: [], reviews: [],
  settings: { multiGrantEnabled: false, twoPersonPlatformAdmin: false }, seq: 0,
});

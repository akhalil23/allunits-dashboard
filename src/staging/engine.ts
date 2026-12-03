// Read side of the access model in the browser: what a set of grants allows. It shapes menus and screens only;
// the server takes every real decision again. The conformance test compares it with the database engine.
import { CAPABILITY, ROLE, type ScopeType, type Workspace } from './catalogue';

export interface Grant {
  id: string; userId: string; role: string; scopeType: ScopeType; scopeId: string | null; validUntil: number | null;
  grantedBy: string | null; grantedAt: number; reason: string; source: 'administrator' | 'migration' | 'legacy_panel';
  revokedAt: number | null; revokedBy: string | null; revokeReason: string | null;
}
export interface AuditEntry { id: number; at: number; actor: string | null; action: string; workspace: Workspace | null; targetUser: string | null; grantId: string | null; detail: Record<string, unknown> }
export interface PendingGrant { id: string; userId: string; role: string; reason: string; requestedBy: string; decision: 'approved' | 'rejected' | null; decidedBy: string | null }
export interface ReviewItem { grantId: string; decision: 'keep' | 'revoke' | null; decidedBy: string | null; note: string | null }
export interface Review { id: string; workspace: Workspace; title: string; openedBy: string; openedAt: number; closedAt: number | null; items: ReviewItem[] }
export interface AccessState {
  accounts: string[]; units: string[]; hcGoals: string[];
  grants: Grant[]; suspended: string[]; credentialPending: string[];
  audit: AuditEntry[]; pending: PendingGrant[]; reviews: Review[];
  settings: { multiGrantEnabled: boolean; twoPersonPlatformAdmin: boolean };
  seq: number;
}
export const isOpenGrant = (g: Grant, now: number) => g.revokedAt === null && (g.validUntil === null || g.validUntil > now);
export const accountOk = (s: AccessState, user: string | null) => !!user && s.accounts.includes(user) && !s.suspended.includes(user) && !s.credentialPending.includes(user);

/** THE decision. ('all', null) asks for unrestricted reach; ('unit','GSR') is met by that unit or an unrestricted grant. */
export function can(s: AccessState, user: string | null, capability: string, scopeType: ScopeType = 'all', scopeId: string | null = null, now = Date.now()): boolean {
  if (!accountOk(s, user)) return false;
  return s.grants.some((g) => g.userId === user && isOpenGrant(g, now) && ROLE[g.role]?.capabilities.includes(capability)
    && (g.scopeType === 'all' || (scopeType !== 'all' && g.scopeType === scopeType && g.scopeId === scopeId)));
}
/** Scopes held for a capability; 'all only' capabilities never reach a scoped grant. */
export function scopes(s: AccessState, user: string | null, capability: string, now = Date.now()): { scopeType: ScopeType; scopeId: string | null }[] {
  if (!accountOk(s, user)) return [];
  const seen = new Map<string, { scopeType: ScopeType; scopeId: string | null }>();
  for (const g of s.grants) {
    if (g.userId !== user || !isOpenGrant(g, now) || !ROLE[g.role]?.capabilities.includes(capability)) continue;
    if (g.scopeType !== 'all' && CAPABILITY[capability]?.allOnly) continue;
    seen.set(`${g.scopeType}:${g.scopeId}`, { scopeType: g.scopeType, scopeId: g.scopeId });
  }
  return [...seen.values()];
}
/** Holds the capability with any scope (menus only). */
export const has = (s: AccessState, user: string | null, capability: string, now = Date.now()) => scopes(s, user, capability, now).length > 0;
export const openGrants = (s: AccessState, user: string, now = Date.now()) => (accountOk(s, user) ? s.grants.filter((g) => g.userId === user && isOpenGrant(g, now)) : []);

export const REFUSAL_TEXT: Record<string, string> = {
  self_grant_refused: 'Nobody can grant access to their own account.',
  not_authorized_for_workspace: 'You do not administer this workspace.',
  reason_required: 'A reason is required; it is kept in the audit history.',
  unknown_account: 'This account does not exist.', unknown_role: 'This role does not exist.',
  scope_not_enforced_yet: 'This kind of restriction is not available yet: it is offered only once every screen and file enforces it on the server.',
  end_date_in_the_past: 'The end date is in the past.',
  last_administrator_cannot_expire: 'The only administrator of a workspace cannot be temporary.',
  already_covered: 'The account already holds this access.',
  multi_grant_disabled: 'Several grants per account are switched off until every part of the Hub reads grants.',
  scope_type_not_allowed_for_role: 'This role cannot be restricted that way.',
  unknown_unit: 'This unit is not in the unit registry.', unknown_pillar: 'Unknown pillar.', unknown_healthcare_goal: 'Unknown Healthcare goal.',
  not_an_open_grant: 'This grant is already closed.', last_administrator: 'The last administrator of a workspace cannot be removed or suspended.',
  own_account_refused: 'Nobody can suspend their own account.', second_person_required: 'A second Platform administrator must decide this request.',
  not_pending: 'This request was already decided.', review_not_open: 'This review is closed.', not_in_review: 'This grant is not part of the review.',
  unknown_setting: 'This switch does not exist.', second_administrator_needed: 'The two-person rule needs a second Platform administrator first.',
  own_grant_needs_another_reviewer: 'Your own access must be reviewed by another administrator.', undecided_items_remain: 'Every grant needs a decision before the review can be closed.',
};

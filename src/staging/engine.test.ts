import { describe, expect, it } from 'vitest';
import matrix from './__fixtures__/decision_matrix.json';
import { can, scopes, type AccessState } from './engine';
import { AccessError, backfill, decidePending, emptyState, grant, reviewClose, reviewDecide, reviewOpen, revoke, setSuspended } from './simulation';
import { CAPABILITIES, ROLES } from './catalogue';
import { isPreviewHost } from '@/lib/preview-host';

// The same synthetic accounts the database suite uses (supabase/tests/authorization/seed.sql).
const LEGACY = [
  { user: 't_admin', role: 'admin' }, { user: 't_viewer', role: 'university_viewer' }, { user: 't_board', role: 'board_member' },
  { user: 't_pillar', role: 'pillar_champion' }, { user: 't_unit_gsr', role: 'unit_user', unit: 'GSR' }, { user: 't_unit_son', role: 'unit_user', unit: 'SON' },
  { user: 't_hc_admin', role: 'healthcare_admin' }, { user: 't_hc_exec', role: 'healthcare_executive' }, { user: 't_hc_viewer', role: 'healthcare_viewer' },
  { user: 't_inactive', role: 'unit_user', unit: 'GSR', active: false }, { user: 't_inactive_admin', role: 'admin', active: false },
  { user: 't_nounit', role: 'unit_user', unit: null }, { user: 't_tworoles', role: 'unit_user', unit: 'GSR' }, { user: 't_tworoles', role: 'university_viewer' },
];
const fresh = (): AccessState => {
  const s = emptyState([...new Set(LEGACY.map((l) => l.user)), 't_norole'], ['GSR', 'SON', 'SOP'], ['3']);
  backfill(s, LEGACY); return s;
};
const code = (fn: () => unknown) => { try { fn(); return 'ok'; } catch (e) { return e instanceof AccessError ? e.code : String(e); } };

describe('staging engine conforms to the database engine', () => {
  it('gives the database answer for every account, capability and scope', () => {
    const s = fresh();
    const rows = matrix as { account: string; capability: string; scope_type: 'all' | 'unit' | 'pillar' | 'hc_goal'; scope_id: string | null; allowed: boolean }[];
    expect(rows.length).toBe(14 * 29 * 5);
    const wrong = rows.filter((r) => can(s, r.account, r.capability, r.scope_type, r.scope_id) !== r.allowed);
    expect(wrong).toEqual([]);
  });
  it('lists the same capabilities and roles as the database catalogue', () => {
    expect(CAPABILITIES.length).toBe(29); expect(ROLES.length).toBe(9);
    expect(new Set((matrix as { capability: string }[]).map((r) => r.capability))).toEqual(new Set(CAPABILITIES.map((c) => c.code)));
  });
});

describe('administration rules', () => {
  it('refuses escalation with the database refusal codes', () => {
    const s = fresh();
    expect(code(() => grant(s, 't_admin', 't_admin', 'university_board_viewer', 'all', null, null, 'x'))).toBe('self_grant_refused');
    expect(code(() => grant(s, 't_hc_admin', 't_norole', 'university_board_viewer', 'all', null, null, 'x'))).toBe('not_authorized_for_workspace');
    expect(code(() => grant(s, 't_hc_admin', 't_norole', 'platform_admin', 'all', null, null, 'x'))).toBe('not_authorized_for_workspace');
    expect(code(() => grant(s, 't_inactive_admin', 't_norole', 'university_board_viewer', 'all', null, null, 'x'))).toBe('not_authorized_for_workspace');
    expect(code(() => grant(s, 't_admin', 't_norole', 'university_board_viewer', 'all', null, null, ' '))).toBe('reason_required');
    expect(code(() => grant(s, 't_admin', 't_norole', 'university_pillar_viewer', 'pillar', 'PI', null, 'x'))).toBe('scope_not_enforced_yet');
    expect(code(() => grant(s, 't_admin', 't_norole', 'healthcare_viewer', 'hc_goal', '3', null, 'x'))).toBe('scope_not_enforced_yet');
    expect(code(() => grant(s, 't_admin', 't_norole', 'healthcare_viewer', 'unit', 'GSR', null, 'x'))).toBe('scope_type_not_allowed_for_role');
    expect(code(() => grant(s, 't_admin', 't_norole', 'university_unit_viewer', 'unit', 'NOPE', null, 'x'))).toBe('unknown_unit');
    expect(code(() => grant(s, 't_admin', 't_unit_gsr', 'university_unit_viewer', 'unit', 'SON', null, 'x'))).toBe('multi_grant_disabled');
    expect(code(() => grant(s, 't_admin', 't_viewer', 'university_executive_viewer', 'all', null, null, 'x'))).toBe('already_covered');
  });
  it('a Platform-only administrator holds no data and cannot grant data roles', () => {
    const s = fresh(); s.settings.multiGrantEnabled = true;
    grant(s, 't_admin', 't_norole', 'platform_admin', 'all', null, null, 'second administrator');
    expect(code(() => grant(s, 't_norole', 't_nounit', 'university_board_viewer', 'all', null, null, 'x'))).toBe('not_authorized_for_workspace');
    expect(['university.unit_data.read', 'healthcare.data.read', 'university.advisor.use'].map((c) => can(s, 't_norole', c))).toEqual([false, false, false]);
  });
  it('several grants add up to the union and nothing more', () => {
    const s = fresh(); s.settings.multiGrantEnabled = true;
    grant(s, 't_admin', 't_unit_gsr', 'university_unit_viewer', 'unit', 'SON', null, 'covers two units');
    expect(['GSR', 'SON', 'SOP'].filter((u) => can(s, 't_unit_gsr', 'university.unit_data.read', 'unit', u))).toEqual(['GSR', 'SON']);
    expect(can(s, 't_unit_gsr', 'university.unit_data.read')).toBe(false);
    expect(scopes(s, 't_unit_gsr', 'university.advisor.use')).toEqual([]);
  });
  it('expiry, revocation and suspension act on the next decision; the last administrator is protected', () => {
    const s = fresh(); const now = Date.now();
    const g = grant(s, 't_admin', 't_norole', 'university_board_viewer', 'all', null, now + 1000, 'temporary', now);
    expect(can(s, 't_norole', 'university.budget.read', 'all', null, now + 500)).toBe(true);
    expect(can(s, 't_norole', 'university.budget.read', 'all', null, now + 1001)).toBe(false);
    expect(code(() => revoke(s, 't_hc_admin', g.grantId!, 'x'))).toBe('not_authorized_for_workspace');
    const ua = s.grants.find((x) => x.userId === 't_admin' && x.role === 'university_admin')!;
    expect(code(() => revoke(s, 't_admin', ua.id, 'leaving'))).toBe('last_administrator');
    expect(code(() => setSuspended(s, 't_admin', 't_admin', true, 'x'))).toBe('own_account_refused');
    setSuspended(s, 't_admin', 't_pillar', true, 'left');
    expect(can(s, 't_pillar', 'university.period.read')).toBe(false);
    setSuspended(s, 't_admin', 't_pillar', false, 'returned');
    expect(can(s, 't_pillar', 'university.budget.read')).toBe(true);
  });
  it('two-person rule and access reviews', () => {
    const s = fresh(); s.settings.multiGrantEnabled = true; s.settings.twoPersonPlatformAdmin = true;
    const req = grant(s, 't_admin', 't_viewer', 'platform_admin', 'all', null, null, 'second administrator');
    expect(req.status).toBe('pending_second_approval');
    expect(code(() => decidePending(s, 't_admin', req.pendingId!, true))).toBe('second_person_required');
    expect(code(() => decidePending(s, 't_viewer', req.pendingId!, true))).toBe('second_person_required');
    expect(can(s, 't_viewer', 'platform.accounts.manage')).toBe(false);
    const rid = reviewOpen(s, 't_admin', 'healthcare', 'Semester review');
    expect(code(() => reviewClose(s, 't_admin', rid))).toBe('undecided_items_remain');
    const rv = s.reviews.find((r) => r.id === rid)!;
    for (const i of rv.items) {
      const mine = s.grants.find((g) => g.id === i.grantId)!.userId === 't_admin';
      if (mine) { expect(code(() => reviewDecide(s, 't_admin', rid, i.grantId, 'keep', ''))).toBe('own_grant_needs_another_reviewer'); reviewDecide(s, 't_hc_admin', rid, i.grantId, 'keep', 'ok'); }
      else reviewDecide(s, 't_admin', rid, i.grantId, s.grants.find((g) => g.id === i.grantId)!.userId === 't_hc_viewer' ? 'revoke' : 'keep', 'reviewed');
    }
    expect(can(s, 't_hc_viewer', 'healthcare.data.read')).toBe(false);
    expect(reviewClose(s, 't_admin', rid).status).toBe('closed');
    expect(s.audit.filter((a) => a.action === 'grant').length).toBe(s.grants.length);
  });
});

describe('staging is preview-only', () => {
  it('is available on preview and local hosts and nowhere else', () => {
    for (const h of ['localhost', 'id-preview--b75a8723-42b6-4a27-874d-3d30117dd677.lovable.app', 'id-preview-6--b75a8723-42b6-4a27-874d-3d30117dd677.lovable.app', 'preview--allunits-dashboard.lovable.app']) expect(isPreviewHost(h), h).toBe(true);
    for (const h of ['sp-dashboard.lau-ih.com', 'allunits-dashboard.lovable.app', 'project--b75a8723-42b6-4a27-874d-3d30117dd677.lovable.app', 'id-preview--x.evil.com', 'evil.lovable.app', 'preview.lovable.app.evil.com']) expect(isPreviewHost(h), h).toBe(false);
  });
});

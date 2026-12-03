import { administers, can, canScope, holds, scopeIds, type Entitlements } from '@/lib/entitlements';

export type AccessDecision =
  | { type: 'allow' }
  | { type: 'redirect'; to: string }
  /** The account is suspended or otherwise not usable. */
  | { type: 'suspended' }
  /** A usable account that has been granted nothing yet. */
  | { type: 'notConfigured' }
  /** The account has access, but not to this page. `home` is where its own pages are. */
  | { type: 'denied'; home: string };

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(prefix + '/');
export const HUB = '/hub';

/** Every existing page and the capability that opens it. A page that is not listed here opens for nobody. */
export function mayOpen(e: Entitlements, pathname: string, unitCode?: string): boolean {
  if (under(pathname, '/admin/healthcare-analysis')) return can(e, 'platform.accounts.manage') && can(e, 'healthcare.data.manage');
  if (under(pathname, '/admin')) return can(e, 'platform.accounts.manage');
  if (under(pathname, '/university')) return can(e, 'university.executive_view.read');
  if (under(pathname, '/pillars')) return can(e, 'university.pillar_view.read');
  if (under(pathname, '/units')) return !!unitCode && canScope(e, 'university.unit_view.read', 'unit', unitCode);
  if (under(pathname, '/healthcare')) return holds(e, 'healthcare.data.read');
  if (under(pathname, `${HUB}/access`)) return administers(e);
  if (under(pathname, HUB)) return e.grants.length > 0;
  return false;
}

/** The pages a person starts from, in the order they are offered. */
export function landingPages(e: Entitlements): string[] {
  const out: string[] = [];
  if (can(e, 'platform.accounts.manage')) out.push('/admin');
  if (can(e, 'university.executive_view.read')) out.push('/university');
  if (can(e, 'university.pillar_view.read')) out.push('/pillars');
  const units = scopeIds(e, 'university.unit_view.read', 'unit');
  if (units !== 'all') for (const u of units) out.push(`/units/${u}`);
  if (holds(e, 'healthcare.data.read')) out.push('/healthcare');
  return out;
}

/**
 * Where a person lands after signing in. Unchanged for every existing kind of account: the administrator
 * on the Admin Panel, everyone else on their one dashboard. Someone who holds several starts at the gateway.
 */
export function homeFor(e: Entitlements): string | null {
  if (!e.accountOk || e.grants.length === 0) return null;
  const pages = landingPages(e);
  if (pages[0] === '/admin') return '/admin';
  return pages.length === 1 ? pages[0] : HUB;
}
/** Whether the gateway offers this person more than the page they are on (several pages, or administration). */
export const hasSeveralDestinations = (e: Entitlements | null | undefined): boolean =>
  !!e && e.accountOk && (landingPages(e).length > 1 || administers(e) || scopeIds(e, 'university.unit_view.read', 'unit') === 'all');

/**
 * Decides whether a signed-in person may open a page. Deny by default: a page opens only when the
 * account is usable and a current grant carries the capability that page asks for.
 */
export function decideAccess(e: Entitlements | null | undefined, pathname: string, unitCode?: string): AccessDecision {
  if (!e) return { type: 'notConfigured' };
  if (!e.accountOk) return { type: 'suspended' };
  const home = homeFor(e);
  if (!home) return { type: 'notConfigured' };
  if (pathname === '/') return { type: 'redirect', to: home };
  return mayOpen(e, pathname, unitCode) ? { type: 'allow' } : { type: 'denied', home };
}

import type { UserRole } from '@/hooks/use-user-role';

export type AccessDecision =
  | { type: 'allow' }
  | { type: 'redirect'; to: string }
  | { type: 'signOut' }
  | { type: 'denied' };

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(prefix + '/');

/** SP Hub home page: the same address the Phase 2 gateway will take over. It lists pages, it holds no data. */
export const HUB = '/hub';

/** The landing page of a role, or null when the role has none. */
export function homeFor(userRole: UserRole): string | null {
  switch (userRole.role) {
    case 'admin': return '/admin';
    case 'university_viewer':
    case 'board_member': return '/university';
    case 'pillar_champion': return '/pillars';
    case 'unit_user': return userRole.unitId ? `/units/${userRole.unitId}` : null;
    case 'healthcare_admin':
    case 'healthcare_executive':
    case 'healthcare_viewer': return '/healthcare';
    default: return null;
  }
}

/**
 * Healthcare accounts choose their application at Healthcare Hub; other single-purpose accounts keep
 * their direct landing. The administrator starts at the SP Hub home page.
 */
export function landingFor(userRole: UserRole): string | null {
  const home = homeFor(userRole);
  if (home === '/healthcare') return `${HUB}?workspace=healthcare`;
  return home && userRole.role === 'admin' ? HUB : home;
}

/**
 * Decides whether a signed-in person may open a page. Deny by default: a page is
 * opened only when the role is recognised, active and explicitly allowed there.
 */
export function decideAccess(userRole: UserRole | null | undefined, pathname: string, unitCode?: string): AccessDecision {
  if (!userRole) return { type: 'denied' };
  if (userRole.isActive !== true) return { type: 'signOut' };
  const home = homeFor(userRole);
  if (!home) return userRole.role === 'unit_user' ? { type: 'signOut' } : { type: 'denied' };
  if (pathname === '/') return { type: 'redirect', to: landingFor(userRole) ?? home };
  // The home page opens for every recognised, active account and offers only what the rules below allow.
  if (pathname === HUB) return { type: 'allow' };

  let allowed = false;
  switch (userRole.role) {
    case 'admin':
      allowed = ['/admin', '/university', '/units', '/pillars', '/healthcare'].some((p) => under(pathname, p));
      break;
    case 'university_viewer':
    case 'board_member':
      allowed = under(pathname, '/university');
      break;
    case 'pillar_champion':
      allowed = under(pathname, '/pillars');
      break;
    case 'unit_user':
      allowed = under(pathname, '/units') && !!unitCode && unitCode === userRole.unitId;
      break;
    case 'healthcare_admin':
    case 'healthcare_executive':
    case 'healthcare_viewer':
      allowed = under(pathname, '/healthcare');
      break;
  }
  return allowed ? { type: 'allow' } : { type: 'redirect', to: home };
}

// What the SP Hub home page offers a signed-in person. There is no second set of rules: a page is listed only
// when the page guard (decideAccess) would open it for this account, and the page behind it keeps its own
// server-side checks. Ids, addresses and shape follow the Phase 2 gateway's list (src/staging/destinations.ts),
// which replaces this file at the Phase 2 cut-over.
import type { UserRole } from '@/hooks/use-user-role';
import { decideAccess } from '@/lib/route-access';
import { UNIT_IDS, getUnitConfig } from '@/lib/unit-config';
import { REPORTING_STUDIO_URL } from '@/lib/healthcare/studio-link';

export type HubWorkspace = 'university' | 'healthcare' | 'platform';
export type HubSection = 'intelligence' | 'reporting' | 'administration';
/** `to` is a Hub page; `href` is a separate application opened in a new window (nothing is passed to it). */
export interface HubDestination {
  id: string; workspace: HubWorkspace; section: HubSection; title: string; description: string;
  to: string | null; href?: string; note?: string;
}

export function hubDestinations(userRole: UserRole | null | undefined): HubDestination[] {
  if (!userRole) return [];
  const opens = (to: string, unit?: string) => decideAccess(userRole, to, unit).type === 'allow';
  const out: HubDestination[] = [];
  if (opens('/university')) out.push({ id: 'u-exec', workspace: 'university', section: 'intelligence', title: 'Executive Dashboard', description: 'University-wide progress, risk, budget and the strategic tracker', to: '/university' });
  if (opens('/pillars')) out.push({ id: 'u-pillars', workspace: 'university', section: 'intelligence', title: 'Pillar Command View', description: 'Action explorer and budget intelligence by pillar', to: '/pillars' });
  const units = [...new Set([...UNIT_IDS, ...(userRole.unitId ? [userRole.unitId] : [])])].filter((u) => opens(`/units/${u}`, u));
  for (const u of units) {
    const label = getUnitConfig(u)?.name ?? u;
    out.push({ id: `u-unit-${u}`, workspace: 'university', section: 'intelligence', title: `${label} Unit Dashboard`, description: 'Unit progress, completion and risk signals', to: `/units/${u}` });
    out.push({ id: `u-lab-${u}`, workspace: 'university', section: 'intelligence', title: `${label} Evolution Lab`, description: 'Period-to-period comparison and divergence', to: `/units/${u}/evolution-lab` });
  }
  const healthcare = opens('/healthcare');
  if (healthcare) out.push({ id: 'h-dash', workspace: 'healthcare', section: 'intelligence', title: 'Healthcare Dashboard', description: 'Goals, actions, steps, indicators, blockers and budget for each published period', to: '/healthcare' });
  if (opens('/admin/healthcare-analysis')) out.push({ id: 'h-analysis', workspace: 'healthcare', section: 'intelligence', title: 'Healthcare Analysis Report', description: 'Administrator analysis of the Healthcare plan', to: '/admin/healthcare-analysis' });
  // Listing the Studio says nothing about access to it: it is a separate application that decides that itself.
  if (healthcare) out.push({ id: 'h-studio', workspace: 'healthcare', section: 'reporting', title: 'Reporting Studio', description: 'Quarterly reporting by champions and SPOCs', to: null, href: REPORTING_STUDIO_URL, note: 'Separate application with its own sign-in and its own access rules' });
  if (opens('/admin')) out.push({ id: 'p-admin', workspace: 'platform', section: 'administration', title: 'Admin Panel', description: 'Accounts, synchronization, report imports and contact requests', to: '/admin' });
  return out;
}

/** The workspaces this account has something to open in. */
export const hubWorkspaces = (items: HubDestination[]): HubWorkspace[] =>
  (['university', 'healthcare'] as const).filter((w) => items.some((d) => d.workspace === w));

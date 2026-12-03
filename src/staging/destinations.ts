// What the gateway offers a person. Navigation follows verified entitlements; every link is an existing
// Hub address, and the page behind it keeps its own server-side checks. Showing a link never grants access.
import { ROLE } from './catalogue';
import { can, has, openGrants, scopes, type AccessState } from './engine';


export type Section = 'intelligence' | 'reporting' | 'administration';
/** `to` is an existing dashboard address; `inside` is a screen of the gateway itself (relative to where it is mounted). */
export interface Destination { id: string; workspace: 'university' | 'healthcare' | 'platform'; section: Section; title: string; description: string; to: string | null; inside?: string; note?: string }


export function destinationsFor(s: AccessState, user: string): Destination[] {
  const out: Destination[] = [];
  const add = (d: Destination) => out.push(d);
  // University — strategic intelligence
  if (can(s, user, 'university.executive_view.read')) add({ id: 'u-exec', workspace: 'university', section: 'intelligence', title: 'Executive Dashboard', description: 'University-wide progress, risk, budget and the strategic tracker', to: '/university' });
  if (can(s, user, 'university.pillar_view.read')) add({ id: 'u-pillars', workspace: 'university', section: 'intelligence', title: 'Pillar Command View', description: 'Action explorer and budget intelligence by pillar', to: '/pillars' });
  // A unit page opens for whoever may open that unit's dashboard: every unit, or the units named in the grants.
  const unitScopes = scopes(s, user, 'university.unit_view.read');
  const units = unitScopes.some((x) => x.scopeType === 'all') ? s.units : [...new Set(unitScopes.filter((x) => x.scopeType === 'unit').map((x) => x.scopeId!))].sort();
  for (const u of units) {
    add({ id: `u-unit-${u}`, workspace: 'university', section: 'intelligence', title: `${u} Unit Dashboard`, description: 'Unit progress, completion and risk signals', to: `/units/${u}` });
    add({ id: `u-lab-${u}`, workspace: 'university', section: 'intelligence', title: `${u} Evolution Lab`, description: 'Period-to-period comparison and divergence', to: `/units/${u}/evolution-lab` });
  }
  // University — reporting
  if (has(s, user, 'university.reports.read')) add({ id: 'u-reports', workspace: 'university', section: 'reporting', title: 'Published Reports', description: 'Mid-year and end-of-year reports issued by the SP Office', to: null, note: 'Opens inside the dashboards today' });
  if (can(s, user, 'university.reports.manage')) add({ id: 'u-reports-manage', workspace: 'university', section: 'reporting', title: 'Report Import Center', description: 'Upload and organise published reports', to: null, note: 'Part of the Admin Panel today' });
  // Healthcare
  if (has(s, user, 'healthcare.data.read')) add({ id: 'h-dash', workspace: 'healthcare', section: 'intelligence', title: 'Healthcare Strategic Plan Dashboard', description: 'Goals, actions, steps and blockers', to: '/healthcare' });
  if (can(s, user, 'healthcare.data.manage') && can(s, user, 'platform.accounts.manage')) add({ id: 'h-analysis', workspace: 'healthcare', section: 'intelligence', title: 'Healthcare Analysis Report', description: 'Administrator analysis of the Healthcare plan', to: '/admin/healthcare-analysis' });
  if (has(s, user, 'healthcare.data.read')) add({ id: 'h-studio', workspace: 'healthcare', section: 'reporting', title: 'Healthcare Reporting Studio', description: 'Quarterly reporting by champions and SPOCs', to: null, note: 'Separate application with its own sign-in and its own access rules' });
  // Administration (independent per workspace)
  if (can(s, user, 'platform.accounts.manage')) add({ id: 'p-admin', workspace: 'platform', section: 'administration', title: 'Admin Panel', description: 'Accounts, credentials, synchronization and contact requests', to: '/admin' });
  for (const ws of ['platform', 'university', 'healthcare'] as const)
    if (can(s, user, `${ws}.grants.manage`)) add({ id: `a-${ws}`, workspace: ws, section: 'administration', title: `${ws[0].toUpperCase()}${ws.slice(1)} access`, description: 'Grants, reviews and audit history', to: null, inside: `access?workspace=${ws}` });
  return out;
}
/** Existing Hub addresses the gateway links to (used to prove parity with today's page guard). */
export const hubAddresses = (s: AccessState, user: string) => destinationsFor(s, user).map((d) => d.to).filter((t): t is string => !!t);
export const workspacesOf = (s: AccessState, user: string) => [...new Set(openGrants(s, user).map((g) => ROLE[g.role].workspace))];

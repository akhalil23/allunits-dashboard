// Role and capability catalogue of the Phase 2 access model. Mirrors
// security/phase2/candidate/database/11_catalogue_and_backfill.sql; the conformance test compares
// every decision of this copy with the decisions exported from the database engine.
export type Workspace = 'platform' | 'university' | 'healthcare';
export type ScopeType = 'all' | 'unit' | 'pillar' | 'hc_goal';

export interface Capability { code: string; workspace: Workspace; description: string; allOnly: boolean }
export interface Role { code: string; workspace: Workspace; name: string; short: string; legacyRole: string | null; scopeTypes: ScopeType[]; isAdministrator: boolean; capabilities: string[] }

const cap = (code: string, description: string, allOnly = true): Capability => ({ code, workspace: code.split('.')[0] as Workspace, description, allOnly });

export const CAPABILITIES: Capability[] = [
  cap('platform.accounts.manage', 'Create, suspend and reactivate accounts'),
  cap('platform.credentials.issue', 'Issue temporary passwords and end sessions'),
  cap('platform.grants.manage', 'Grant and revoke Platform administrator'),
  cap('platform.sync.monitor', 'See the monthly synchronization status'),
  cap('platform.sync.start', 'Start the monthly synchronization'),
  cap('platform.requests.manage', 'Handle contact requests'),
  cap('platform.audit.read', 'Read the Platform access audit'),
  cap('university.grants.manage', 'Grant and revoke University roles'),
  cap('university.audit.read', 'Read the University access audit'),
  cap('university.period.read', 'See the active reporting period', false),
  cap('university.unit_data.read', 'Read unit strategic plan data', false),
  cap('university.unit_view.read', 'Open the dashboard of one unit', false),
  cap('university.executive_view.read', 'Open the Executive Dashboard'),
  cap('university.pillar_view.read', 'Open the Pillar Command View'),
  cap('university.unit_reports.read', 'Read per-unit reports', false),
  cap('university.budget.read', 'Read budget data', false),
  cap('university.summaries.read', 'Read executive summaries', false),
  cap('university.reports.read', 'Read published reports', false),
  cap('university.reports.manage', 'Upload, edit and delete reports'),
  cap('university.tracker.read', 'Read strategic tracker captures'),
  cap('university.tracker.capture', 'Capture a strategic tracker snapshot'),
  cap('university.sessions.own', 'Keep own saved sessions', false),
  cap('university.sessions.read_all', 'Read every saved session'),
  cap('university.advisor.use', 'Use the executive advisor and AI insights'),
  cap('healthcare.grants.manage', 'Grant and revoke Healthcare roles'),
  cap('healthcare.audit.read', 'Read the Healthcare access audit'),
  cap('healthcare.data.read', 'Read Healthcare plan data', false),
  cap('healthcare.data.manage', 'Import and edit Healthcare plan data'),
  cap('healthcare.advisor.use', 'Use the Healthcare advisor'),
];

const U_READ = ['university.period.read', 'university.unit_data.read', 'university.budget.read', 'university.summaries.read', 'university.reports.read'];
const U_EXEC = [...U_READ, 'university.tracker.read', 'university.tracker.capture', 'university.sessions.own', 'university.advisor.use', 'university.executive_view.read'];

export const ROLES: Role[] = [
  { code: 'platform_admin', workspace: 'platform', name: 'Platform administrator', short: 'PA', legacyRole: null, scopeTypes: ['all'], isAdministrator: true,
    capabilities: ['platform.accounts.manage', 'platform.credentials.issue', 'platform.grants.manage', 'platform.sync.monitor', 'platform.sync.start', 'platform.requests.manage', 'platform.audit.read'] },
  { code: 'university_admin', workspace: 'university', name: 'University administrator', short: 'UA', legacyRole: null, scopeTypes: ['all'], isAdministrator: true,
    capabilities: ['university.grants.manage', 'university.audit.read', ...U_EXEC, 'university.reports.manage', 'university.sessions.read_all', 'university.unit_view.read', 'university.unit_reports.read', 'university.pillar_view.read'] },
  { code: 'university_executive_viewer', workspace: 'university', name: 'University executive viewer', short: 'UX', legacyRole: 'university_viewer', scopeTypes: ['all'], isAdministrator: false, capabilities: [...U_EXEC, 'university.unit_reports.read'] },
  { code: 'university_board_viewer', workspace: 'university', name: 'University Board viewer', short: 'UB', legacyRole: 'board_member', scopeTypes: ['all'], isAdministrator: false, capabilities: U_EXEC },
  { code: 'university_pillar_viewer', workspace: 'university', name: 'University pillar viewer', short: 'UP', legacyRole: 'pillar_champion', scopeTypes: ['all', 'pillar'], isAdministrator: false, capabilities: [...U_READ, 'university.sessions.own', 'university.unit_reports.read', 'university.pillar_view.read'] },
  { code: 'university_unit_viewer', workspace: 'university', name: 'University unit viewer', short: 'UU', legacyRole: 'unit_user', scopeTypes: ['unit'], isAdministrator: false,
    capabilities: ['university.period.read', 'university.unit_data.read', 'university.reports.read', 'university.sessions.own', 'university.unit_view.read', 'university.unit_reports.read'] },
  { code: 'healthcare_admin', workspace: 'healthcare', name: 'Healthcare administrator', short: 'HA', legacyRole: 'healthcare_admin', scopeTypes: ['all'], isAdministrator: true,
    capabilities: ['healthcare.grants.manage', 'healthcare.audit.read', 'healthcare.data.read', 'healthcare.data.manage', 'healthcare.advisor.use'] },
  { code: 'healthcare_executive_viewer', workspace: 'healthcare', name: 'Healthcare executive viewer', short: 'HX', legacyRole: 'healthcare_executive', scopeTypes: ['all', 'hc_goal'], isAdministrator: false, capabilities: ['healthcare.data.read', 'healthcare.advisor.use'] },
  { code: 'healthcare_viewer', workspace: 'healthcare', name: 'Healthcare viewer', short: 'HV', legacyRole: 'healthcare_viewer', scopeTypes: ['all', 'hc_goal'], isAdministrator: false, capabilities: ['healthcare.data.read', 'healthcare.advisor.use'] },
];

export const ROLE = Object.fromEntries(ROLES.map((r) => [r.code, r])) as Record<string, Role>;
export const CAPABILITY = Object.fromEntries(CAPABILITIES.map((c) => [c.code, c])) as Record<string, Capability>;
export const WORKSPACE_LABEL: Record<Workspace, string> = { platform: 'Platform', university: 'University', healthcare: 'Healthcare' };
export const PILLARS = ['PI', 'PII', 'PIII', 'PIV', 'PV'];
/** Scope types that may be granted today: a type is offered only once every resource enforces it on the server. */
export const GRANTABLE_SCOPES: Record<ScopeType, boolean> = { all: true, unit: true, pillar: false, hc_goal: false };

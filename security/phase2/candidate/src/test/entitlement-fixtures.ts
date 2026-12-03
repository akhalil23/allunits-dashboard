// Builds the answer the server gives for a set of grants, from the released catalogue (same rule as the
// database function: a capability marked "whole workspace only" is never carried by a restricted grant).
import { CAPABILITY, ROLE } from "@/hub/catalogue";
import { parseEntitlements, type Entitlements } from "@/lib/entitlements";

export type G = [role: string, scopeType?: string, scopeId?: string];
export function serverAnswer(grants: G[], accountOk = true) {
  return {
    account_ok: accountOk,
    grants: grants.map(([role, scope_type = "all", scope_id = null], i) => ({ id: `g${i}`, role, role_name: ROLE[role].name, workspace: ROLE[role].workspace, scope_type, scope_id, valid_until: null })),
    capabilities: grants.flatMap(([role, scope_type = "all", scope_id = null]) =>
      ROLE[role].capabilities.filter((c) => scope_type === "all" || !CAPABILITY[c].allOnly).map((capability) => ({ capability, scope_type, scope_id }))),
  };
}
export const ent = (grants: G[], accountOk = true) => parseEntitlements(serverAnswer(grants, accountOk)) as Entitlements;
/** The grants the migration gives each existing kind of account. */
export const LEGACY: Record<string, G[]> = {
  admin: [["platform_admin"], ["university_admin"], ["healthcare_admin"]],
  university_viewer: [["university_executive_viewer"]],
  board_member: [["university_board_viewer"]],
  pillar_champion: [["university_pillar_viewer"]],
  healthcare_admin: [["healthcare_admin"]],
  healthcare_executive: [["healthcare_executive_viewer"]],
  healthcare_viewer: [["healthcare_viewer"]],
};

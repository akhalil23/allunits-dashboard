import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { hubDestinations, hubWorkspaces } from "@/lib/hub-destinations";
import { decideAccess } from "@/lib/route-access";
import { REPORTING_STUDIO_URL } from "@/lib/healthcare/studio-link";
import { UNIT_IDS } from "@/lib/unit-config";
import type { UserRole, AppRole } from "@/hooks/use-user-role";

const r = (role: string, unitId: string | null = null, isActive = true) => ({ role: role as AppRole, unitId, isActive }) as UserRole;
const ids = (role: UserRole) => hubDestinations(role).map((d) => d.id);
const unitOf = (p: string) => (p.startsWith("/units/") ? p.split("/")[2] : undefined);

describe("SP Hub home page destinations", () => {
  it("the administrator is offered both workspaces and administration", () => {
    const d = hubDestinations(r("admin"));
    expect(hubWorkspaces(d)).toEqual(["university", "healthcare"]);
    expect(d.filter((x) => x.id.startsWith("u-unit-")).length).toBe(UNIT_IDS.length);
    for (const id of ["u-exec", "u-pillars", "h-dash", "h-analysis", "h-studio", "p-admin"]) expect(ids(r("admin"))).toContain(id);
  });
  it("a single-purpose account is offered only its own pages", () => {
    expect(ids(r("university_viewer"))).toEqual(["u-exec"]);
    expect(ids(r("board_member"))).toEqual(["u-exec"]);
    expect(ids(r("pillar_champion"))).toEqual(["u-pillars"]);
    expect(ids(r("unit_user", "GSR"))).toEqual(["u-unit-GSR", "u-lab-GSR"]);
  });
  it("Healthcare accounts are offered exactly the dashboard and the Reporting Studio", () => {
    for (const role of ["healthcare_admin", "healthcare_executive", "healthcare_viewer"]) {
      expect(ids(r(role))).toEqual(["h-dash", "h-studio"]);
      expect(hubWorkspaces(hubDestinations(r(role)))).toEqual(["healthcare"]);
    }
  });
  it("University accounts are not offered the Healthcare workspace or the Reporting Studio", () => {
    for (const role of [r("university_viewer"), r("board_member"), r("pillar_champion"), r("unit_user", "SON")])
      expect(hubDestinations(role).some((d) => d.workspace === "healthcare")).toBe(false);
  });
  it("nothing is offered without a usable role", () => {
    for (const role of [null, undefined, r("superuser"), r("admin", null, false), r("unit_user", null)]) expect(hubDestinations(role)).toEqual([]);
  });
  it("every Hub page offered is one the page guard opens for that account", () => {
    for (const role of [r("admin"), r("board_member"), r("pillar_champion"), r("unit_user", "GSR"), r("healthcare_viewer")])
      for (const d of hubDestinations(role)) if (d.to) expect(decideAccess(role, d.to, unitOf(d.to)).type, `${role.role} ${d.to}`).toBe("allow");
  });
  it("the Reporting Studio is an outside address, never a Hub page, and carries nothing with it", () => {
    const s = hubDestinations(r("healthcare_executive")).find((d) => d.id === "h-studio")!;
    expect(s.to).toBeNull();
    expect(s.href).toBe(REPORTING_STUDIO_URL);
    expect(s.href).toBe("https://sp-reporting-healthcare.lovable.app");
    const others = hubDestinations(r("admin")).filter((d) => d.id !== "h-studio");
    expect(others.every((d) => !d.href && !!d.to)).toBe(true);
  });
});

describe("compatibility with the Phase 2 gateway", () => {
  const gateway = readFileSync("src/staging/destinations.ts", "utf8");
  it("every destination uses an id and an address the Phase 2 gateway also uses", () => {
    for (const d of hubDestinations(r("admin"))) {
      const id = d.id.replace(/^(u-unit-|u-lab-).*/, "$1");
      expect(gateway, d.id).toContain(`id: ${id.endsWith("-") ? "`" + id : "'" + id + "'"}`);
      if (d.to) expect(gateway, d.to).toContain(d.to.startsWith("/units/") ? "/units/${u}" : `'${d.to}'`);
    }
  });
  it("the home page does not bring the Phase 2 access engine or the preview into the published app", () => {
    for (const f of ["src/pages/Hub.tsx", "src/components/hub/HubParts.tsx", "src/lib/hub-destinations.ts"]) {
      const imports = (readFileSync(f, "utf8").match(/from '[^']+'/g) ?? []).join(" ");
      expect(imports).not.toMatch(/staging|engine|catalogue|entitlement/);
    }
  });
});

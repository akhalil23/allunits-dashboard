import { describe, it, expect } from "vitest";
import { decideAccess, homeFor } from "@/lib/route-access";
import type { UserRole, AppRole } from "@/hooks/use-user-role";

const r = (role: string, unitId: string | null = null, isActive = true) => ({ role: role as AppRole, unitId, isActive }) as UserRole;
const PAGES = ["/admin", "/admin/healthcare-analysis", "/university", "/pillars", "/units/GSR", "/units/GSR/evolution-lab", "/units/SON", "/healthcare"];
const unitOf = (p: string) => (p.startsWith("/units/") ? p.split("/")[2] : undefined);
const open = (role: UserRole, p: string) => decideAccess(role, p, unitOf(p)).type === "allow";

describe("page access is allow-listed per role", () => {
  const expected: Record<string, string[]> = {
    admin: PAGES,
    university_viewer: ["/university"],
    board_member: ["/university"],
    pillar_champion: ["/pillars"],
    healthcare_admin: ["/healthcare"],
    healthcare_executive: ["/healthcare"],
    healthcare_viewer: ["/healthcare"],
  };
  for (const [role, pages] of Object.entries(expected)) {
    it(`${role} opens exactly its own pages`, () => {
      expect(PAGES.filter((p) => open(r(role), p))).toEqual(pages);
    });
  }
  it("a unit account opens only its own unit, including Evolution Lab", () => {
    expect(PAGES.filter((p) => open(r("unit_user", "GSR"), p))).toEqual(["/units/GSR", "/units/GSR/evolution-lab"]);
    expect(decideAccess(r("unit_user", "GSR"), "/units/SON", "SON")).toEqual({ type: "redirect", to: "/units/GSR" });
  });
  it("the administrator keeps every unit dashboard", () => {
    for (const u of ["GSR", "SON", "GC", "StratCom_Alumni"]) expect(open(r("admin"), `/units/${u}`)).toBe(true);
  });
  it("each role lands on its own home page from /", () => {
    // Owner decision of 6 Dec 2026: the administrator, who reaches both workspaces, starts at the SP Hub home page.
    expect(decideAccess(r("admin"), "/")).toEqual({ type: "redirect", to: "/hub" });
    expect(homeFor(r("admin"))).toBe("/admin");
    expect(decideAccess(r("board_member"), "/")).toEqual({ type: "redirect", to: "/university" });
    expect(decideAccess(r("pillar_champion"), "/")).toEqual({ type: "redirect", to: "/pillars" });
    expect(decideAccess(r("unit_user", "SON"), "/")).toEqual({ type: "redirect", to: "/units/SON" });
    expect(decideAccess(r("healthcare_viewer"), "/")).toEqual({ type: "redirect", to: "/hub?workspace=healthcare" });
  });
});

describe("deny by default", () => {
  it("no role opens nothing", () => {
    for (const p of ["/", ...PAGES]) expect(decideAccess(null, p, unitOf(p)).type).toBe("denied");
    for (const p of ["/", ...PAGES]) expect(decideAccess(undefined, p, unitOf(p)).type).toBe("denied");
  });
  it("an unrecognised role opens nothing", () => {
    for (const role of ["superuser", "", "ADMIN", "admin ", "healthcare"]) {
      for (const p of ["/", ...PAGES]) expect(decideAccess(r(role), p, unitOf(p)).type).toBe("denied");
      expect(homeFor(r(role))).toBeNull();
    }
  });
  it("an inactive account is signed out everywhere, administrators included", () => {
    for (const role of ["admin", "unit_user", "board_member", "healthcare_admin"]) {
      for (const p of ["/", ...PAGES]) expect(decideAccess(r(role, "GSR", false), p, unitOf(p)).type).toBe("signOut");
    }
    expect(decideAccess({ role: "admin", unitId: null, isActive: undefined as unknown as boolean }, "/admin").type).toBe("signOut");
  });
  it("a unit account without a unit is signed out", () => {
    for (const p of ["/", ...PAGES]) expect(decideAccess(r("unit_user", null), p, unitOf(p)).type).toBe("signOut");
  });
  it("a look-alike address is not treated as an allowed page", () => {
    expect(open(r("board_member"), "/university-admin")).toBe(false);
    expect(open(r("healthcare_viewer"), "/healthcare2")).toBe(false);
  });
});

describe("SP Hub home page", () => {
  const ROLES = ["admin", "university_viewer", "board_member", "pillar_champion", "healthcare_admin", "healthcare_executive", "healthcare_viewer"];
  it("opens for every recognised, active account", () => {
    for (const role of ROLES) expect(decideAccess(r(role), "/hub").type).toBe("allow");
    expect(decideAccess(r("unit_user", "GSR"), "/hub").type).toBe("allow");
  });
  it("opens for nobody without a usable role", () => {
    expect(decideAccess(null, "/hub").type).toBe("denied");
    expect(decideAccess(r("superuser"), "/hub").type).toBe("denied");
    expect(decideAccess(r("admin", null, false), "/hub").type).toBe("signOut");
    expect(decideAccess(r("unit_user", null), "/hub").type).toBe("signOut");
  });
  it("opens no other address under or beside it", () => {
    for (const p of ["/hub/access", "/hub2", "/hubs"]) expect(decideAccess(r("healthcare_viewer"), p)).toEqual({ type: "redirect", to: "/healthcare" });
  });
  for (const role of ["healthcare_admin", "healthcare_executive", "healthcare_viewer"]) {
    it(`${role} starts at Healthcare Hub without losing direct dashboard access`, () => {
      expect(decideAccess(r(role), "/")).toEqual({ type: "redirect", to: "/hub?workspace=healthcare" });
      expect(decideAccess(r(role), "/healthcare")).toEqual({ type: "allow" });
      expect(homeFor(r(role))).toBe("/healthcare");
    });
  }
  it("other single-purpose accounts keep their direct landing", () => {
    for (const role of ["university_viewer", "board_member", "pillar_champion"]) expect(decideAccess(r(role), "/")).toEqual({ type: "redirect", to: homeFor(r(role)) });
  });
});

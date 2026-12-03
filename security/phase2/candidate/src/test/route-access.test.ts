import { describe, it, expect } from "vitest";
import { decideAccess, homeFor, hasSeveralDestinations, landingPages } from "@/lib/route-access";
import { parseEntitlements, can, canScope, holds, scopeIds } from "@/lib/entitlements";
import { ent, LEGACY, serverAnswer, type G } from "./entitlement-fixtures";

const PAGES = ["/admin", "/admin/healthcare-analysis", "/university", "/pillars", "/units/GSR", "/units/GSR/evolution-lab", "/units/SON", "/healthcare"];
const unitOf = (p: string) => (p.startsWith("/units/") ? p.split("/")[2] : undefined);
const opened = (g: G[]) => PAGES.filter((p) => decideAccess(ent(g), p, unitOf(p)).type === "allow");

describe("existing accounts open exactly the pages they open today", () => {
  // The same table as the page guard deployed today (src/test/route-access.test.ts).
  const today: Record<string, string[]> = {
    admin: PAGES, university_viewer: ["/university"], board_member: ["/university"], pillar_champion: ["/pillars"],
    healthcare_admin: ["/healthcare"], healthcare_executive: ["/healthcare"], healthcare_viewer: ["/healthcare"],
  };
  for (const [role, pages] of Object.entries(today)) {
    it(`${role}`, () => expect(opened(LEGACY[role])).toEqual(pages));
  }
  it("a unit account opens only its own unit, including Evolution Lab", () => {
    expect(opened([["university_unit_viewer", "unit", "GSR"]])).toEqual(["/units/GSR", "/units/GSR/evolution-lab"]);
  });
  it("the administrator keeps every unit dashboard", () => {
    for (const u of ["GSR", "SON", "GC", "StratCom_Alumni"]) expect(decideAccess(ent(LEGACY.admin), `/units/${u}`, u).type).toBe("allow");
  });
  it("each lands where it lands today", () => {
    const home = (g: G[]) => decideAccess(ent(g), "/");
    expect(home(LEGACY.admin)).toEqual({ type: "redirect", to: "/admin" });
    expect(home(LEGACY.university_viewer)).toEqual({ type: "redirect", to: "/university" });
    expect(home(LEGACY.board_member)).toEqual({ type: "redirect", to: "/university" });
    expect(home(LEGACY.pillar_champion)).toEqual({ type: "redirect", to: "/pillars" });
    expect(home([["university_unit_viewer", "unit", "SON"]])).toEqual({ type: "redirect", to: "/units/SON" });
    for (const r of ["healthcare_admin", "healthcare_executive", "healthcare_viewer"]) expect(home(LEGACY[r])).toEqual({ type: "redirect", to: "/healthcare" });
  });
  it("approved decision 3: executive and Board viewers get no Pillar Command View and no unit page", () => {
    for (const r of ["university_viewer", "board_member"]) {
      expect(decideAccess(ent(LEGACY[r]), "/pillars").type).toBe("denied");
      expect(decideAccess(ent(LEGACY[r]), "/units/GSR", "GSR").type).toBe("denied");
    }
  });
});

describe("deny by default", () => {
  it("no answer, or an answer in an unexpected shape, opens nothing", () => {
    for (const raw of [null, undefined, "admin", 1, [], {}, { account_ok: "true", grants: [], capabilities: [] }, { account_ok: true, grants: {}, capabilities: [] },
      { account_ok: true, grants: [{ id: "x", role: "platform_admin", workspace: "everything", scope_type: "all" }], capabilities: [] },
      { account_ok: true, grants: [], capabilities: [{ capability: 1, scope_type: "all" }] }]) {
      expect(parseEntitlements(raw)).toBeNull();
    }
    for (const p of ["/", ...PAGES, "/hub"]) expect(decideAccess(null, p, unitOf(p)).type).toBe("notConfigured");
  });
  it("an account without grants is told so and opens nothing", () => {
    for (const p of ["/", ...PAGES, "/hub", "/hub/access"]) expect(decideAccess(ent([]), p, unitOf(p))).toEqual({ type: "notConfigured" });
    expect(homeFor(ent([]))).toBeNull();
  });
  it("a suspended account holds nothing, whatever the answer lists", () => {
    const e = ent(LEGACY.admin, false);
    expect(e.grants).toEqual([]); expect(e.capabilities).toEqual([]);
    expect(can(e, "platform.accounts.manage")).toBe(false);
    for (const p of ["/", ...PAGES, "/hub", "/hub/access"]) expect(decideAccess(e, p, unitOf(p))).toEqual({ type: "suspended" });
  });
  it("a page outside the account's access is refused with a way back, never opened", () => {
    expect(decideAccess(ent(LEGACY.healthcare_viewer), "/university")).toEqual({ type: "denied", home: "/healthcare" });
    expect(decideAccess(ent([["university_unit_viewer", "unit", "GSR"]]), "/units/SON", "SON")).toEqual({ type: "denied", home: "/units/GSR" });
    expect(decideAccess(ent(LEGACY.university_viewer), "/admin")).toEqual({ type: "denied", home: "/university" });
    expect(decideAccess(ent(LEGACY.admin), "/somewhere-else").type).toBe("denied");
  });
  it("an unknown capability or a capability of another scope never counts", () => {
    const e = ent([["university_unit_viewer", "unit", "GSR"]]);
    expect(can(e, "university.unit_view.read")).toBe(false);
    expect(canScope(e, "university.unit_view.read", "unit", "GSR")).toBe(true);
    expect(canScope(e, "university.unit_view.read", "unit", "SON")).toBe(false);
    expect(canScope(e, "university.unit_view.read", "pillar", "GSR")).toBe(false);
    expect(canScope(e, "university.unit_view.read", "unit", "")).toBe(false);
    expect(holds(e, "no.such.capability")).toBe(false);
    // "whole workspace only" capabilities are not carried by a restricted grant
    expect(serverAnswer([["university_unit_viewer", "unit", "GSR"]]).capabilities.some((c) => c.capability === "university.executive_view.read")).toBe(false);
  });
});

describe("several grants: the union, and the gateway as the starting page", () => {
  it("University and Healthcare viewer", () => {
    const g: G[] = [["university_board_viewer"], ["healthcare_viewer"]];
    expect(opened(g)).toEqual(["/university", "/healthcare"]);
    expect(decideAccess(ent(g), "/")).toEqual({ type: "redirect", to: "/hub" });
    expect(decideAccess(ent(g), "/hub").type).toBe("allow");
    expect(decideAccess(ent(g), "/hub/access")).toEqual({ type: "denied", home: "/hub" });
    expect(decideAccess(ent(g), "/admin").type).toBe("denied");
    expect(hasSeveralDestinations(ent(g))).toBe(true);
  });
  it("two units", () => {
    const g: G[] = [["university_unit_viewer", "unit", "GSR"], ["university_unit_viewer", "unit", "SON"]];
    expect(opened(g)).toEqual(["/units/GSR", "/units/GSR/evolution-lab", "/units/SON"]);
    expect(scopeIds(ent(g), "university.unit_view.read", "unit")).toEqual(["GSR", "SON"]);
    expect(landingPages(ent(g))).toEqual(["/units/GSR", "/units/SON"]);
    expect(homeFor(ent(g))).toBe("/hub");
    expect(decideAccess(ent(g), "/units/SOP", "SOP").type).toBe("denied");
  });
  it("a unit viewer who is also a Healthcare viewer", () => {
    const g: G[] = [["university_unit_viewer", "unit", "GSR"], ["healthcare_viewer"]];
    expect(opened(g)).toEqual(["/units/GSR", "/units/GSR/evolution-lab", "/healthcare"]);
  });
  it("a workspace administrator without the platform manages access but not accounts", () => {
    const g: G[] = [["healthcare_admin"]];
    expect(decideAccess(ent(g), "/hub/access").type).toBe("allow");
    expect(decideAccess(ent(g), "/admin").type).toBe("denied");
    expect(decideAccess(ent(g), "/admin/healthcare-analysis").type).toBe("denied");
    const u: G[] = [["university_admin"]];
    expect(opened(u)).toEqual(["/university", "/pillars", "/units/GSR", "/units/GSR/evolution-lab", "/units/SON"]);
    expect(decideAccess(ent(u), "/healthcare").type).toBe("denied");
  });
  it("a Platform administrator alone administers accounts and sees no data", () => {
    const g: G[] = [["platform_admin"]];
    expect(opened(g)).toEqual(["/admin"]);
  });
  it("a single-page account is not offered the gateway button", () => {
    for (const r of ["university_viewer", "board_member", "pillar_champion", "healthcare_viewer"]) expect(hasSeveralDestinations(ent(LEGACY[r]))).toBe(false);
    expect(hasSeveralDestinations(ent([["university_unit_viewer", "unit", "GSR"]]))).toBe(false);
    expect(hasSeveralDestinations(ent(LEGACY.admin))).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

// Runs in the assembled release-candidate tree (supabase/tests/integrated/app.sh).
const files: string[] = [];
const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p); } };
walk(join(process.cwd(), "src"));
const code = files.filter((f) => !/\/test\/|\.test\.|\/integrations\//.test(f));

describe("release-candidate tree", () => {
  it("no screen, menu or data hook reads a single role any more", () => {
    expect(existsSync(join(process.cwd(), "src/hooks/use-user-role.ts"))).toBe(false);
    for (const f of code) {
      const src = readFileSync(f, "utf8");
      for (const banned of ["use-user-role", "useUserRole", "get_user_role", "get_user_unit", "get_user_is_active"]) expect(src.includes(banned), `${f} still uses ${banned}`).toBe(false);
      if (!f.endsWith("/pages/AdminPanel.tsx")) expect(/\.role === '(admin|board_member|unit_user|university_viewer|pillar_champion)'/.test(src), `${f} compares a role`).toBe(false);
    }
  });
  it("carries no preview code: no staging folder, synthetic person, View as or simulation", () => {
    expect(existsSync(join(process.cwd(), "src/staging"))).toBe(false);
    for (const f of code) {
      const src = readFileSync(f, "utf8");
      for (const banned of ["/staging", "View as", "__isolated", "/simulation'", "StagingProvider", "synthetic people"]) expect(src.includes(banned), `${f} contains ${banned}`).toBe(false);
    }
  });
  it("the gateway is reachable only through the page guard", () => {
    const app = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
    expect(app).toMatch(/<Route path="\/hub\/\*" element=\{\s*<ProtectedRoute>/);
  });
});

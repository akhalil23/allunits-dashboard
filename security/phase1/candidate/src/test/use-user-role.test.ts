import { describe, it, expect, vi, beforeEach } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
import { fetchUserRole } from "@/hooks/use-user-role";

const answers = (role: unknown, unit: unknown, active: unknown, error: unknown = null) =>
  rpc.mockImplementation((name: string) => Promise.resolve({
    data: name === "get_user_role" ? role : name === "get_user_unit" ? unit : active,
    error: name === "get_user_role" ? error : null,
  }));

describe("role lookup never assumes access", () => {
  beforeEach(() => rpc.mockReset());
  it("returns the role, unit and active flag the backend gives", async () => {
    answers("unit_user", "GSR", true);
    expect(await fetchUserRole("u1")).toEqual({ role: "unit_user", unitId: "GSR", isActive: true });
  });
  it("a missing role gives no access instead of a default role", async () => {
    answers(null, null, false);
    expect(await fetchUserRole("u1")).toBeNull();
  });
  it("an unrecognised role gives no access", async () => {
    answers("superuser", null, true);
    expect(await fetchUserRole("u1")).toBeNull();
  });
  it("an account is active only when the backend says so", async () => {
    answers("admin", null, null);
    expect((await fetchUserRole("u1"))?.isActive).toBe(false);
  });
  it("a failed lookup is an error, not a role", async () => {
    answers(null, null, null, { message: "permission denied" });
    await expect(fetchUserRole("u1")).rejects.toThrow();
  });
});

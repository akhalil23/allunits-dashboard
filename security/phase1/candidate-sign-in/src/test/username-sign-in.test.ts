import { describe, it, expect, vi, beforeEach } from "vitest";

const invoke = vi.fn();
const setSession = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, auth: { setSession: (...a: unknown[]) => setSession(...a) }, rpc: (...a: unknown[]) => rpc(...a) },
}));
import { signInWithUsername } from "@/lib/username-sign-in";

describe("username sign-in through the backend step", () => {
  beforeEach(() => { invoke.mockReset(); setSession.mockReset().mockResolvedValue({ error: null }); rpc.mockReset(); });
  it("starts a session with the returned tokens and never looks up a sign-in address", async () => {
    invoke.mockResolvedValue({ data: { access_token: "a", refresh_token: "r" }, error: null });
    expect(await signInWithUsername("  M.Ahmar ", "secret")).toBe("ok");
    expect(invoke).toHaveBeenCalledWith("sign-in", { body: { username: "m.ahmar", password: "secret" } });
    expect(setSession).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("reports wrong credentials, throttling and outages distinctly", async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 401 } } });
    expect(await signInWithUsername("u", "p")).toBe("invalid");
    invoke.mockResolvedValue({ data: null, error: { context: { status: 429 } } });
    expect(await signInWithUsername("u", "p")).toBe("throttled");
    invoke.mockResolvedValue({ data: null, error: { context: { status: 503 } } });
    expect(await signInWithUsername("u", "p")).toBe("unavailable");
    expect(setSession).not.toHaveBeenCalled();
  });
  it("does not start a session from an incomplete answer", async () => {
    invoke.mockResolvedValue({ data: { access_token: "a" }, error: null });
    expect(await signInWithUsername("u", "p")).toBe("invalid");
    expect(setSession).not.toHaveBeenCalled();
  });
});

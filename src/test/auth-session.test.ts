import { describe, it, expect, vi, beforeEach } from "vitest";

const token = (sub: string, n: string) => `h.${btoa(JSON.stringify({ sub, n }))}.s`;
const REJECTED = token("user-1", "old");
const RENEWED = token("user-1", "new");
const getSession = vi.fn();
const refreshSession = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: () => getSession(), refreshSession: () => refreshSession() } } }));
import { getValidAccessToken } from "@/lib/auth-session";

describe("session token after a rejected request", () => {
  beforeEach(() => {
    getSession.mockReset().mockResolvedValue({ data: { session: { access_token: REJECTED } } });
    refreshSession.mockReset().mockResolvedValue({ data: { session: { access_token: RENEWED } }, error: null });
  });
  it("gives the stored token when no refresh is asked for", async () => {
    expect(await getValidAccessToken()).toBe(REJECTED);
    expect(refreshSession).not.toHaveBeenCalled();
  });
  it("a requested refresh returns a new token, never the rejected one", async () => {
    expect(await getValidAccessToken({ refresh: true })).toBe(RENEWED);
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });
  it("gives nothing when the session cannot be renewed", async () => {
    refreshSession.mockResolvedValue({ data: { session: null }, error: { message: "expired" } });
    expect(await getValidAccessToken({ refresh: true })).toBeNull();
  });
});

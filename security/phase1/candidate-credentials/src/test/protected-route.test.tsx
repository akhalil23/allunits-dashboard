import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";

const logout = vi.fn();
let role: unknown;
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAuthenticated: true, isLoading: false, logout }) }));
vi.mock("@/hooks/use-user-role", () => ({ useUserRole: () => ({ data: role, isLoading: false }) }));
vi.mock("@/hooks/use-credential-state", () => ({ useCredentialState: () => ({ data: { mustChangePassword: false, temporaryExpiresAt: null }, isLoading: false, isError: false }) }));
import ProtectedRoute from "@/components/auth/ProtectedRoute";

const Where = () => <div>at {useLocation().pathname}</div>;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
const show = (path: string) => {
  host = document.createElement("div"); document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/university" element={<ProtectedRoute><div>University data</div></ProtectedRoute>} />
        <Route path="/units/:unitCode" element={<ProtectedRoute><div>Unit data <Where /></div></ProtectedRoute>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  ));
  return { unmount: () => act(() => root.unmount()) };
};
const screen = {
  queryByText: (t: string) => (document.body.textContent?.includes(t) ? t : null),
  getByText: (t: string) => { if (!document.body.textContent?.includes(t)) throw new Error(`"${t}" not shown: ${document.body.textContent}`); return t; },
};

describe("page guard", () => {
  beforeEach(() => { logout.mockReset(); document.body.innerHTML = ""; });
  it("shows nothing protected when the role is missing or the lookup failed", () => {
    role = undefined; show("/university");
    expect(screen.queryByText("University data")).toBeNull();
    expect(screen.getByText("Access not configured")).toBeTruthy();
  });
  it("shows nothing protected for an unrecognised role", () => {
    role = { role: "superuser", unitId: null, isActive: true }; show("/university");
    expect(screen.queryByText("University data")).toBeNull();
    expect(screen.getByText("Access not configured")).toBeTruthy();
  });
  it("sends a Healthcare account away from University pages", () => {
    role = { role: "healthcare_executive", unitId: null, isActive: true }; show("/university");
    expect(screen.queryByText("University data")).toBeNull();
    expect(screen.getByText("at /healthcare")).toBeTruthy();
  });
  it("signs an inactive account out", () => {
    role = { role: "admin", unitId: null, isActive: false }; show("/university");
    expect(screen.queryByText("University data")).toBeNull();
    expect(logout).toHaveBeenCalled();
  });
  it("keeps a unit account on its own unit and the administrator on any unit", () => {
    role = { role: "unit_user", unitId: "GSR", isActive: true }; const a = show("/units/SON");
    expect(screen.getByText("Unit data at /units/GSR")).toBeTruthy(); a.unmount();
    document.body.innerHTML = "";
    role = { role: "admin", unitId: null, isActive: true }; show("/units/SON");
    expect(screen.getByText("Unit data at /units/SON")).toBeTruthy();
  });
  it("opens the University page for a Board member", () => {
    role = { role: "board_member", unitId: null, isActive: true }; show("/university");
    expect(screen.getByText("University data")).toBeTruthy();
  });
});

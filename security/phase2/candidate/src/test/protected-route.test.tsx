import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { ent, LEGACY } from "./entitlement-fixtures";

const logout = vi.fn();
let access: { data?: unknown; isLoading: boolean; isError: boolean };
let credential: { data?: unknown; isLoading: boolean; isError: boolean };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAuthenticated: true, isLoading: false, logout }) }));
vi.mock("@/hooks/use-entitlements", () => ({ useEntitlements: () => access }));
vi.mock("@/hooks/use-credential-state", () => ({ useCredentialState: () => credential }));
import ProtectedRoute from "@/components/auth/ProtectedRoute";

const Where = () => <div>at {useLocation().pathname}</div>;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const show = (path: string) => {
  const host = document.createElement("div"); document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<ProtectedRoute><></></ProtectedRoute>} />
        <Route path="/university" element={<ProtectedRoute><div>University data</div></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute><div>Admin tools</div></ProtectedRoute>} />
        <Route path="/units/:unitCode" element={<ProtectedRoute><div>Unit data <Where /></div></ProtectedRoute>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  ));
};
const text = () => document.body.textContent ?? "";
const ok = { data: { mustChangePassword: false, temporaryExpiresAt: null }, isLoading: false, isError: false };
const holding = (e: unknown) => ({ data: e, isLoading: false, isError: false });

describe("page guard on entitlements", () => {
  beforeEach(() => { logout.mockReset(); document.body.innerHTML = ""; credential = ok; });

  it("opens the University page for a Board member and shows no gateway button", () => {
    access = holding(ent(LEGACY.board_member)); show("/university");
    expect(text()).toContain("University data"); expect(document.querySelector('a[href="/hub"]')).toBeNull();
  });
  it("explains a refused page instead of showing it or an empty page, and offers the way back", () => {
    access = holding(ent(LEGACY.healthcare_executive)); show("/university");
    expect(text()).not.toContain("University data");
    expect(text()).toContain("You do not have access to this page");
    expect(document.querySelector('a[href="/healthcare"]')?.textContent).toContain("Go to my pages");
  });
  it("keeps a unit account off another unit and the administrator on any unit", () => {
    access = holding(ent([["university_unit_viewer", "unit", "GSR"]])); show("/units/SON");
    expect(text()).not.toContain("Unit data"); expect(text()).toContain("You do not have access to this page");
    document.body.innerHTML = "";
    access = holding(ent(LEGACY.admin)); show("/units/SON");
    expect(text()).toContain("Unit data at /units/SON");
    expect(document.querySelector('a[href="/hub"]')).not.toBeNull();
  });
  it("tells an account without grants that access is not configured", () => {
    access = holding(ent([])); show("/university");
    expect(text()).not.toContain("University data"); expect(text()).toContain("Access not configured");
  });
  it("an answer that could not be read opens nothing", () => {
    access = holding(null); show("/university");
    expect(text()).not.toContain("University data"); expect(text()).toContain("Access not configured");
  });
  it("a failed access lookup opens nothing and says so", () => {
    access = { data: undefined, isLoading: false, isError: true }; show("/university");
    expect(text()).not.toContain("University data"); expect(text()).toContain("Your access could not be verified");
  });
  it("a suspended account is told so and sees nothing", () => {
    access = holding(ent(LEGACY.admin, false)); show("/admin");
    expect(text()).not.toContain("Admin tools"); expect(text()).toContain("This account is suspended");
  });
  it("shows nothing while access is still loading", () => {
    access = { data: undefined, isLoading: true, isError: false }; show("/university");
    expect(text()).not.toContain("University data");
  });
  it("a person with University and Healthcare access starts at the gateway and gets the button on a dashboard", () => {
    access = holding(ent([["university_board_viewer"], ["healthcare_viewer"]])); show("/");
    expect(text()).toContain("at /hub");
    document.body.innerHTML = ""; show("/university");
    expect(text()).toContain("University data"); expect(document.querySelector('a[href="/hub"]')).not.toBeNull();
  });
});

describe("page guard with the credential gate", () => {
  beforeEach(() => { logout.mockReset(); document.body.innerHTML = ""; });
  it("sends an account that must change its password to the set-password screen, whatever it holds", () => {
    credential = { data: { mustChangePassword: true, temporaryExpiresAt: null }, isLoading: false, isError: false };
    access = holding(ent(LEGACY.university_viewer)); show("/university");
    expect(text()).toContain("at /set-password"); expect(text()).not.toContain("University data");
    document.body.innerHTML = "";
    access = holding(ent(LEGACY.admin)); show("/admin");
    expect(text()).toContain("at /set-password"); expect(text()).not.toContain("Admin tools");
  });
  it("opens nothing when the account status cannot be verified", () => {
    credential = { data: undefined, isLoading: false, isError: true };
    access = holding(ent(LEGACY.university_viewer)); show("/university");
    expect(text()).not.toContain("University data"); expect(text()).toContain("Your access could not be verified");
  });
  it("opens nothing while the account status is still loading", () => {
    credential = { data: undefined, isLoading: true, isError: false };
    access = holding(ent(LEGACY.university_viewer)); show("/university");
    expect(text()).not.toContain("University data");
  });
});

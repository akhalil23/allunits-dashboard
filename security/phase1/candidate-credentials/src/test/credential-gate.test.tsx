import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

const logout = vi.fn();
let role: unknown;
let credential: { data?: unknown; isLoading: boolean; isError: boolean };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, isLoading: false, logout }) }));
vi.mock('@/hooks/use-user-role', () => ({ useUserRole: () => ({ data: role, isLoading: false }) }));
vi.mock('@/hooks/use-credential-state', () => ({ useCredentialState: () => credential }));
import ProtectedRoute from '@/components/auth/ProtectedRoute';

const Where = () => <div>at {useLocation().pathname}</div>;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const show = (path: string) => {
  const host = document.createElement('div'); document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/university" element={<ProtectedRoute><div>University data</div></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute><div>Admin tools</div></ProtectedRoute>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  ));
};
const text = () => document.body.textContent ?? '';
const viewer = { role: 'university_viewer', unitId: null, isActive: true };
const admin = { role: 'admin', unitId: null, isActive: true };

describe('page guard with the credential gate', () => {
  beforeEach(() => { logout.mockReset(); document.body.innerHTML = ''; });

  it('sends an account that must change its password to the set-password screen, whatever its role', () => {
    credential = { data: { mustChangePassword: true, temporaryExpiresAt: null }, isLoading: false, isError: false };
    role = viewer; show('/university');
    expect(text()).toContain('at /set-password'); expect(text()).not.toContain('University data');
    document.body.innerHTML = '';
    role = admin; show('/admin');
    expect(text()).toContain('at /set-password'); expect(text()).not.toContain('Admin tools');
  });

  it('opens nothing when the account status cannot be verified', () => {
    credential = { data: undefined, isLoading: false, isError: true };
    role = viewer; show('/university');
    expect(text()).not.toContain('University data');
    expect(text()).toContain('Your account status could not be verified');
  });

  it('opens nothing while the account status is still loading', () => {
    credential = { data: undefined, isLoading: true, isError: false };
    role = viewer; show('/university');
    expect(text()).not.toContain('University data');
  });

  it('leaves an account with no pending change exactly as before', () => {
    credential = { data: { mustChangePassword: false, temporaryExpiresAt: null }, isLoading: false, isError: false };
    role = viewer; show('/university');
    expect(text()).toContain('University data');
  });
});

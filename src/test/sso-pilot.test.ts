import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { createHash } from 'node:crypto';
import {
  describeAuthReturn, isSsoPilotCode, recallSsoPilotCode, rememberSsoPilotCode, ssoPilotReturnUrl,
  SSO_PILOT_CODE_SHA256, SSO_PILOT_ENDS_AT,
} from '@/lib/sso-pilot';
import { SsoPilotConfirmation } from '@/components/auth/SsoPilot';
import ProtectedRoute from '@/components/auth/ProtectedRoute';

const mocks = vi.hoisted(() => ({
  auth: { user: { email: 'synthetic.pilot@lau.edu.lb', app_metadata: { provider: 'sso:synthetic-provider' } }, isAuthenticated: true, isLoading: false, logout: vi.fn() },
  role: { data: null, isLoading: false, isError: false },
  signOut: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/hooks/use-user-role', () => ({ useUserRole: () => mocks.role }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { signOut: mocks.signOut } } }));
let root: Root | undefined;
let container: HTMLDivElement;
function render(element: ReturnType<typeof createElement>) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(element));
}
afterEach(() => { if (root) act(() => root!.unmount()); container?.remove(); root = undefined; vi.clearAllMocks(); });

const before = new Date('2026-12-18T00:00:00Z');

describe('LAU sign-in pilot gate', () => {
  it('shows nothing without a code or with a wrong code', async () => {
    expect(await isSsoPilotCode(null, before)).toBe(false);
    expect(await isSsoPilotCode('', before)).toBe(false);
    expect(await isSsoPilotCode('0'.repeat(32), before)).toBe(false);
    expect(await isSsoPilotCode('not-a-code', before)).toBe(false);
  });

  it('does not accept the Reporting Studio pilot code', async () => {
    const studio = 'e74b6d972eb26ca5aea3fd91431e5919';
    expect(createHash('sha256').update(studio).digest('hex')).not.toBe(SSO_PILOT_CODE_SHA256);
    expect(await isSsoPilotCode(studio, before)).toBe(false);
  });

  it('accepts the SP Hub pilot code only before the pilot ends', async () => {
    const code = process.env.SSO_PILOT_TEST_CODE;
    expect(code, 'Provide SSO_PILOT_TEST_CODE from the private pilot token file').toBeTruthy();
    expect(await isSsoPilotCode(code, before)).toBe(true);
    expect(await isSsoPilotCode(code, new Date(SSO_PILOT_ENDS_AT))).toBe(false);
  });

  it('returns to the pilot entry on the same site', () => {
    expect(ssoPilotReturnUrl('https://sp-dashboard.lau-ih.com', 'abc')).toBe('https://sp-dashboard.lau-ih.com/login?sso=abc');
  });
});

describe('Permissionless SSO identity', () => {
  it('prints the authenticated identity and no continuation grant', () => {
    render(createElement(MemoryRouter, null, createElement(SsoPilotConfirmation)));
    expect(container.querySelector('[data-testid="sso-pilot-identity"]')?.textContent).toBe(mocks.auth.user.email);
    expect(container.querySelector('[data-testid="sso-pilot-method"]')?.textContent).toBe('LAU institutional account (SAML)');
    expect(container.querySelector('[data-testid="sso-pilot-access"]')?.textContent).toContain('No access assigned');
    expect(container.querySelector('a')).toBeNull();
  });

  it.each(['/hub', '/university', '/pillars', '/units/GSR', '/admin', '/healthcare'])('denies %s without rendering its content', (path) => {
    render(createElement(MemoryRouter, { initialEntries: [path] },
      createElement(ProtectedRoute, null, createElement('div', null, 'Protected data sentinel'))));
    expect(container.textContent).toContain('Access not configured');
    expect(container.textContent).not.toContain('Protected data sentinel');
  });
});

describe('Institutional sign-in that returns without completing', () => {
  const refused = '?error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed+for+this+instance';

  it('explains a refused first-time account in fixed wording', () => {
    expect(describeAuthReturn(refused, '')).toContain('No account was created');
    expect(describeAuthReturn('', '#' + refused.slice(1))).toContain('new accounts are not open');
    expect(describeAuthReturn('?error=server_error&error_description=Database+error+saving+new+user', '')).toContain('not authorized for the restricted pilot');
  });

  it('says nothing on a normal visit and never prints text carried in the address', () => {
    expect(describeAuthReturn('', '')).toBeNull();
    expect(describeAuthReturn('?sso=abc', '')).toBeNull();
    const text = describeAuthReturn('?error=x&error_code=<b>call 123</b>&error_description=Call+this+number', '');
    expect(text).toBe('The sign-in was not completed (reference: bcall123b). No access was granted.');
  });

  it('keeps the pilot code for the tab that started the sign-in', () => {
    rememberSsoPilotCode('f'.repeat(32));
    expect(recallSsoPilotCode()).toBe('f'.repeat(32));
  });
});

describe('Pilot sign-out', () => {
  const press = async () => {
    render(createElement(MemoryRouter, null, createElement(SsoPilotConfirmation)));
    await act(async () => { container.querySelector<HTMLButtonElement>('[data-testid="sso-pilot-sign-out"]')!.click(); });
  };

  it('ends the application session and never claims to end the LAU session', async () => {
    mocks.signOut.mockResolvedValue({ error: null });
    await press();
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="sso-pilot-sign-out-error"]')).toBeNull();
    expect(container.textContent).toContain('does not end your LAU sign-in session');
  });

  it.each([
    ['a refused request', () => mocks.signOut.mockResolvedValue({ error: new Error('network') })],
    ['a thrown failure', () => mocks.signOut.mockRejectedValue(new Error('offline'))],
  ])('stays signed in and says so after %s', async (_name, arrange) => {
    arrange();
    await press();
    expect(mocks.auth.logout).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="sso-pilot-sign-out-error"]')?.textContent).toContain('still signed in');
    expect(container.querySelector<HTMLButtonElement>('[data-testid="sso-pilot-sign-out"]')!.disabled).toBe(false);
  });
});

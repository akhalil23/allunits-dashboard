// Restricted LAU institutional sign-in pilot (owner approval of 17 Dec 2026).
// The entry is shown only to a visitor who opens /login?sso=<pilot code> before the pilot ends.
// Only the SHA-256 of the code is kept here; the code itself is handed to the pilot tester.
// This gate decides what the sign-in page shows. It grants nothing: access is decided by the
// account's role on the server, and an account without a role opens no page and no data.
export const SSO_PILOT_CODE_SHA256 = '9c67c81971d547f084e6ffbedf91654c8dd2ef337e9565858adfa082af870129';
export const SSO_PILOT_ENDS_AT = '2027-01-15T00:00:00Z';
export const SSO_PILOT_DOMAIN = 'lau.edu.lb';
export const SSO_PILOT_PARAM = 'sso';
// Owner decision of 19 Dec 2026: where an institutional pilot user is sent once the SP Hub session is confirmed ended.
// LAU's own page ends the LAU session; the SP Hub passes it nothing.
export const LAU_LOGOUT_URL = 'https://iam.lau.edu.lb/pkmslogout?filename=logout_planning.html';

async function sha256Hex(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** True only for the exact pilot code, and only before the pilot ends. */
export async function isSsoPilotCode(code: string | null | undefined, now: Date = new Date()): Promise<boolean> {
  if (!code || !/^[0-9a-f]{32}$/.test(code)) return false;
  if (now.getTime() >= Date.parse(SSO_PILOT_ENDS_AT)) return false;
  return (await sha256Hex(code)) === SSO_PILOT_CODE_SHA256;
}

/** Where the institutional sign-in returns to: the same pilot entry, so the confirmation is shown. */
export function ssoPilotReturnUrl(origin: string, code: string): string {
  return `${origin}/login?${SSO_PILOT_PARAM}=${code}`;
}

const REMEMBER_KEY = 'sp-hub-sso-pilot';

/** Kept for this browser tab only: a refused sign-in returns without the pilot code, and the entry must still be shown. */
export function rememberSsoPilotCode(code: string): void {
  try { window.sessionStorage.setItem(REMEMBER_KEY, code); } catch { /* storage unavailable: the plain notice is shown instead */ }
}

/** The remembered value is only a candidate; it is still checked by isSsoPilotCode before anything is shown. */
export function recallSsoPilotCode(): string | null {
  try { return window.sessionStorage.getItem(REMEMBER_KEY); } catch { return null; }
}

/**
 * Why a sign-in returned without completing, in fixed wording. Text carried in the address is never printed as it
 * arrives; only a reference made of letters, digits and underscores is shown for an unknown cause.
 */
export function describeAuthReturn(search: string, hash: string): string | null {
  const q = new URLSearchParams(search.replace(/^\?/, ''));
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  const get = (key: string) => h.get(key) || q.get(key);
  const error = get('error');
  const code = get('error_code');
  if (!error && !code) return null;
  if (code === 'signup_disabled') {
    return 'LAU confirmed your identity, but this account has no SP Hub account yet and new accounts are not open at the moment. No account was created.';
  }
  if (/database error saving new user/i.test(get('error_description') || '')) {
    return 'LAU confirmed your identity, but this account is not authorized for the restricted pilot. No account was created.';
  }
  const reference = (code || error || '').replace(/[^a-z0-9_]/gi, '').slice(0, 40);
  return `The sign-in was not completed${reference ? ` (reference: ${reference})` : ''}. No access was granted.`;
}

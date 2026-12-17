// Restricted LAU institutional sign-in pilot (owner approval of 17 Dec 2026).
// The entry is shown only to a visitor who opens /login?sso=<pilot code> before the pilot ends.
// Only the SHA-256 of the code is kept here; the code itself is handed to the pilot tester.
// This gate decides what the sign-in page shows. It grants nothing: access is decided by the
// account's role on the server, and an account without a role opens no page and no data.
export const SSO_PILOT_CODE_SHA256 = '9c67c81971d547f084e6ffbedf91654c8dd2ef337e9565858adfa082af870129';
export const SSO_PILOT_ENDS_AT = '2027-01-15T00:00:00Z';
export const SSO_PILOT_DOMAIN = 'lau.edu.lb';
export const SSO_PILOT_PARAM = 'sso';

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

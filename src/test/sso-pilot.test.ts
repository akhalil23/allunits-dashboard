import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { isSsoPilotCode, ssoPilotReturnUrl, SSO_PILOT_CODE_SHA256, SSO_PILOT_ENDS_AT } from '@/lib/sso-pilot';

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
    if (!code) return; // the code is never stored in the repository
    expect(await isSsoPilotCode(code, before)).toBe(true);
    expect(await isSsoPilotCode(code, new Date(SSO_PILOT_ENDS_AT))).toBe(false);
  });

  it('returns to the pilot entry on the same site', () => {
    expect(ssoPilotReturnUrl('https://sp-dashboard.lau-ih.com', 'abc')).toBe('https://sp-dashboard.lau-ih.com/login?sso=abc');
  });
});

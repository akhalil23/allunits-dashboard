import { describe, it, expect } from 'vitest';
import { passwordProblems, passwordRules } from '@/lib/password-policy';

const ctx = { username: 't_unit_son', displayName: 'Nadia Haddad' };

describe('password rules shown in the app', () => {
  it('refuses a password equal to the username', () => {
    expect(passwordProblems('t_unit_son', ctx).length).toBeGreaterThan(0);
  });
  it.each([
    ['abc123', 'At least 12 characters'],
    ['alllowercase12345!', 'One uppercase letter'],
    ['ALLUPPERCASE12345!', 'One lowercase letter'],
    ['NoDigitsAtAll!!xx', 'One number'],
    ['NoSymbol12345678', 'One special character'],
    ['T_Unit_Son!2026xx', 'Does not contain your username or name'],
    ['Nadia#2026-secret', 'Does not contain your username or name'],
    ['Password!2026-xyz', 'Does not contain a common password word'],
    ['Aaaa!1bbbbbbbbbb', 'No character repeated four times in a row'],
    [' Cedar!Harbour-17 ', 'No spaces at the start or end'],
    ['Aa1!' + 'x'.repeat(70), 'At most 72 characters'],
  ])('refuses %s (%s)', (password, rule) => {
    expect(passwordProblems(password, ctx)).toContain(rule);
  });
  it('refuses reusing the current password', () => {
    expect(passwordProblems('Cedar!Harbour-17', { ...ctx, current: 'Cedar!Harbour-17' })).toEqual(['Different from the current password']);
  });
  it('accepts a strong password', () => {
    expect(passwordProblems('Cedar!Harbour-17', { ...ctx, current: 't_unit_son' })).toEqual([]);
    expect(passwordRules('Cedar!Harbour-17', ctx).every((r) => r.ok)).toBe(true);
  });
});

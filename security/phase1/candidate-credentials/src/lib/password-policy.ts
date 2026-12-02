// Password rules shown to the person while typing. The backend holds its own copy
// (supabase/functions/_shared/password-policy.ts) and is the one that decides.
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 72;

const COMMON = ['password', 'welcome', 'changeme', 'letmein', 'qwerty', 'admin', 'dashboard', '123456', 'abc123', 'iloveyou', 'lau2026', 'lau2027'];
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export interface PasswordContext { username?: string | null; displayName?: string | null; current?: string | null }
export interface PasswordRule { label: string; ok: boolean }

/** Every rule with whether the password meets it, in display order. */
export function passwordRules(password: string, ctx: PasswordContext = {}): PasswordRule[] {
  const flat = squash(password);
  const names = [ctx.username, ...(ctx.displayName ?? '').split(/\s+/)].map((n) => squash(n ?? '')).filter((n) => n.length >= 3);
  return [
    { label: `At least ${PASSWORD_MIN_LENGTH} characters`, ok: password.length >= PASSWORD_MIN_LENGTH },
    { label: `At most ${PASSWORD_MAX_LENGTH} characters`, ok: new TextEncoder().encode(password).length <= PASSWORD_MAX_LENGTH },
    { label: 'One uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', ok: /[a-z]/.test(password) },
    { label: 'One number', ok: /\d/.test(password) },
    { label: 'One special character', ok: /[^A-Za-z0-9]/.test(password) },
    { label: 'No spaces at the start or end', ok: password === password.trim() },
    { label: 'Does not contain your username or name', ok: !names.some((n) => flat.includes(n)) },
    { label: 'Does not contain a common password word', ok: !COMMON.some((w) => flat.includes(w)) },
    { label: 'No character repeated four times in a row', ok: !/(.)\1{3,}/.test(password) },
    { label: 'Different from the current password', ok: ctx.current == null || ctx.current === '' || password !== ctx.current },
  ];
}

export function passwordProblems(password: string, ctx: PasswordContext = {}): string[] {
  return passwordRules(password, ctx).filter((r) => !r.ok).map((r) => r.label);
}

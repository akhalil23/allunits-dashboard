// Password rules enforced by the backend. The same rules are shown in the app
// (src/lib/password-policy.ts), but only this copy decides.
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 72; // longer input is silently cut by the password hash

const COMMON = ["password", "welcome", "changeme", "letmein", "qwerty", "admin", "dashboard", "123456", "abc123", "iloveyou", "lau2026", "lau2027"];

export interface PasswordContext { username?: string | null; displayName?: string | null; current?: string | null }

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Returns the reasons a password is refused; an empty list means it is accepted. */
export function passwordProblems(password: unknown, ctx: PasswordContext = {}): string[] {
  if (typeof password !== "string") return ["A password is required"];
  const problems: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) problems.push(`At least ${PASSWORD_MIN_LENGTH} characters`);
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_LENGTH) problems.push(`At most ${PASSWORD_MAX_LENGTH} characters`);
  if (!/[A-Z]/.test(password)) problems.push("One uppercase letter");
  if (!/[a-z]/.test(password)) problems.push("One lowercase letter");
  if (!/\d/.test(password)) problems.push("One number");
  if (!/[^A-Za-z0-9]/.test(password)) problems.push("One special character");
  if (password !== password.trim()) problems.push("No spaces at the start or end");

  const flat = squash(password);
  const names = [ctx.username, ...(ctx.displayName ?? "").split(/\s+/)]
    .map((n) => squash(n ?? "")).filter((n) => n.length >= 3);
  if (names.some((n) => flat.includes(n))) problems.push("Must not contain your username or name");
  if (COMMON.some((w) => flat.includes(w))) problems.push("Must not contain a common password word");
  if (/(.)\1{3,}/.test(password)) problems.push("No character repeated four times in a row");
  if (ctx.current != null && password === ctx.current) problems.push("Must differ from the current password");
  return problems;
}

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ", LOWER = "abcdefghjkmnpqrstuvwxyz", DIGIT = "23456789", SYMBOL = "!@#$%*-+=?";

function pick(alphabet: string): string {
  // Rejection sampling: every character is equally likely.
  const limit = 256 - (256 % alphabet.length);
  const b = new Uint8Array(1);
  do { crypto.getRandomValues(b); } while (b[0] >= limit);
  return alphabet[b[0] % alphabet.length];
}

/** A random temporary password that satisfies the rules above. Never typed by a person. */
export function generateTemporaryPassword(length = 20): string {
  const all = UPPER + LOWER + DIGIT + SYMBOL;
  for (;;) {
    const chars = [pick(UPPER), pick(LOWER), pick(DIGIT), pick(SYMBOL)];
    while (chars.length < length) chars.push(pick(all));
    const shuffled = shuffle(chars).join("");
    if (passwordProblems(shuffled).length === 0) return shuffled;
  }
}

function shuffle<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const range = i + 1;
    const limit = 256 - (256 % range);
    const b = new Uint8Array(1);
    do { crypto.getRandomValues(b); } while (b[0] >= limit);
    const j = b[0] % range;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

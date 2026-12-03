// Talks to the ISOLATED test backend only (local database, local sign-in service, local functions with
// synthetic accounts). Every request goes to a path under /__isolated on the page's own origin; that path
// exists only on the test harness's development server (supabase/tests/integrated/vite.isolated.config.ts),
// which forwards it to the local stack. This file holds no backend address and no key, never imports the
// app's backend client, and keeps the session in memory only. On any other server the path does not exist
// and sign-in simply fails.
import type { Transport } from '../load-state';

const ROOT = '/__isolated';
export class Refused extends Error { constructor(public status: number, public code: string | null) { super(code ?? `refused (${status})`); } }

async function request<T>(path: string, init: { method?: string; token?: string | null; body?: unknown } = {}): Promise<T> {
  if (!path.startsWith('/') || path.includes('://')) throw new Error('isolated client: relative paths only');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const r = await fetch(ROOT + path, { method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const text = await r.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { throw new Refused(r.status, 'isolated_backend_unavailable'); }
  if (!r.ok) throw new Refused(r.status, (json as { code?: string; error_code?: string } | null)?.code ?? (json as { error_code?: string } | null)?.error_code ?? null);
  return json as T;
}

export interface Session { token: string; userId: string; username: string }

/** Same two steps as the live sign-in screen: username to sign-in address, then the password check by the sign-in service. */
export async function signIn(username: string, password: string): Promise<Session> {
  const email = await request<string | null>('/rest/v1/rpc/get_auth_email_by_username', { body: { _username: username.trim().toLowerCase() } });
  if (!email) throw new Refused(400, 'invalid_credentials');
  const s = await request<{ access_token: string; user: { id: string } }>('/auth/v1/token?grant_type=password', { body: { email, password } });
  return { token: s.access_token, userId: s.user.id, username: username.trim().toLowerCase() };
}
export const signOut = (s: Session) => request('/auth/v1/logout?scope=local', { method: 'POST', token: s.token }).catch(() => null);

/** One administration action, decided and recorded by the server. */
export const adminAction = (s: Session, body: Record<string, unknown>) => request<{ result: unknown }>('/functions/v1/access-admin', { token: s.token, body });

/** The two requests the shared state loader needs, sent through the harness path with this session. */
export const transport = (s: Session): Transport => ({
  rest: (path, body) => request(`/rest/v1/${path}`, { token: s.token, body }),
  admin: async (body) => (await adminAction(s, body)) as unknown,
});

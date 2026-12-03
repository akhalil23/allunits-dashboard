// The gateway's two requests to the backend, sent with the signed-in person's session. The server decides
// and records every administration action; nothing here grants anything by itself.
import { supabase } from '@/integrations/supabase/client';
import type { Transport } from '@/hub/load-state';

export class Refused extends Error { constructor(public status: number, public code: string | null) { super(code ?? `refused (${status})`); } }

const ROOT = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

async function send<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Refused(401, 'not_signed_in');
  const r = await fetch(`${ROOT}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { throw new Refused(r.status, null); }
  if (!r.ok) throw new Refused(r.status, (json as { code?: string } | null)?.code ?? null);
  return json as T;
}

export const adminAction = (body: Record<string, unknown>) => send<{ result: unknown }>('/functions/v1/access-admin', body);
export const transport: Transport = {
  rest: (path, body) => send(`/rest/v1/${path}`, body),
  admin: (body) => adminAction(body),
};

import { supabase } from '@/integrations/supabase/client';

export type SignInResult = 'ok' | 'invalid' | 'throttled' | 'unavailable';

/**
 * Signs in with a username and password through the backend sign-in step. The browser
 * never learns the sign-in address behind a username, and an unknown username gives
 * the same answer as a wrong password.
 */
export async function signInWithUsername(username: string, password: string): Promise<SignInResult> {
  const { data, error } = await supabase.functions.invoke('sign-in', {
    body: { username: username.trim().toLowerCase(), password },
  });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 429) return 'throttled';
    if (status === 401 || status === 400) return 'invalid';
    return 'unavailable';
  }
  if (!data?.access_token || !data?.refresh_token) return 'invalid';
  const { error: sessionError } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });
  return sessionError ? 'unavailable' : 'ok';
}

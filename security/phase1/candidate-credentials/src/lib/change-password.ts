import { supabase } from '@/integrations/supabase/client';

export type ChangePasswordResult = { ok: true } | { ok: false; message: string; problems?: string[] };

/** Sends the change to the backend, which checks the current password and every rule. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<ChangePasswordResult> {
  const { data, error } = await supabase.functions.invoke('change-password', {
    body: { current_password: currentPassword, new_password: newPassword },
  });
  let payload: any = data;
  if (error) {
    try { payload = await (error as any).context?.json?.(); } catch { payload = null; }
    return { ok: false, message: payload?.error ?? 'The password could not be changed. Please try again.', problems: payload?.problems };
  }
  if (payload?.success === true) return { ok: true };
  return { ok: false, message: payload?.error ?? 'The password could not be changed. Please try again.', problems: payload?.problems };
}

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export interface CredentialState { mustChangePassword: boolean; temporaryExpiresAt: string | null }

/**
 * Whether the signed-in account must set a new password. This only decides which screen is
 * shown: the backend refuses every data request of such an account whatever the app displays.
 * A failed lookup throws, so the page guard shows nothing protected.
 */
export async function fetchCredentialState(userId: string): Promise<CredentialState> {
  // account_credentials is added by the credential safeguard database script; the generated
  // types gain it when that script is deployed.
  const { data, error } = await (supabase as any)
    .from('account_credentials')
    .select('must_change_password, temporary_expires_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error('Your account status could not be verified.');
  return {
    mustChangePassword: data?.must_change_password === true,
    temporaryExpiresAt: (data?.temporary_expires_at as string | null) ?? null,
  };
}

export function useCredentialState() {
  const { user } = useAuth();
  return useQuery<CredentialState>({
    queryKey: ['credential-state', user?.id],
    queryFn: () => fetchCredentialState(user!.id),
    enabled: !!user?.id,
    staleTime: 0,
    retry: 1,
  });
}

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { parseEntitlements, type Entitlements } from '@/lib/entitlements';

/**
 * Reads what the signed-in person holds from the server. Nothing is assumed: an answer that cannot be
 * read gives null (no access) and a failed lookup is an error, never a default.
 */
export async function fetchEntitlements(): Promise<Entitlements | null> {
  // The function exists once the access scripts are applied; the generated types do not list it before that.
  const { data, error } = await (supabase.rpc as unknown as (fn: string) => Promise<{ data: unknown; error: unknown }>)('access_my_entitlements');
  if (error) throw new Error('Your access could not be verified.');
  return parseEntitlements(data);
}

export function useEntitlements() {
  const { user } = useAuth();
  return useQuery<Entitlements | null>({
    queryKey: ['entitlements', user?.id],
    queryFn: fetchEntitlements,
    enabled: !!user,
    // Menus follow a change of grants quickly; the server refuses at once in any case.
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}

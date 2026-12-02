import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export type AppRole = 'admin' | 'unit_user' | 'university_viewer' | 'pillar_champion' | 'board_member' | 'healthcare_admin' | 'healthcare_executive' | 'healthcare_viewer';

export const KNOWN_ROLES: readonly AppRole[] = [
  'admin', 'unit_user', 'university_viewer', 'pillar_champion', 'board_member',
  'healthcare_admin', 'healthcare_executive', 'healthcare_viewer',
];

export interface UserRole {
  role: AppRole;
  unitId: string | null;
  isActive: boolean;
}

/**
 * Reads the signed-in person's role. Nothing is assumed: a missing or unrecognised
 * role gives null (no access), a failed lookup throws, and an account counts as
 * active only when the backend says so.
 */
export async function fetchUserRole(userId: string): Promise<UserRole | null> {
  const [roleRes, unitRes, activeRes] = await Promise.all([
    supabase.rpc('get_user_role', { _user_id: userId }),
    supabase.rpc('get_user_unit', { _user_id: userId }),
    supabase.rpc('get_user_is_active', { _user_id: userId }),
  ]);
  if (roleRes.error || unitRes.error || activeRes.error) {
    throw new Error('Your access could not be verified.');
  }
  const role = roleRes.data as string | null;
  if (!role || !KNOWN_ROLES.includes(role as AppRole)) return null;

  return {
    role: role as AppRole,
    unitId: (unitRes.data as string | null) ?? null,
    isActive: activeRes.data === true,
  };
}

export function useUserRole() {
  const { user } = useAuth();

  return useQuery<UserRole | null>({
    queryKey: ['user-role', user?.id],
    queryFn: () => fetchUserRole(user!.id),
    enabled: !!user?.id,
    staleTime: 0,
    retry: 1,
  });
}

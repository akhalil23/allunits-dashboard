import { Navigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/use-user-role';
import { useCredentialState } from '@/hooks/use-credential-state';
import { decideAccess } from '@/lib/route-access';
import { Loader2 } from 'lucide-react';

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, logout } = useAuth();
  const { unitCode } = useParams<{ unitCode: string }>();
  const location = useLocation();
  const { data: userRole, isLoading: roleLoading } = useUserRole();
  const { data: credential, isLoading: credentialLoading, isError: credentialError } = useCredentialState();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  if (roleLoading || credentialLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  // An account holding a temporary password sees only the set-password screen. The backend
  // refuses its data requests in any case; this keeps the person from landing on empty pages.
  if (credential?.mustChangePassword) return <Navigate to="/set-password" replace />;

  // Deny by default: no role, an unrecognised role or a failed role or account lookup opens nothing.
  if (credentialError || !credential) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-2">
          <p className="text-sm text-foreground font-medium">Your account status could not be verified</p>
          <button type="button" onClick={() => logout()} className="text-xs text-primary underline">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const decision = decideAccess(userRole, location.pathname, unitCode);

  if (decision.type === 'denied') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-2">
          <p className="text-sm text-foreground font-medium">Access not configured</p>
          <p className="text-xs text-muted-foreground">Please contact an administrator to assign your role.</p>
          <button type="button" onClick={() => logout()} className="text-xs text-primary underline">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (decision.type === 'signOut') {
    logout();
    return <Navigate to="/login" replace />;
  }

  if (decision.type === 'redirect') return <Navigate to={decision.to} replace />;

  return <>{children}</>;
}

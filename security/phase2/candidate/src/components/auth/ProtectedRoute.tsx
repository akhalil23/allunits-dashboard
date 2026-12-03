import { Link, Navigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useEntitlements } from '@/hooks/use-entitlements';
import { useCredentialState } from '@/hooks/use-credential-state';
import { decideAccess, hasSeveralDestinations, HUB } from '@/lib/route-access';
import AccessNotice from '@/components/auth/AccessNotice';
import { LayoutGrid, Loader2 } from 'lucide-react';

const Waiting = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <Loader2 className="w-8 h-8 animate-spin text-primary" />
  </div>
);

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, logout } = useAuth();
  const { unitCode } = useParams<{ unitCode: string }>();
  const location = useLocation();
  const { data: entitlements, isLoading: entitlementsLoading, isError: entitlementsError } = useEntitlements();
  const { data: credential, isLoading: credentialLoading, isError: credentialError } = useCredentialState();

  if (authLoading) return <Waiting />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (entitlementsLoading || credentialLoading) return <Waiting />;

  // An account holding a temporary password sees only the set-password screen. The backend
  // refuses its data requests in any case; this keeps the person from landing on empty pages.
  if (credential?.mustChangePassword) return <Navigate to="/set-password" replace />;

  // Deny by default: a failed account or access lookup opens nothing.
  if (credentialError || !credential || entitlementsError || entitlements === undefined) {
    return <AccessNotice kind="unverified" onSignOut={() => logout()} />;
  }

  const decision = decideAccess(entitlements, location.pathname, unitCode);
  if (decision.type === 'notConfigured') return <AccessNotice kind="notConfigured" onSignOut={() => logout()} />;
  if (decision.type === 'suspended') return <AccessNotice kind="suspended" onSignOut={() => logout()} />;
  if (decision.type === 'denied') return <AccessNotice kind="denied" home={decision.home} onSignOut={() => logout()} />;
  if (decision.type === 'redirect') return <Navigate to={decision.to} replace />;

  // Someone with several destinations gets a way back to the gateway from every dashboard.
  const offerHub = !location.pathname.startsWith(HUB) && hasSeveralDestinations(entitlements);
  return (
    <>
      {children}
      {offerHub && (
        <Link to={HUB} aria-label="SP Hub: all my workspaces" title="SP Hub: all my workspaces"
          className="fixed bottom-3 left-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[hsl(161_100%_16%)] px-3 py-2 text-xs font-medium text-white shadow-lg hover:bg-[hsl(161_100%_20%)] print:hidden">
          <LayoutGrid className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">SP Hub</span>
        </Link>
      )}
    </>
  );
}

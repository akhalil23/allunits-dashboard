import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/use-user-role';
import { Button } from '@/components/ui/button';
import {
  describeAuthReturn, isSsoPilotCode, recallSsoPilotCode, rememberSsoPilotCode, ssoPilotReturnUrl,
  LAU_LOGOUT_URL, SSO_PILOT_DOMAIN, SSO_PILOT_PARAM,
} from '@/lib/sso-pilot';

export type SsoPilotState = 'off' | 'checking' | 'on';

/** 'off' at once when the address carries no pilot code, so the normal sign-in page is untouched. */
export function useSsoPilot(): { state: SsoPilotState; code: string | null } {
  const [params] = useSearchParams();
  // A refused institutional sign-in comes back without the pilot code; the one this tab started with is tried instead.
  const code = params.get(SSO_PILOT_PARAM) ?? (returnedError() ? recallSsoPilotCode() : null);
  const [state, setState] = useState<SsoPilotState>(code ? 'checking' : 'off');
  useEffect(() => {
    let live = true;
    if (!code) { setState('off'); return; }
    setState('checking');
    isSsoPilotCode(code).then((ok) => { if (live) setState(ok ? 'on' : 'off'); }).catch(() => { if (live) setState('off'); });
    return () => { live = false; };
  }, [code]);
  return { state, code };
}

/** Why the institutional sign-in came back without completing, in fixed wording; null when it did not. */
function returnedError(): string | null {
  return describeAuthReturn(window.location.search, window.location.hash);
}

// Set by the confirmation card when its sign-out succeeded, so the entry it returns to can say so.
let signedOutHere = false;

/** On the normal sign-in page: says that an institutional sign-in did not complete when the pilot entry cannot be shown. */
export function SsoReturnNotice() {
  const [error] = useState<string | null>(returnedError);
  if (!error) return null;
  return (
    <p role="alert" data-testid="sso-return-notice" className="mt-6 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2 break-words">
      LAU sign-in did not complete: {error}
    </p>
  );
}

export function SsoPilotButton({ code }: { code: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(returnedError);
  const [signedOut, setSignedOut] = useState(() => signedOutHere);

  const start = async () => {
    setBusy(true);
    setError(null);
    signedOutHere = false;
    setSignedOut(false);
    rememberSsoPilotCode(code);
    const { data, error: err } = await supabase.auth.signInWithSSO({
      domain: SSO_PILOT_DOMAIN,
      options: { redirectTo: ssoPilotReturnUrl(window.location.origin, code) },
    });
    if (err || !data?.url) {
      setBusy(false);
      setError(err?.message || 'The LAU sign-in could not be started.');
      return;
    }
    window.location.assign(data.url);
  };

  return (
    <div className="mt-6 pt-6 border-t border-border space-y-3" data-testid="sso-pilot-entry">
      <p className="text-xs text-muted-foreground text-center">LAU institutional sign-in · restricted pilot</p>
      <Button type="button" variant="outline" className="w-full" onClick={start} disabled={busy}>
        {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ShieldCheck className="w-4 h-4 mr-2" />}
        Sign in with LAU Account
      </Button>
      {signedOut && !error && (
        <p role="status" data-testid="sso-pilot-signed-out" className="text-sm text-foreground bg-muted border border-border rounded-lg px-3 py-2">
          You are signed out of the SP Hub on this device. Your LAU sign-in session is managed by LAU and may still be active.
        </p>
      )}
      {error && (
        <p role="alert" data-testid="sso-pilot-error" className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2 break-words">
          LAU sign-in did not complete: {error}
        </p>
      )}
    </div>
  );
}

/** Shown after a sign-in through the pilot entry: who was authenticated, how, and what access the account holds. */
export function SsoPilotConfirmation() {
  const { user, logout } = useAuth();
  const { data: role, isLoading, isError } = useUserRole();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const provider = (user?.app_metadata?.provider as string | undefined) ?? 'unknown';

  const viaLau = provider.startsWith('sso:');

  // Ends the SP Hub session, confirms this device holds none, and only then hands an institutional user to LAU's logout page.
  const signOut = async () => {
    setSigningOut(true);
    setSignOutError(null);
    signedOutHere = true;
    const stay = (message: string) => {
      signedOutHere = false;
      setSigningOut(false);
      setSignOutError(message);
    };
    let failed = false;
    try {
      const { error } = await supabase.auth.signOut();
      failed = !!error;
    } catch {
      failed = true;
    }
    if (failed) {
      stay('Sign-out could not be completed, so you are still signed in on this device. Check your connection and try again.');
      return;
    }
    let cleared = false;
    try {
      const { data, error } = await supabase.auth.getSession();
      cleared = !error && !data?.session;
    } catch {
      cleared = false;
    }
    if (!cleared) {
      stay('The SP Hub could not confirm that your session on this device was cleared, so you were not sent to the LAU logout page. Try again.');
      return;
    }
    await logout(); // the application's own sign-out: clears its session state
    if (viaLau) window.location.assign(LAU_LOGOUT_URL);
  };
  const access = isLoading
    ? 'Checking…'
    : isError
      ? 'Could not be verified'
      : role && role.isActive
        ? 'Access assigned'
        : 'No access assigned — no dashboard or data can be opened';

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm bg-card border border-border rounded-2xl shadow-xl p-8 space-y-5" data-testid="sso-pilot-confirmation">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-primary shrink-0" />
          <h1 className="text-lg font-display font-bold text-foreground">Sign-in confirmed</h1>
        </div>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Authenticated identity</dt>
            <dd className="text-foreground font-medium break-all" data-testid="sso-pilot-identity">{user?.email || user?.id || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sign-in method</dt>
            <dd className="text-foreground" data-testid="sso-pilot-method">{viaLau ? 'LAU institutional account (SAML)' : 'SP Hub username and password'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">SP Hub access</dt>
            <dd className="text-foreground" data-testid="sso-pilot-access">{access}</dd>
          </div>
        </dl>
        <div className="flex flex-col gap-2">
          {role && role.isActive && (
            <Button asChild className="w-full"><Link to="/">Continue to SP Hub</Link></Button>
          )}
          <Button type="button" variant="outline" className="w-full" onClick={signOut} disabled={signingOut} data-testid="sso-pilot-sign-out">
            {signingOut ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <LogOut className="w-4 h-4 mr-2" />}
            {signingOut ? 'Signing out…' : 'Sign out'}
          </Button>
          {signOutError && (
            <p role="alert" data-testid="sso-pilot-sign-out-error" className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
              {signOutError}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {viaLau
              ? 'Signs you out of the SP Hub on this device, then takes you to the LAU logout page to end your LAU sign-in session.'
              : 'Signs you out of the SP Hub on this device.'}
          </p>
        </div>
      </div>
    </div>
  );
}

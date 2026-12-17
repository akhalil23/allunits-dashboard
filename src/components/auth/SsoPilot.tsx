import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/use-user-role';
import { Button } from '@/components/ui/button';
import { isSsoPilotCode, ssoPilotReturnUrl, SSO_PILOT_DOMAIN, SSO_PILOT_PARAM } from '@/lib/sso-pilot';

export type SsoPilotState = 'off' | 'checking' | 'on';

/** 'off' at once when the address carries no pilot code, so the normal sign-in page is untouched. */
export function useSsoPilot(): { state: SsoPilotState; code: string | null } {
  const [params] = useSearchParams();
  const code = params.get(SSO_PILOT_PARAM);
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

/** What the identity service sent back when the institutional sign-in did not complete. */
function returnedError(): string | null {
  const read = (s: string) => {
    const p = new URLSearchParams(s.replace(/^[#?]/, ''));
    return p.get('error_description') || p.get('error');
  };
  return read(window.location.hash) || read(window.location.search);
}

export function SsoPilotButton({ code }: { code: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(returnedError);

  const start = async () => {
    setBusy(true);
    setError(null);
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
      {error && (
        <p role="alert" className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2 break-words">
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
  const provider = (user?.app_metadata?.provider as string | undefined) ?? 'unknown';
  const viaLau = provider.startsWith('sso:');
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
          <Button type="button" variant="outline" className="w-full" onClick={() => logout()}>Sign out</Button>
        </div>
      </div>
    </div>
  );
}

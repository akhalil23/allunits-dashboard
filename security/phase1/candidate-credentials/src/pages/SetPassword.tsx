import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useCredentialState } from '@/hooks/use-credential-state';
import { passwordRules } from '@/lib/password-policy';
import { changePassword } from '@/lib/change-password';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, ShieldCheck } from 'lucide-react';

/**
 * Shown instead of every dashboard while an account holds a temporary password.
 * It cannot be dismissed; the only other action is signing out.
 */
export default function SetPassword() {
  const { isAuthenticated, isLoading, logout } = useAuth();
  const { data: state, isLoading: stateLoading, isError } = useCredentialState();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  if (isLoading || (isAuthenticated && stateLoading)) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!done && !isError && state && !state.mustChangePassword) return <Navigate to="/" replace />;

  const expired = !!state?.temporaryExpiresAt && new Date(state.temporaryExpiresAt).getTime() <= Date.now();
  const rules = passwordRules(next, { current });
  const allOk = rules.every((r) => r.ok) && next === confirm && current.length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!allOk || busy) return;
    setBusy(true); setError('');
    const result = await changePassword(current, next);
    setBusy(false);
    if (result.ok === false) { setError(result.problems?.length ? `${result.message}: ${result.problems.join(', ')}` : result.message); return; }
    // Every earlier session, this one included, ends with the change: sign in again with the new password.
    setDone(true);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 space-y-5">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-lg font-semibold text-foreground"><ShieldCheck className="w-5 h-5 text-primary" />Set your password</h1>
          <p className="text-sm text-muted-foreground">
            Your account was given a temporary password. Choose a private password to continue. You will then sign in again with it.
          </p>
        </div>
        {expired ? (
          <p role="alert" className="text-sm text-destructive">This temporary password has expired. Please ask the SP Office for a new one.</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="sp-current">Temporary password</Label>
              <Input id="sp-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-new">New password</Label>
              <Input id="sp-new" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-confirm">Confirm new password</Label>
              <Input id="sp-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
            </div>
            <ul className="text-xs space-y-1 rounded-md bg-muted/40 p-3 border border-border/50">
              {rules.map((r) => (
                <li key={r.label} className={r.ok ? 'text-primary' : 'text-muted-foreground'}>{r.ok ? '✓' : '•'} {r.label}</li>
              ))}
              <li className={next.length > 0 && next === confirm ? 'text-primary' : 'text-muted-foreground'}>{next.length > 0 && next === confirm ? '✓' : '•'} Both entries match</li>
            </ul>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={!allOk || busy}>
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Set password
            </Button>
          </form>
        )}
        <button type="button" onClick={() => logout()} className="text-xs text-primary underline">Sign out</button>
      </div>
    </div>
  );
}

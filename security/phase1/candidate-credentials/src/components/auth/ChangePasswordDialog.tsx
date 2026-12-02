/**
 * ChangePasswordDialog — Lightweight, secure password change flow for Board Members.
 * The backend checks the current password and every rule, replaces the password and ends
 * every earlier session; the person then signs in again.
 */

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { passwordRules } from '@/lib/password-policy';
import { changePassword } from '@/lib/change-password';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ShieldCheck, Eye, EyeOff } from 'lucide-react';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export default function ChangePasswordDialog({ open, onOpenChange }: Props) {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const reset = () => { setCurrent(''); setNext(''); setConfirm(''); setShow(false); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (next !== confirm) {
      toast({ title: 'Passwords do not match', variant: 'destructive' });
      return;
    }
    const problems = passwordRules(next, { current }).filter((r) => !r.ok);
    if (problems.length > 0) {
      toast({ title: 'Password too weak', description: problems[0].label, variant: 'destructive' });
      return;
    }

    setBusy(true);
    try {
      const result = await changePassword(current, next);
      if (result.ok === false) {
        toast({ title: 'Could not update password', description: result.problems?.[0] ?? result.message, variant: 'destructive' });
        return;
      }
      toast({ title: 'Password updated', description: 'Please sign in again with your new password.' });
      reset();
      onOpenChange(false);
      await logout();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!busy) { onOpenChange(v); if (!v) reset(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
            Change Password
          </DialogTitle>
          <DialogDescription>
            Set a private password only you will know. We never display existing passwords.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cur">Current password</Label>
            <Input id="cur" type={show ? 'text' : 'password'} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new">New password</Label>
            <div className="relative">
              <Input id="new" type={show ? 'text' : 'password'} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conf">Confirm new password</Label>
            <Input id="conf" type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
          </div>

          <ul className="text-xs space-y-1 rounded-md bg-muted/40 p-3 border border-border/50">
            {passwordRules(next, { current }).map((r) => (
              <li key={r.label} className={r.ok ? 'text-primary' : 'text-muted-foreground'}>
                {r.ok ? '✓' : '•'} {r.label}
              </li>
            ))}
          </ul>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Update password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

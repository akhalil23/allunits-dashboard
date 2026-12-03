import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Ban, KeyRound, ShieldQuestion, UserX } from 'lucide-react';
import lauLogo from '@/assets/lau-logo-white.png';

const KIND = {
  notConfigured: { icon: KeyRound, title: 'Access not configured', text: 'Your account is active, but no access has been given to it yet. The Strategic Planning Office or the administrator of your workspace can grant it.' },
  denied: { icon: Ban, title: 'You do not have access to this page', text: 'This page is outside the access given to your account. Nothing on it was loaded.' },
  suspended: { icon: UserX, title: 'This account is suspended', text: 'A suspended account opens nothing. Please contact the Strategic Planning Office if you believe this is a mistake.' },
  unverified: { icon: ShieldQuestion, title: 'Your access could not be verified', text: 'The Hub could not confirm what your account may open, so nothing is shown. Please try again in a moment.' },
} as const;

/** A clear, branded explanation in place of a page the person cannot open. Never renders protected content. */
export default function AccessNotice({ kind, home, onSignOut, children }: { kind: keyof typeof KIND; home?: string; onSignOut: () => void; children?: ReactNode }) {
  const k = KIND[kind];
  return (
    <div className="dark min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border" style={{ background: 'linear-gradient(120deg, hsl(161 100% 14%), hsl(161 100% 20%) 55%, hsl(174 40% 22%))' }}>
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <img src={lauLogo} alt="Lebanese American University" className="h-8 w-auto" />
          <p className="border-l border-white/25 pl-3 font-semibold text-white leading-tight">SP Hub</p>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-4">
        <section role="alert" aria-label={k.title} className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 text-center">
          <k.icon className="w-8 h-8 mx-auto text-muted-foreground" aria-hidden />
          <h1 className="text-lg font-semibold mt-4">{k.title}</h1>
          <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{k.text}</p>
          {children}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {kind === 'denied' && home && (
              <Link to={home} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:bg-primary/90">
                Go to my pages <ArrowRight className="w-4 h-4" />
              </Link>
            )}
            {kind === 'unverified' && (
              <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:bg-primary/90">Try again</button>
            )}
            <button type="button" onClick={onSignOut} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-muted/40">Sign out</button>
          </div>
        </section>
      </main>
    </div>
  );
}

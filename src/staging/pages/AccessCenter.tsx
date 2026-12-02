import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, Check, ClipboardCheck, History, Plus, ShieldAlert, Undo2, UserCheck, UserX, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { CAPABILITIES, GRANTABLE_SCOPES, ROLE, ROLES, WORKSPACE_LABEL, type ScopeType, type Workspace } from '../catalogue';
import { can, decidePending, grant, reviewClose, reviewDecide, reviewOpen, revoke, setSuspended, type Grant } from '../engine';
import { useStaging } from '../store';
import { PEOPLE, personName } from '../synthetic';

const SCOPE_NAME: Record<ScopeType, string> = { all: 'Whole workspace', unit: 'One unit', pillar: 'One pillar', hc_goal: 'One Healthcare goal' };
const scopeText = (g: { scopeType: ScopeType; scopeId: string | null }) => (g.scopeType === 'all' ? 'Whole workspace' : `${g.scopeType === 'unit' ? 'Unit' : g.scopeType === 'pillar' ? 'Pillar' : 'Goal'} ${g.scopeId}`);
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const isOpen = (g: Grant) => g.revokedAt === null && (g.validUntil === null || g.validUntil > Date.now());

type Ask = { title: string; description: string; confirm: string; run: (reason: string) => void } | null;

function ReasonDialog({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <Dialog open={!!ask} onOpenChange={(o) => { if (!o) { setReason(''); onClose(); } }}>
      <DialogContent className="dark text-foreground max-w-md">
        <DialogHeader><DialogTitle>{ask?.title}</DialogTitle><DialogDescription>{ask?.description}</DialogDescription></DialogHeader>
        <div className="space-y-1.5"><Label htmlFor="reason">Reason (kept in the audit history)</Label>
          <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} /></div>
        <DialogFooter><Button variant="outline" onClick={() => { setReason(''); onClose(); }}>Cancel</Button>
          <Button onClick={() => { ask?.run(reason); setReason(''); onClose(); }}>{ask?.confirm}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GrantDialog({ workspace, target, onClose }: { workspace: Workspace; target: string | null; onClose: () => void }) {
  const { state, me, act } = useStaging();
  const roles = ROLES.filter((r) => r.workspace === workspace);
  const [role, setRole] = useState(roles[0].code);
  const [scopeType, setScopeType] = useState<ScopeType>(roles[0].scopeTypes[0]);
  const [scopeId, setScopeId] = useState('');
  const [until, setUntil] = useState('');
  const [reason, setReason] = useState('');
  const pickRole = (code: string) => { setRole(code); setScopeType(ROLE[code].scopeTypes[0]); setScopeId(''); };
  const options = scopeType === 'unit' ? state.units : scopeType === 'pillar' ? ['PI', 'PII', 'PIII', 'PIV', 'PV'] : state.hcGoals;
  const submit = () => {
    const ok = act(`Access granted to ${personName(target)}`, (s) => grant(s, me, target!, role, scopeType, scopeType === 'all' ? null : scopeId, until ? new Date(`${until}T23:59:59`).getTime() : null, reason));
    if (ok) { setReason(''); setUntil(''); onClose(); }
  };
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="dark text-foreground max-w-md">
        <DialogHeader><DialogTitle>Grant {WORKSPACE_LABEL[workspace]} access</DialogTitle><DialogDescription>To {personName(target)}. The grant takes effect at once and is recorded.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Role</Label>
            <Select value={role} onValueChange={pickRole}><SelectTrigger aria-label="Role"><SelectValue /></SelectTrigger>
              <SelectContent>{roles.map((r) => <SelectItem key={r.code} value={r.code}>{r.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Restricted to</Label>
            <Select value={scopeType} onValueChange={(v) => { setScopeType(v as ScopeType); setScopeId(''); }}><SelectTrigger aria-label="Restricted to"><SelectValue /></SelectTrigger>
              <SelectContent>{ROLE[role].scopeTypes.map((t) => <SelectItem key={t} value={t}>{SCOPE_NAME[t]}{!GRANTABLE_SCOPES[t] && ' — not available yet'}</SelectItem>)}</SelectContent></Select></div>
          {scopeType !== 'all' && (
            <div className="space-y-1.5"><Label>{SCOPE_NAME[scopeType].replace('One ', '')}</Label>
              <Select value={scopeId} onValueChange={setScopeId}><SelectTrigger aria-label="Scope"><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select></div>
          )}
          <div className="space-y-1.5"><Label htmlFor="until">End date (optional)</Label><Input id="until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="grant-reason">Reason</Label><Textarea id="grant-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit}>Grant access</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AccessCenter() {
  const { state, me, act, update } = useStaging();
  const [params, setParams] = useSearchParams();
  const mine = (['platform', 'university', 'healthcare'] as const).filter((w) => can(state, me, `${w}.grants.manage`));
  const [ask, setAsk] = useState<Ask>(null);
  const [granting, setGranting] = useState<string | null>(null);
  const [reviewTitle, setReviewTitle] = useState('');
  if (mine.length === 0) {
    return <div className="rounded-2xl border border-dashed border-border p-8 text-center"><ShieldAlert className="w-6 h-6 mx-auto text-muted-foreground" />
      <p className="font-display font-semibold mt-3">Access management is for workspace administrators</p>
      <p className="text-sm text-muted-foreground mt-1">This account administers no workspace, so nothing is listed here.</p></div>;
  }
  const ws = (mine as readonly string[]).includes(params.get('workspace') ?? '') ? (params.get('workspace') as Workspace) : mine[0];
  const setWs = (w: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('workspace', w); return n; }, { replace: true });
  const wsGrants = state.grants.filter((g) => ROLE[g.role].workspace === ws);
  const isPlatformAdmin = can(state, me, 'platform.accounts.manage');
  const audit = can(state, me, `${ws}.audit.read`) ? state.audit.filter((a) => a.workspace === ws).slice().reverse() : [];
  const reviews = state.reviews.filter((r) => r.workspace === ws).slice().reverse();
  const pending = ws === 'platform' ? state.pending.filter((p) => !p.decision) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Access Management Center</p>
          <h1 className="font-display text-2xl font-semibold mt-1">{WORKSPACE_LABEL[ws]} workspace</h1>
          <p className="text-sm text-muted-foreground mt-1">Who holds which role, for what, until when — and every change that was made.</p>
        </div>
        {mine.length > 1 && (
          <div className="flex rounded-lg border border-border p-0.5 bg-card" role="tablist" aria-label="Workspace">
            {mine.map((w) => <button key={w} role="tab" aria-selected={w === ws} onClick={() => setWs(w)} className={`px-3 py-1.5 text-xs rounded-md transition-colors ${w === ws ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{WORKSPACE_LABEL[w]}</button>)}
          </div>
        )}
      </div>

      <Tabs defaultValue="people">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="people">People</TabsTrigger><TabsTrigger value="roles">Roles</TabsTrigger>
          <TabsTrigger value="reviews">Reviews</TabsTrigger><TabsTrigger value="audit">History</TabsTrigger><TabsTrigger value="rules">Rules</TabsTrigger>
        </TabsList>

        <TabsContent value="people" className="space-y-3 mt-4">
          {pending.map((p) => (
            <div key={p.id} className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-wrap items-center gap-3 text-sm">
              <span className="flex-1 min-w-[200px]">Platform administrator requested for <b>{personName(p.userId)}</b> by {personName(p.requestedBy)} — needs a second Platform administrator.</span>
              <Button size="sm" onClick={() => act('Request approved', (s) => decidePending(s, me, p.id, true))}>Approve</Button>
              <Button size="sm" variant="outline" onClick={() => act('Request rejected', (s) => decidePending(s, me, p.id, false))}>Reject</Button>
            </div>
          ))}
          <ul className="space-y-2.5">
            {PEOPLE.map((p) => {
              const gs = wsGrants.filter((g) => g.userId === p.id && isOpen(g));
              const suspended = state.suspended.includes(p.id);
              return (
                <li key={p.id} className="rounded-xl border border-border bg-card p-3.5" aria-label={p.name}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="font-medium text-sm flex items-center gap-2">{p.name}{suspended && <Badge variant="destructive" className="text-[10px]">Suspended</Badge>}{p.id === me && <Badge variant="outline" className="text-[10px]">You</Badge>}</p>
                      <p className="text-xs text-muted-foreground truncate">{p.title}</p>
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setGranting(p.id)}><Plus className="w-3.5 h-3.5" />Grant</Button>
                      {isPlatformAdmin && ws === 'platform' && (
                        <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setAsk({ title: suspended ? `Reactivate ${p.name}` : `Suspend ${p.name}`, description: suspended ? 'The account regains exactly the grants it still holds.' : 'The account loses all access at once. Its grants are kept, not deleted.', confirm: suspended ? 'Reactivate' : 'Suspend', run: (reason) => act(suspended ? 'Account reactivated' : 'Account suspended', (s) => setSuspended(s, me, p.id, !suspended, reason)) })}>
                          {suspended ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}{suspended ? 'Reactivate' : 'Suspend'}
                        </Button>
                      )}
                    </div>
                  </div>
                  {gs.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {gs.map((g) => (
                        <span key={g.id} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background/50 pl-2.5 pr-1 py-1 text-xs">
                          <span><b className="font-medium">{ROLE[g.role].name}</b> · {scopeText(g)}{g.validUntil && <span className="text-amber-200"> · until {day(g.validUntil)}</span>}</span>
                          <button aria-label={`Revoke ${ROLE[g.role].name} from ${p.name}`} className="p-1 rounded hover:bg-destructive/30 text-muted-foreground hover:text-foreground" onClick={() => setAsk({ title: `Revoke ${ROLE[g.role].name}`, description: `${p.name} loses this access on their next request.`, confirm: 'Revoke', run: (reason) => act('Access revoked', (s) => revoke(s, me, g.id, reason)) })}><X className="w-3.5 h-3.5" /></button>
                        </span>
                      ))}
                    </div>
                  ) : <p className="mt-2.5 text-xs text-muted-foreground">No {WORKSPACE_LABEL[ws]} access</p>}
                </li>
              );
            })}
          </ul>
        </TabsContent>

        <TabsContent value="roles" className="mt-4">
          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b border-border text-left">
                <th className="p-2.5 font-medium sticky left-0 bg-card min-w-[190px]">Capability</th>
                {ROLES.filter((r) => r.workspace === ws).map((r) => <th key={r.code} className="p-2.5 font-medium text-center min-w-[92px]">{r.name.replace(`${WORKSPACE_LABEL[ws]} `, '')}</th>)}
              </tr></thead>
              <tbody>{CAPABILITIES.filter((c) => c.workspace === ws).map((c) => (
                <tr key={c.code} className="border-b border-border/60 last:border-0">
                  <td className="p-2.5 sticky left-0 bg-card"><p>{c.description}</p><p className="text-[10px] text-muted-foreground font-mono">{c.code}{c.allOnly ? ' · whole workspace only' : ''}</p></td>
                  {ROLES.filter((r) => r.workspace === ws).map((r) => <td key={r.code} className="p-2.5 text-center">{r.capabilities.includes(c.code) ? <Check className="w-4 h-4 text-primary inline" aria-label="allowed" /> : <span className="text-muted-foreground/50">—</span>}</td>)}
                </tr>))}</tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3">Role bundles reproduce today's permissions. They are part of the release and cannot be edited from this screen.</p>
        </TabsContent>

        <TabsContent value="reviews" className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Review title" placeholder="Review title, e.g. Spring 2027 review" value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} className="max-w-xs h-9" />
            <Button size="sm" className="h-9 gap-1.5" onClick={() => { if (act('Access review opened', (s) => reviewOpen(s, me, ws, reviewTitle))) setReviewTitle(''); }}><ClipboardCheck className="w-4 h-4" />Open a review</Button>
          </div>
          {reviews.length === 0 && <p className="text-sm text-muted-foreground">No review yet. A review lists every open grant of this workspace so each can be confirmed or removed.</p>}
          {reviews.map((rv) => (
            <section key={rv.id} className="rounded-xl border border-border bg-card" aria-label={rv.title}>
              <header className="px-4 py-3 border-b border-border flex flex-wrap items-center gap-2">
                <h3 className="font-medium text-sm flex-1">{rv.title}</h3>
                <Badge variant={rv.closedAt ? 'secondary' : 'default'}>{rv.closedAt ? 'Closed' : `${rv.items.filter((i) => i.decision).length} of ${rv.items.length} decided`}</Badge>
                {!rv.closedAt && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => act('Review closed', (s) => reviewClose(s, me, rv.id))}>Close review</Button>}
              </header>
              <ul className="divide-y divide-border/60">
                {rv.items.map((i) => { const g = state.grants.find((x) => x.id === i.grantId)!; return (
                  <li key={i.grantId} className="px-4 py-2.5 flex flex-wrap items-center gap-2 text-sm">
                    <span className="flex-1 basis-56 min-w-0"><b className="font-medium">{personName(g.userId)}</b> <span className="text-muted-foreground">· {ROLE[g.role].name} · {scopeText(g)}</span></span>
                    {i.decision ? <Badge variant="outline" className={i.decision === 'keep' ? 'border-primary/50' : 'border-destructive/60'}>{i.decision === 'keep' ? 'Kept' : 'Revoked'} by {personName(i.decidedBy)}</Badge> : !rv.closedAt && (<>
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1" aria-label={`Keep ${personName(g.userId)}`} onClick={() => act('Kept', (s) => reviewDecide(s, me, rv.id, i.grantId, 'keep', 'confirmed in review'))}><Check className="w-3.5 h-3.5" />Keep</Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1" aria-label={`Revoke ${personName(g.userId)}`} onClick={() => act('Revoked', (s) => reviewDecide(s, me, rv.id, i.grantId, 'revoke', 'no longer needed'))}><Ban className="w-3.5 h-3.5" />Revoke</Button></>)}
                  </li>); })}
              </ul>
            </section>
          ))}
        </TabsContent>

        <TabsContent value="audit" className="mt-4">
          <div className="rounded-xl border border-border bg-card divide-y divide-border/60">
            {audit.length === 0 && <p className="p-4 text-sm text-muted-foreground">No entries.</p>}
            {audit.map((a) => (
              <div key={a.id} className="px-4 py-2.5 text-sm flex flex-wrap gap-x-3 gap-y-0.5 items-baseline">
                <History className="w-3.5 h-3.5 text-muted-foreground self-center" />
                <span className="font-medium capitalize">{a.action.replace(/_/g, ' ')}</span>
                {a.targetUser && <span>{personName(a.targetUser)}</span>}
                {typeof a.detail.role === 'string' && <span className="text-muted-foreground">{ROLE[a.detail.role]?.name}</span>}
                <span className="text-muted-foreground text-xs ml-auto">by {personName(a.actor)} · {new Date(a.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                {typeof a.detail.reason === 'string' && <p className="basis-full text-xs text-muted-foreground pl-6">“{a.detail.reason}”</p>}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-3">The history accepts new entries only; nothing in it can be edited or removed. Each administrator sees the history of their own workspace.</p>
        </TabsContent>

        <TabsContent value="rules" className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">Release switches. In the live Hub they change only through an approved release, never from a screen; they are adjustable here so the behaviour can be reviewed.</p>
          {[{ k: 'multiGrantEnabled' as const, t: 'Several grants per account', d: 'Off in production until every part of the Hub reads grants. On: one person can hold several units, or University and Healthcare roles.' },
            { k: 'twoPersonPlatformAdmin' as const, t: 'Two-person rule for Platform administrator', d: 'A new Platform administrator needs the approval of a second one. Needs at least two Platform administrators.' }].map((x) => (
            <label key={x.k} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 cursor-pointer">
              <Switch checked={state.settings[x.k]} onCheckedChange={(v) => update((s) => { s.settings[x.k] = v; })} aria-label={x.t} />
              <span><span className="block text-sm font-medium">{x.t}</span><span className="block text-xs text-muted-foreground mt-0.5">{x.d}</span></span>
            </label>
          ))}
          <div className="rounded-xl border border-border bg-card p-4 text-sm"><p className="font-medium flex items-center gap-2"><Undo2 className="w-4 h-4" />Restrictions not offered yet</p>
            <p className="text-xs text-muted-foreground mt-1">Pillar and Healthcare-goal restrictions are defined but cannot be granted until every screen, file and export enforces them on the server.</p></div>
        </TabsContent>
      </Tabs>
      <ReasonDialog ask={ask} onClose={() => setAsk(null)} />
      <GrantDialog workspace={ws} target={granting} onClose={() => setGranting(null)} key={`${ws}-${granting}`} />
    </div>
  );
}

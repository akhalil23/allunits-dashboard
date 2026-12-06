import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Cpu, Send, RotateCcw, WifiOff, ChevronDown } from 'lucide-react';
import { ADVISOR_CAPABILITIES, ADVISOR_LIMITS, suggestedQuestions } from '@/lib/healthcare/advisor/engine';
import { useHealthcareAdvisor } from '@/hooks/use-healthcare-advisor';
import DataRibbon from './DataRibbon';
import type { HcView } from './use-hc-view';

interface Props { open: boolean; onOpenChange: (v: boolean) => void; view: HcView }

/** Local demonstration Advisor: deterministic answers from the offline dataset. No AI service is called. */
export default function HealthcareAssistant({ open, onOpenChange, view }: Props) {
  const { messages, sendMessage, clearMessages } = useHealthcareAdvisor();
  const [input, setInput] = useState(''); const [showLimits, setShowLimits] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const advisorView = useMemo(() => ({ env: view.env, previous: view.previous, scope: view.scope, model: view.model }), [view.env, view.previous, view.scope, view.model]);
  const prompts = useMemo(() => suggestedQuestions(advisorView), [advisorView]);
  const official = view.env?.dataClass === 'official';
  const hasData = !!view.env && !official;

  useEffect(() => { endRef.current?.scrollIntoView?.({ behavior: 'smooth' }); }, [messages]);

  const submit = (text: string) => { const t = text.trim(); if (!t || !hasData) return; setInput(''); setShowLimits(false); sendMessage(t, advisorView); };
  const contextLabel = [view.env?.period.label, view.scope.goal !== undefined && `Goal ${view.scope.goal}`, view.scope.action && `Action ${view.scope.action}`, view.model === 'step-and-track' ? '156 obligations' : '142 obligations'].filter(Boolean).join(' · ');

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl p-0 flex flex-col bg-background border-l border-border" data-testid="hc-advisor">
        <SheetHeader className="px-5 pt-5 pb-3 border-b border-border shrink-0 text-left">
          <SheetTitle className="flex items-center gap-2 text-foreground"><Cpu className="w-4 h-4 text-emerald-500" />Healthcare Advisor · local demonstration</SheetTitle>
          <SheetDescription className="text-xs">A demonstration alternative to the AI Advisor. It reads figures from the dashboard's own calculations for the quarter and filters on screen. It is not an AI model and calls no external service.</SheetDescription>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <Badge variant="outline" className="border-border text-muted-foreground text-[10px]"><WifiOff className="w-3 h-3 mr-1" />Offline · no AI service</Badge>
            {contextLabel && <Badge variant="outline" className="text-[10px] text-muted-foreground">{contextLabel}</Badge>}
            {messages.length > 0 && <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px] ml-auto" onClick={() => { clearMessages(); setShowLimits(true); }}><RotateCcw className="w-3 h-3 mr-1" />New chat</Button>}
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <DataRibbon env={view.env} compact />
          {!hasData && <p className="text-xs text-muted-foreground">{official ? 'The local demonstration Advisor is disabled for official publications. No official reporting data is sent to an AI service.' : 'The demonstration dataset is not loaded, so the Advisor has nothing to answer from.'}</p>}

          <div className="rounded-lg border border-border/60 bg-card/60">
            <button type="button" onClick={() => setShowLimits((v) => !v)} aria-expanded={showLimits} className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-foreground">What this Advisor can and cannot do<ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${showLimits ? 'rotate-180' : ''}`} /></button>
            {showLimits && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-3 pb-3 text-[11px] leading-snug" data-testid="advisor-limits">
                <div><div className="font-semibold text-emerald-600 dark:text-emerald-400 mb-1">Can answer</div><ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">{ADVISOR_CAPABILITIES.map((c) => <li key={c}>{c}</li>)}</ul></div>
                <div><div className="font-semibold text-amber-600 dark:text-amber-400 mb-1">Cannot do</div><ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">{ADVISOR_LIMITS.map((c) => <li key={c}>{c}</li>)}</ul></div>
              </div>
            )}
          </div>

          {messages.length === 0 && hasData && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Questions it recognises for the current view:</p>
              <div className="flex flex-col gap-1.5">{prompts.map((p) => <button key={p} onClick={() => submit(p)} className="text-left text-xs px-3 py-2 rounded-lg border border-border/70 bg-card/60 hover:bg-card hover:border-emerald-500/40 transition-colors text-foreground">{p}</button>)}</div>
            </div>
          )}

          {!official && messages.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div data-advisor-role={m.role} data-advisor-topic={m.topic} className={m.role === 'user' ? 'max-w-[85%] rounded-lg px-3 py-2 text-xs bg-emerald-500/15 border border-emerald-500/30 text-foreground' : 'max-w-[94%] rounded-lg px-3 py-2 text-xs bg-card/70 border border-amber-500/40 text-foreground'}>
                {m.role === 'assistant' ? <div className="max-w-none text-xs leading-relaxed [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-4 [&_p]:my-1.5 [&_strong]:text-foreground [&_em]:text-muted-foreground [&_li]:my-0.5"><ReactMarkdown>{m.content}</ReactMarkdown></div> : m.content}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <div className="border-t border-border p-3 shrink-0 bg-card/40">
          <div className="flex items-end gap-2">
            <Textarea aria-label="Question for the Advisor" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(input); } }}
              placeholder={hasData ? 'Ask for progress, coverage, blockers, budget, indicators, changes, or a Step code…' : 'Dataset not loaded'} disabled={!hasData} className="min-h-[44px] max-h-32 text-xs resize-none bg-background" />
            <Button size="icon" aria-label="Send" onClick={() => submit(input)} disabled={!hasData || !input.trim()} className="h-10 w-10 shrink-0 bg-emerald-600 hover:bg-emerald-500"><Send className="w-4 h-4" /></Button>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1.5">Answers are computed on this device from synthetic demonstration data. Expected progress, On/Below Target, composite risk and timeliness are disabled.</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

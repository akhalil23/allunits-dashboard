// PROVISIONAL Healthcare published-period interface (contract version 1). Design work only:
// it is exercised with synthetic records, is not connected to the Reporting Studio or to any real data,
// and its fields are not final until the Studio's data model and publication rules are approved.
// It carries values as published; the Hub computes no Healthcare methodology of its own from it.
import type { ScopeType } from './catalogue';

export type FeedStatus = 'Not Started' | 'In Progress' | 'Done' | 'Blocked';
export interface FeedStep {
  code: string; title: string; status: FeedStatus; progressPct: number; riskFlag: 'None' | 'Low' | 'Medium' | 'High';
  kpi?: { label: string; target: number; actual: number; unit: string };
  blocker?: { category: string; details: string; raisedIn: string };
  budget: { year: string; amount: number }[];
}
export interface FeedAction { code: string; title: string; steps: FeedStep[] }
export interface FeedGoal { code: string; title: string; champion: string; actions: FeedAction[] }
export interface PublishedPeriod {
  contractVersion: 1;
  source: 'synthetic' | 'reporting-studio';
  period: { code: string; label: string; status: 'published'; publishedAt: string; version: number };
  goals: FeedGoal[];
}

/** Reasons a payload must be refused. An empty list means it may be shown. Nothing partial is ever shown. */
export function periodProblems(input: unknown): string[] {
  const p = input as PublishedPeriod; const out: string[] = [];
  if (!p || typeof p !== 'object') return ['not an object'];
  if (p.contractVersion !== 1) out.push('unknown contract version');
  if (p.period?.status !== 'published') out.push('period is not published');
  if (!p.period?.code || !/^\d{4}-Q[1-4]$/.test(p.period.code)) out.push('period code is not YYYY-Qn');
  if (!p.period?.publishedAt || Number.isNaN(Date.parse(p.period.publishedAt))) out.push('missing publication time');
  if (!Number.isInteger(p.period?.version) || p.period.version < 1) out.push('missing publication version');
  if (!Array.isArray(p.goals) || p.goals.length === 0) return [...out, 'no goals'];
  const seen = new Set<string>();
  const once = (kind: string, code: string) => { const k = `${kind}:${code}`; if (!code) out.push(`${kind} without a code`); else if (seen.has(k)) out.push(`duplicate ${kind} ${code}`); seen.add(k); };
  for (const g of p.goals) {
    once('goal', g.code);
    if (!Array.isArray(g.actions)) { out.push(`goal ${g.code} has no actions`); continue; }
    for (const a of g.actions) {
      once('action', a.code);
      if (!a.code?.startsWith(`${g.code}.`)) out.push(`action ${a.code} is not under goal ${g.code}`);
      for (const s of a.steps ?? []) {
        once('step', s.code);
        if (!s.code?.startsWith(`${a.code}.`)) out.push(`step ${s.code} is not under action ${a.code}`);
        if (!['Not Started', 'In Progress', 'Done', 'Blocked'].includes(s.status)) out.push(`step ${s.code} has an unknown status`);
        if (!(s.progressPct >= 0 && s.progressPct <= 100)) out.push(`step ${s.code} progress is outside 0–100`);
        if (s.status === 'Blocked' && !s.blocker) out.push(`step ${s.code} is blocked without a blocker`);
        if ((s.budget ?? []).some((b) => !(b.amount >= 0))) out.push(`step ${s.code} has a negative or missing amount`);
      }
    }
  }
  return out;
}

/** The newest valid published period; drafts, invalid payloads and older versions of a period are never offered. */
export function publishedPeriods(all: unknown[]): PublishedPeriod[] {
  const best = new Map<string, PublishedPeriod>();
  for (const x of all) {
    if (periodProblems(x).length) continue;
    const p = x as PublishedPeriod; const cur = best.get(p.period.code);
    if (!cur || p.period.version > cur.period.version) best.set(p.period.code, p);
  }
  return [...best.values()].sort((a, b) => a.period.code.localeCompare(b.period.code));
}

/** What a caller may receive: everything with scope 'all', only the goals in scope otherwise, nothing without a scope. */
export function scopedPeriod(p: PublishedPeriod, held: { scopeType: ScopeType; scopeId: string | null }[]): PublishedPeriod | null {
  if (held.some((h) => h.scopeType === 'all')) return p;
  const goals = new Set(held.filter((h) => h.scopeType === 'hc_goal').map((h) => h.scopeId));
  const kept = p.goals.filter((g) => goals.has(g.code));
  return kept.length ? { ...p, goals: kept } : null;
}

// Presentation counts only (no weighting, no index): how many steps are in each published status.
export function summarize(p: PublishedPeriod) {
  const steps = p.goals.flatMap((g) => g.actions.flatMap((a) => a.steps));
  const count = (s: FeedStatus) => steps.filter((x) => x.status === s).length;
  const byYear = new Map<string, number>();
  for (const s of steps) for (const b of s.budget) byYear.set(b.year, (byYear.get(b.year) ?? 0) + b.amount);
  return {
    goals: p.goals.length, actions: p.goals.reduce((n, g) => n + g.actions.length, 0), steps: steps.length,
    status: { 'Not Started': count('Not Started'), 'In Progress': count('In Progress'), Done: count('Done'), Blocked: count('Blocked') } as Record<FeedStatus, number>,
    blockers: p.goals.flatMap((g) => g.actions.flatMap((a) => a.steps.filter((s) => s.blocker).map((s) => ({ goal: g.code, step: s })))),
    highRisk: steps.filter((s) => s.riskFlag === 'High').length,
    kpis: steps.filter((s) => s.kpi).map((s) => ({ step: s.code, ...s.kpi! })),
    budgetByYear: [...byYear.entries()].map(([year, amount]) => ({ year, amount })).sort((a, b) => a.year.localeCompare(b.year)),
  };
}

// What differs between two published periods, as published: no score, no weighting, only the facts that
// changed. Both periods are first cut down to the caller's goals, so a change in a goal the caller may
// not see is never listed.
export interface PeriodChange { step: string; title: string; goal: string; kind: 'status' | 'blocker raised' | 'blocker cleared' | 'new step' | 'removed step'; from?: string; to?: string }
export function periodChanges(previous: PublishedPeriod, current: PublishedPeriod): PeriodChange[] {
  const flat = (p: PublishedPeriod) => new Map(p.goals.flatMap((g) => g.actions.flatMap((a) => a.steps.map((s) => [s.code, { goal: g.code, s }] as const))));
  const a = flat(previous), b = flat(current), out: PeriodChange[] = [];
  for (const [code, { goal, s }] of b) {
    const old = a.get(code)?.s;
    if (!old) { out.push({ step: code, title: s.title, goal, kind: 'new step', to: s.status }); continue; }
    if (old.status !== s.status) out.push({ step: code, title: s.title, goal, kind: 'status', from: old.status, to: s.status });
    if (!old.blocker && s.blocker) out.push({ step: code, title: s.title, goal, kind: 'blocker raised', to: s.blocker.category });
    if (old.blocker && !s.blocker) out.push({ step: code, title: s.title, goal, kind: 'blocker cleared', from: old.blocker.category });
  }
  for (const [code, { goal, s }] of a) if (!b.has(code)) out.push({ step: code, title: s.title, goal, kind: 'removed step', from: s.status });
  return out;
}

// What happened to everything that was received for publication: shown, replaced by a later version of the
// same period, or refused (with the reasons). It lets the Healthcare administrator see why a period is not
// on the dashboard. It describes payloads only; it never shows the content of a refused or replaced one.
export interface Receipt { code: string; label: string; version: number | null; publishedAt: string | null; state: 'shown' | 'replaced' | 'refused'; reasons: string[] }
export function feedReceipts(all: unknown[]): Receipt[] {
  const shown = new Set(publishedPeriods(all));
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return all.map((x) => {
    const period = ((x ?? {}) as { period?: Record<string, unknown> }).period ?? {};
    const reasons = periodProblems(x);
    return {
      code: text(period.code) || 'unknown', label: text(period.label) || text(period.code) || 'Unreadable payload',
      version: Number.isInteger(period.version) ? (period.version as number) : null, publishedAt: text(period.publishedAt) || null,
      state: reasons.length ? 'refused' as const : shown.has(x as PublishedPeriod) ? 'shown' as const : 'replaced' as const, reasons,
    };
  }).sort((a, b) => a.code.localeCompare(b.code) || (a.version ?? 0) - (b.version ?? 0));
}
/** The valid earlier versions a shown period replaced (newest first). */
export function replacedVersions(all: unknown[], shown: PublishedPeriod): PublishedPeriod['period'][] {
  return all.filter((x) => periodProblems(x).length === 0).map((x) => (x as PublishedPeriod).period)
    .filter((p) => p.code === shown.period.code && p.version < shown.period.version).sort((a, b) => b.version - a.version);
}

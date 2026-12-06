/**
 * Rule-driven synthetic scenario generator (demonstration only).
 * It reads the institutional structure for identifiers and shape only, and writes illustrative reported results.
 * Deterministic: the same structure, rules and date always give the same layer. No institutional text is copied
 * or produced; every wording generated here says it is illustrative.
 */
import type { BlockerCategory, Status } from '../../contract/types';
import type { InstitutionalStructure, InstIndicator } from '../institutional/load';
import type { SynActionUpdate, SynIndicatorResult, SynItemUpdate, SyntheticLayer, SyntheticPublication } from './types';

/** Quota order: Completed, On Track, In Progress, At Risk, Blocked, Deferred, Not Started, not reported. */
const ORDER: (Status | null)[] = ['Completed', 'On Track', 'In Progress', 'At Risk', 'Blocked', 'Deferred', 'Not Started', null];

export interface ScenarioRules {
  name: string; seed: number;
  quarters: [string, string, string];
  /** Status mix of the middle quarter, per Goal code, in ORDER. Scaled to the Goal's leaf obligations. */
  mix: Record<number, number[]>; defaultMix: number[];
  /** Where silent obligations sit in the middle quarter. */
  silent: Record<number, 'largest-action' | 'one-per-track-step'>;
  /** Extra silent obligations in the first quarter, per Goal code (weights), and their total. */
  firstQuarterExtraSilent: Record<number, number>; firstQuarterSubmitted: number;
  /** Obligations still silent in the last quarter. */
  lastQuarterSilent: number;
  blockerCategory: Record<number, BlockerCategory>;
  extraBlockerFlags: number;
  earlyCompletions: Record<number, number>;
  clearedInLastQuarter: number[];
  parentStepUpdates: [number, number, number];
  actionUpdates: [number, number, number]; comprehensive: number; actionsWithoutUpdate: Record<number, number>;
  indicatorResults: [number[], number[], number[]];
  illustrativeTargets: number; executionLines: number;
  /** Share of its illustrative target a measured indicator reaches in each quarter. Targets take these paths in turn, so each quarter mixes met, nearly met and unmet. */
  attainmentPaths: [number, number, number][];
  publishedAt: Record<string, string>; reissue: { publishedAt: string; reason: string };
}

export const DEMO_RULES: ScenarioRules = {
  name: 'Presidential demonstration scenario A (revision 2)', seed: 20261217,
  quarters: ['2026-Q3', '2026-Q4', '2027-Q1'],
  mix: {
    1: [3, 5, 2, 1, 0, 1, 0, 0], 2: [3, 9, 6, 3, 1, 1, 1, 0], 3: [4, 9, 8, 4, 2, 1, 0, 3], 4: [2, 6, 6, 4, 3, 1, 4, 3],
    5: [1, 2, 1, 1, 0, 0, 0, 0], 6: [1, 5, 4, 2, 2, 2, 4, 6], 7: [0, 2, 3, 1, 1, 0, 8, 0],
  },
  defaultMix: [1, 3, 2, 1, 1, 0, 1, 1],
  silent: { 3: 'one-per-track-step', 4: 'largest-action', 6: 'largest-action' },
  firstQuarterExtraSilent: { 7: 8, 6: 6, 4: 4, 3: 3, 2: 3, 5: 1 }, firstQuarterSubmitted: 105,
  lastQuarterSilent: 6,
  blockerCategory: { 2: 'Approval / Governance', 3: 'Technology / Systems', 4: 'Budget / Funding', 6: 'Staffing / Capacity', 7: 'External Dependency' },
  extraBlockerFlags: 5,
  earlyCompletions: { 1: 2 },
  clearedInLastQuarter: [2],
  parentStepUpdates: [6, 9, 11],
  actionUpdates: [14, 18, 19], comprehensive: 6, actionsWithoutUpdate: { 6: 2, 7: 1 },
  indicatorResults: [[52, 30, 8], [70, 28, 9], [78, 26, 9]],
  illustrativeTargets: 20, executionLines: 24,
  attainmentPaths: [[0.9, 1.04, 1.1], [0.72, 0.9, 1.03], [0.5, 0.64, 0.76], [1.02, 1.06, 1.1], [0.7, 0.88, 1.02], [0.46, 0.6, 0.72]],
  publishedAt: { '2026-Q3': '2026-10-12T09:00:00Z', '2026-Q4': '2027-01-11T09:00:00Z', '2027-Q1': '2027-04-12T09:00:00Z' },
  reissue: { publishedAt: '2026-10-26T09:00:00Z', reason: 'Illustrative correction: two progress values and one status revised after verification.' },
};

function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Largest-remainder scaling of a weight list to a whole total. */
export function scale(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0 || total === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (w * total) / sum); const out = raw.map(Math.floor);
  const rest = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (let k = 0, left = total - out.reduce((a, b) => a + b, 0); k < left; k++) out[rest[k % rest.length].i]++;
  return out;
}

interface Leaf { id: string; goal: number; actionId: string; stepId: string; isTrack: boolean }
type St = { status: Status | null; pct: number | null };

export function generateScenario(structure: InstitutionalStructure, generatedAt: string, rules: ScenarioRules = DEMO_RULES): SyntheticLayer {
  const rnd = rngOf(rules.seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const shuffle = <T,>(xs: T[]): T[] => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const [Q1, Q2, Q3] = rules.quarters;

  const leaves: Leaf[] = []; const parents: { id: string; goal: number; trackIds: string[] }[] = [];
  const actions: { id: string; goal: number; leafIds: string[] }[] = [];
  const indicators: { ind: InstIndicator; owner: string; goal: number; level: string }[] = [];
  const fixedLines: { id: string; goal: number; amount: number; year: number }[] = [];
  for (const g of structure.goals) for (const a of g.actions) {
    const act = { id: a.id, goal: g.code, leafIds: [] as string[] }; actions.push(act);
    a.indicators.forEach((ind) => indicators.push({ ind, owner: a.id, goal: g.code, level: 'action' }));
    for (const s of a.steps) {
      s.indicators.forEach((ind) => indicators.push({ ind, owner: s.id, goal: g.code, level: 'step' }));
      const lines = [...s.budget, ...s.tracks.flatMap((t) => t.budget)];
      lines.forEach((b) => { if (b.requirementType === 'fixed_amount' && typeof b.amount === 'number' && b.amount > 0) fixedLines.push({ id: b.id, goal: g.code, amount: b.amount, year: b.planYear }); });
      if (!s.tracks.length) { leaves.push({ id: s.id, goal: g.code, actionId: a.id, stepId: s.id, isTrack: false }); act.leafIds.push(s.id); continue; }
      parents.push({ id: s.id, goal: g.code, trackIds: s.tracks.map((t) => t.id) });
      for (const t of s.tracks) {
        leaves.push({ id: t.id, goal: g.code, actionId: a.id, stepId: s.id, isTrack: true }); act.leafIds.push(t.id);
        t.indicators.forEach((ind) => indicators.push({ ind, owner: t.id, goal: g.code, level: 'track' }));
      }
    }
  }
  const goalCodes = [...new Set(leaves.map((l) => l.goal))];

  // ── Middle quarter: status mix per Goal ─────────────────────────────────────────
  const q2 = new Map<string, St>();
  const pctFor = (s: Status): number | null => {
    switch (s) {
      case 'Not Started': return 0; case 'Completed': return 100; case 'In Progress': return int(25, 85);
      case 'On Track': return rnd() < 0.7 ? int(40, 90) : null; case 'At Risk': return rnd() < 0.6 ? int(20, 60) : null;
      case 'Blocked': return rnd() < 0.5 ? int(10, 50) : null; default: return rnd() < 0.4 ? int(5, 40) : null;
    }
  };
  for (const gc of goalCodes) {
    const mine = leaves.filter((l) => l.goal === gc);
    const quota = scale(rules.mix[gc] ?? rules.defaultMix, mine.length);
    let silent: Leaf[] = [];
    const want = quota[7];
    if (want > 0) {
      if (rules.silent[gc] === 'one-per-track-step') {
        const seen = new Set<string>();
        for (const l of mine) if (l.isTrack && !seen.has(l.stepId) && silent.length < want) { seen.add(l.stepId); silent.push(l); }
      } else {
        const largest = actions.filter((a) => a.goal === gc).sort((a, b) => b.leafIds.length - a.leafIds.length)[0];
        silent = mine.filter((l) => l.actionId === largest.id).slice(-want);
      }
      for (const l of [...mine].reverse()) if (silent.length < want && !silent.includes(l)) silent.push(l);
    }
    const rest = shuffle(mine.filter((l) => !silent.includes(l)));
    let k = 0;
    ORDER.forEach((status, i) => { if (status === null) return; for (let n = 0; n < quota[i]; n++) { const l = rest[k++]; if (l) q2.set(l.id, { status, pct: pctFor(status) }); } });
    silent.forEach((l) => q2.set(l.id, { status: null, pct: null }));
    for (; k < rest.length; k++) q2.set(rest[k].id, { status: 'In Progress', pct: int(25, 85) });
  }

  // ── First quarter: derived backwards ────────────────────────────────────────────
  const q1 = new Map<string, St>();
  const standing = new Set<string>();
  const early = new Map<number, number>();
  const lower = (p: number | null) => (p === null ? null : Math.max(1, p - int(8, 25)));
  for (const l of leaves) {
    const b = q2.get(l.id)!; let status: Status | null; let pct: number | null = null;
    switch (b.status) {
      case null: status = null; break;
      case 'Completed': {
        const n = early.get(l.goal) ?? 0;
        if (n < (rules.earlyCompletions[l.goal] ?? 0)) { early.set(l.goal, n + 1); status = 'Completed'; } else status = rnd() < 0.6 ? 'In Progress' : 'On Track';
        break;
      }
      case 'On Track': status = rnd() < 0.6 ? 'On Track' : 'In Progress'; break;
      case 'In Progress': status = rnd() < 0.7 ? 'In Progress' : 'Not Started'; break;
      case 'At Risk': { const r = rnd(); status = r < 0.35 ? 'At Risk' : r < 0.7 ? 'On Track' : 'In Progress'; break; }
      case 'Blocked': if (rules.clearedInLastQuarter.includes(l.goal) || rnd() < 0.5) { status = 'Blocked'; standing.add(l.id); } else status = 'At Risk'; break;
      case 'Deferred': status = rnd() < 0.5 ? 'In Progress' : 'Not Started'; break;
      default: status = 'Not Started';
    }
    if (status === 'Completed') pct = 100; else if (status === 'Not Started') pct = 0;
    else if (status === 'In Progress') pct = b.status === 'Completed' ? int(60, 90) : lower(b.pct) ?? int(15, 45);
    else if (status !== null) pct = b.pct !== null && rnd() < 0.7 ? lower(b.pct) : null;
    q1.set(l.id, { status, pct });
  }
  {
    const reported = () => leaves.filter((l) => q1.get(l.id)!.status !== null).length;
    const drop = (pool: Leaf[], n: number) => { for (const l of shuffle(pool)) { if (n <= 0 || reported() <= rules.firstQuarterSubmitted) break; if (standing.has(l.id) || q1.get(l.id)!.status === 'Completed') continue; q1.set(l.id, { status: null, pct: null }); n--; } };
    const quiet = (l: Leaf) => q1.get(l.id)!.status !== null;
    const weights = goalCodes.map((gc) => rules.firstQuarterExtraSilent[gc] ?? 0);
    const need = Math.max(0, reported() - rules.firstQuarterSubmitted);
    scale(weights, need).forEach((n, i) => drop(leaves.filter((l) => l.goal === goalCodes[i] && quiet(l)), n));
    drop(leaves.filter(quiet), leaves.length);
  }

  // ── Last quarter: derived forwards ──────────────────────────────────────────────
  const q3 = new Map<string, St>();
  const raise = (p: number | null, lo = 8, hi = 22) => (p === null ? null : Math.min(95, p + int(lo, hi)));
  const stillSilent = new Set(leaves.filter((l) => q2.get(l.id)!.status === null).slice(0, rules.lastQuarterSilent).map((l) => l.id));
  for (const l of leaves) {
    const b = q2.get(l.id)!; let status: Status | null; let pct: number | null = b.pct;
    switch (b.status) {
      case null: status = stillSilent.has(l.id) ? null : rnd() < 0.6 ? 'In Progress' : 'Not Started'; pct = status === 'In Progress' ? int(15, 40) : status ? 0 : null; break;
      case 'Completed': status = 'Completed'; break;
      case 'On Track': status = rnd() < 0.25 ? 'Completed' : 'On Track'; pct = raise(b.pct, 4, 10); break;
      case 'In Progress': if ((b.pct ?? 0) >= 80) status = 'Completed'; else { status = rnd() < 0.25 ? 'On Track' : 'In Progress'; pct = raise(b.pct); } break;
      case 'At Risk': { const r = rnd(); status = r < 0.4 ? 'On Track' : r < 0.8 ? 'At Risk' : 'Blocked'; pct = raise(b.pct, 0, 8); break; }
      case 'Blocked': status = rules.clearedInLastQuarter.includes(l.goal) ? 'On Track' : rnd() < 0.5 ? 'Blocked' : rnd() < 0.5 ? 'In Progress' : 'At Risk'; pct = status === 'In Progress' ? raise(b.pct ?? int(10, 30), 2, 8) : b.pct; break;
      case 'Deferred': status = rnd() < 0.7 ? 'Deferred' : 'In Progress'; pct = status === 'In Progress' ? raise(b.pct ?? int(5, 25), 2, 8) : b.pct; break;
      default: status = rnd() < (l.goal === 7 ? 0.7 : 0.4) ? 'In Progress' : 'Not Started'; pct = status === 'In Progress' ? int(10, 30) : 0;
    }
    if (status === 'Completed') pct = 100;
    q3.set(l.id, { status, pct });
  }

  // ── Blockers ────────────────────────────────────────────────────────────────────
  const cats: BlockerCategory[] = ['Budget / Funding', 'Staffing / Capacity', 'Approval / Governance', 'External Dependency', 'Technology / Systems', 'Other'];
  const perGoal = new Map<number, number>();
  const blockerOf = new Map<string, { category: BlockerCategory; otherLabel: string | null }>();
  const categoryFor = (l: Leaf) => {
    if (!blockerOf.has(l.id)) {
      const n = perGoal.get(l.goal) ?? 0; perGoal.set(l.goal, n + 1);
      const first = rules.blockerCategory[l.goal] ?? 'Other';
      const category = n < 2 ? first : cats[(cats.indexOf(first) + n - 1) % cats.length];
      blockerOf.set(l.id, { category, otherLabel: category === 'Other' ? 'Illustrative dependency' : null });
    }
    return blockerOf.get(l.id)!;
  };
  const flagged2 = new Set<string>();
  {
    const pool = (s: Status) => shuffle(leaves.filter((l) => q2.get(l.id)!.status === s));
    const picks = [...pool('At Risk').slice(0, 3), ...pool('On Track').slice(0, 1), ...pool('In Progress').slice(0, 1)].slice(0, rules.extraBlockerFlags);
    picks.forEach((l) => flagged2.add(l.id));
  }
  const raisedIn = new Map<string, string>();
  const blocker = (l: Leaf, q: string, st: St, prev: St | undefined) => {
    const wanted = st.status === 'Blocked' || (q === Q2 && flagged2.has(l.id)) || (q === Q3 && flagged2.has(l.id) && st.status !== 'Completed' && st.status !== 'On Track');
    if (!wanted) { if (!(prev && prev.status === 'Blocked' && st.status === 'Blocked')) raisedIn.delete(l.id); return null; }
    if (!raisedIn.has(l.id)) raisedIn.set(l.id, q);
    const c = categoryFor(l);
    return { ...c, details: `Illustrative blocker (${c.category}) — synthetic demonstration text.`, raisedInPeriod: raisedIn.get(l.id)! };
  };

  // ── Publications ────────────────────────────────────────────────────────────────
  const quarterEnd = (q: string) => { const [y, n] = q.split('-Q').map(Number); return new Date(Date.UTC(y, n * 3, 0)); };
  const nextQuarter = (q: string) => { const [y, n] = q.split('-Q').map(Number); return n === 4 ? `${y + 1}-Q1` : `${y}-Q${n + 1}`; };
  const stamp = (q: string) => { const d = quarterEnd(q); d.setUTCDate(d.getUTCDate() - int(0, 12)); return d.toISOString().slice(0, 10) + 'T12:00:00Z'; };
  const parentOrder = shuffle(parents); const actionOrder = (() => {
    const skip = new Set<string>();
    for (const [gc, n] of Object.entries(rules.actionsWithoutUpdate)) actions.filter((a) => a.goal === Number(gc)).slice(-n).forEach((a) => skip.add(a.id));
    return [...shuffle(actions.filter((a) => !skip.has(a.id))), ...actions.filter((a) => skip.has(a.id))];
  })();
  const comprehensive = new Set([...actions].sort((a, b) => b.leafIds.length - a.leafIds.length).slice(0, rules.comprehensive).map((a) => a.id));

  const lastPct = new Map<string, number>();
  const states = [q1, q2, q3];
  const reported = rules.quarters.map((q, qi) => {
    const cur = states[qi]; const prev = qi > 0 ? states[qi - 1] : undefined;
    const itemUpdates: Record<string, SynItemUpdate> = {};
    for (const l of leaves) {
      const st = cur.get(l.id)!; const b = blocker(l, q, st, prev?.get(l.id));
      if (st.status === null) continue;
      let pct = st.pct; const before = lastPct.get(l.id);
      if (pct !== null && before !== undefined && pct < before && st.status !== 'Not Started') pct = st.status === 'Completed' ? 100 : before;
      if (pct !== null) lastPct.set(l.id, pct);
      const deferred = st.status === 'Deferred';
      itemUpdates[l.id] = {
        status: st.status, progressPct: pct, blocker: b,
        nextMilestone: deferred ? 'Illustrative return to delivery' : st.status === 'Completed' ? null : rnd() < 0.5 ? 'Illustrative next milestone' : null,
        milestonePeriod: null, submittedAt: stamp(q),
      };
      const u = itemUpdates[l.id]; if (u.nextMilestone) u.milestonePeriod = deferred ? nextQuarter(nextQuarter(q)) : nextQuarter(q);
    }
    // Parent Steps report their own value (direct source); it is never computed from their Tracks here.
    for (const p of parentOrder.slice(0, rules.parentStepUpdates[qi])) {
      const kids = p.trackIds.map((id) => itemUpdates[id]).filter(Boolean);
      const vals = kids.map((k) => k.progressPct).filter((v): v is number => v !== null);
      let pct = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) + int(-6, 6) : int(15, 45);
      pct = Math.max(1, Math.min(95, pct)); const before = lastPct.get(p.id); if (before !== undefined && pct < before) pct = before; lastPct.set(p.id, pct);
      itemUpdates[p.id] = { status: kids.some((k) => k.status === 'Blocked') ? 'At Risk' : 'In Progress', progressPct: pct, blocker: null, nextMilestone: null, milestonePeriod: null, submittedAt: stamp(q) };
    }
    const actionUpdates: Record<string, SynActionUpdate> = {};
    for (const a of actionOrder.slice(0, rules.actionUpdates[qi])) {
      const kids = a.leafIds.map((id) => itemUpdates[id]).filter(Boolean);
      const vals = kids.map((k) => k.progressPct).filter((v): v is number => v !== null);
      const blocked = kids.some((k) => k.blocker); const risk = kids.filter((k) => k.status === 'At Risk').length;
      const status: Status = blocked || risk >= 2 ? 'At Risk' : kids.length && kids.every((k) => k.status === 'Completed') ? 'Completed' : rnd() < 0.5 ? 'On Track' : 'In Progress';
      const mean = vals.length ? Math.round(vals.reduce((x, y) => x + y, 0) / vals.length) : null;
      const pct = status === 'Completed' ? 100 : status === 'In Progress' ? Math.max(1, Math.min(99, (mean ?? 30) + int(-8, 8))) : mean !== null && rnd() < 0.6 ? Math.max(1, Math.min(99, mean + int(-8, 8))) : null;
      const format = comprehensive.has(a.id) ? 'comprehensive' : 'brief';
      actionUpdates[a.id] = { format, status, progressPct: pct, challenges: format === 'comprehensive' && (blocked || risk > 0) ? 'Illustrative challenge raised by the Action SPOC — synthetic demonstration text.' : null, submittedAt: stamp(q) };
    }
    return { itemUpdates, actionUpdates };
  });

  // Indicator dispositions: a fixed order decides which indicators are measured first, so trends are continuous.
  const versioned = indicators.filter((x) => x.ind.versions.length > 1);
  const rank = [...versioned, ...shuffle(indicators.filter((x) => x.ind.versions.length <= 1))];
  // Not applicable: a fixed set, taken from indicators whose owner reports in the middle quarter.
  const owned = (r: (typeof indicators)[number], qi: number) => (r.level === 'action' ? reported[qi].actionUpdates[r.owner] : reported[qi].itemUpdates[r.owner]);
  const notApplicable = new Set(rank.filter((x) => x.ind.versions.length <= 1 && owned(x, 1)).slice(-rules.indicatorResults[1][2]).map((x) => x.ind.id));
  const targets: SyntheticLayer['illustrativeTargets'] = {};
  for (const x of rank) {
    if (Object.keys(targets).length >= rules.illustrativeTargets || notApplicable.has(x.ind.id)) continue;
    const wording = [...x.ind.versions].sort((a, b) => b.versionNumber - a.versionNumber)[0]?.wording ?? '';
    const m = /(\d+(?:\.\d+)?)\s*%/.exec(wording);
    if (m && Number(m[1]) > 0 && Number(m[1]) <= 100) targets[x.ind.id] = { condition: /reduc|decreas|lower|less than|below|at most/i.test(wording) ? 'at_most' : 'at_least', value: Number(m[1]), unit: '%' };
  }
  const targetIds = Object.keys(targets);
  const base = new Map(indicators.map((x) => [x.ind.id, int(8, 60)]));
  const step = new Map(indicators.map((x) => [x.ind.id, int(2, 9)]));

  const publications: SyntheticPublication[] = rules.quarters.map((q, qi) => {
    const { itemUpdates, actionUpdates } = reported[qi];
    const indicatorResults: Record<string, SynIndicatorResult> = {};
    const [measured, notMeasured, na] = rules.indicatorResults[qi];
    let m = 0, n = 0, x = 0;
    for (const r of rank) {
      if (!owned(r, qi)) continue;
      const id = r.ind.id;
      if (notApplicable.has(id)) { if (x < na) { indicatorResults[id] = { state: 'not_applicable', value: null, milestoneState: null }; x++; } continue; }
      if (m < measured) {
        const t = targets[id]; let value: number;
        if (t) { const path = rules.attainmentPaths[targetIds.indexOf(id) % rules.attainmentPaths.length]; const f = path[qi] + (rnd() - 0.5) * 0.04; value = t.condition === 'at_least' ? Math.min(100, Math.round(t.value * f)) : Math.round(t.value * (2 - f)); }
        else value = base.get(id)! + step.get(id)! * qi;
        const achieved = t ? (t.condition === 'at_least' ? value >= t.value : value <= t.value) : false;
        indicatorResults[id] = { state: 'measured', value, milestoneState: r.level === 'action' ? null : achieved ? 'Achieved' : 'In progress' }; m++;
      } else if (n < notMeasured) { indicatorResults[id] = { state: 'not_measured', value: null, milestoneState: r.level === 'action' ? null : 'Not started' }; n++; }
    }
    return { periodKey: q, version: 1, publishedAt: rules.publishedAt[q], publishedBy: 'Illustrative publication (demonstration)', reissueReason: null, itemUpdates, actionUpdates, indicatorResults, budgetExecution: {}, priorityChanges: [] };
  });

  // ── Budget execution (illustrative), on recorded fixed positive lines only ───────
  {
    const firstYear = fixedLines.filter((l) => l.year === 1); const pool = (firstYear.length >= 6 ? firstYear : fixedLines).slice(0, rules.executionLines);
    const biggest = [...pool].sort((a, b) => b.amount - a.amount);
    const overspent = biggest[0]?.id; const unallocated = biggest[1]?.id;
    const round = (v: number) => Math.round(v / 1000) * 1000;
    for (const l of pool) {
      const allocated = l.id === unallocated ? 0 : round(l.amount * (0.6 + rnd() * 0.4)); const pace = 0.7 + rnd() * 0.5;
      publications.forEach((p, qi) => {
        const share = l.id === overspent ? [0.45, 0.85, 1.12][qi] : Math.min(0.98, [0.22, 0.48, 0.7][qi] * pace);
        p.budgetExecution[l.id] = { allocated, utilized: round(allocated * share) };
      });
    }
  }

  // ── Leadership interventions ────────────────────────────────────────────────────
  {
    const p2 = structure.goals.flatMap((g) => g.actions.flatMap((a) => a.steps)).find((s) => s.priority === 2);
    if (p2) publications[1].priorityChanges.push({ itemId: p2.id, previous: 2, next: 1, effectiveDate: quarterEnd(Q2).toISOString().slice(0, 10), reason: 'Illustrative re-prioritisation following a leadership review — synthetic demonstration text.' });
  }

  // ── Re-issued first quarter: version 1 is the uncorrected copy ───────────────────
  const corrected = publications[0];
  const original: SyntheticPublication = JSON.parse(JSON.stringify(corrected));
  {
    const ids = Object.keys(corrected.itemUpdates);
    const inProgress = ids.filter((id) => corrected.itemUpdates[id].status === 'In Progress' && (corrected.itemUpdates[id].progressPct ?? 0) <= 80).slice(0, 2);
    inProgress.forEach((id) => { original.itemUpdates[id].progressPct = Math.min(95, (corrected.itemUpdates[id].progressPct ?? 0) + 15); });
    const risk = ids.find((id) => corrected.itemUpdates[id].status === 'At Risk' && !corrected.itemUpdates[id].blocker);
    if (risk) original.itemUpdates[risk].status = 'On Track';
  }
  corrected.version = 2; corrected.publishedAt = rules.reissue.publishedAt; corrected.reissueReason = rules.reissue.reason;

  return {
    layerType: 'healthcare-synthetic-scenario', layerVersion: 1, dataClass: 'synthetic',
    scenario: { name: rules.name, generatedAt, seed: rules.seed },
    structureChecksum: structure.checksum, illustrativeTargets: targets,
    publications: [original, ...publications],
  };
}

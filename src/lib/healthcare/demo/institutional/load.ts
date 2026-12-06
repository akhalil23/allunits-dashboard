/**
 * Institutional layer: the owner's authorized one-off structure export, read exactly as delivered.
 * Nothing is added, renamed or inferred here. The file is refused as a whole when its internal checksum,
 * its declared counts or its exclusions do not hold.
 */
import { sha256Hex } from '../../contract/sha256';

export interface InstVersion { versionId: string; versionNumber: number; label: string | null; wording: string; effectiveFrom: string | null; reason: string | null }
export interface InstIndicator {
  id: string; level: 'action' | 'step' | 'track'; label: string | null; originalWording: string | null; needsReview: boolean;
  isMeasurable: boolean | null; currentVersion: number; type: string | null; targetCondition: string | null; targetValue: number | null;
  targetUnit: string | null; targetPeriod: string | null; baselineValue: number | null; versions: InstVersion[];
}
export interface InstBudgetLine {
  id: string; planYear: number; requirementType: string; amount: number | null; amountMin: number | null; amountMax: number | null;
  planned: number | null; allocated: number | null; utilized: number | null; currency: string; originalText: string | null; needsReview: boolean;
}
interface InstItem {
  id: string; code: string; title: string; priority: number | null; initialPriority: number | null; origin: string | null;
  obligation: { leafModel: boolean; stepAndTrackModel: boolean };
  namedReporter: Record<string, { primary: boolean; backup: boolean }>;
  historicalNarrativeQuarters: string[];
  indicators: InstIndicator[]; budgetState: string; budget: InstBudgetLine[];
}
export interface InstTrack extends InstItem { description: string | null }
export interface InstStep extends InstItem { intent: string | null; progressSource: string; tracks: InstTrack[] }
export interface InstAction { id: string; code: string; title: string; spoc: string | null; order: number; indicators: InstIndicator[]; steps: InstStep[] }
export interface InstGoal { id: string; code: number; title: string; champion: string | null; actions: InstAction[] }
export interface InstPeriod { id: string; key: string; label: string; year: number; quarter: number; state: string; order: number; historicalNarrativeRecords: number; historicalNarrativeOnActiveItems: number }

export interface InstitutionalStructure {
  dataClass: 'institutional';
  structureAsOf: string;
  baseline: string;
  /** SHA-256 of the export's data section, as declared in the file and recomputed here. */
  checksum: string;
  periods: InstPeriod[];
  goals: InstGoal[];
  priorityChanges: unknown[];
  counts: { goals: number; actions: number; steps: number; tracks: number; indicators: number; indicatorVersions: number; budgetLines: number; leafObligations: number; stepAndTrackItems: number; knownFixedPlanned: number };
}

/** `structure` is set only when `ok`; `problems` is empty then. */
export interface LoadResult { ok: boolean; structure: InstitutionalStructure | null; problems: string[] }

const FORBIDDEN_KEY = /e-?mail|userId|user_id|reporterName|reporterId|ownerText|^owner$|raci|stakeholder|narrativeText|^narrative$|blocker|evidence|fundingEntity|password/i;

function forbiddenKeys(x: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(x)) x.forEach((v) => forbiddenKeys(v, found));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (FORBIDDEN_KEY.test(k)) found.add(k); forbiddenKeys(v, found); }
  return found;
}

export function countStructure(goals: InstGoal[]) {
  let actions = 0, steps = 0, tracks = 0, indicators = 0, indicatorVersions = 0, budgetLines = 0, leaf = 0, both = 0, fixed = 0;
  const ids: string[] = []; const stepCodes: string[] = [];
  const ind = (l: InstIndicator[]) => l.forEach((i) => { indicators++; indicatorVersions += i.versions.length; ids.push(i.id); i.versions.forEach((v) => ids.push(v.versionId)); });
  const bud = (l: InstBudgetLine[]) => l.forEach((b) => { budgetLines++; ids.push(b.id); if (b.requirementType === 'fixed_amount' && typeof b.amount === 'number') fixed += b.amount; });
  for (const g of goals) {
    ids.push(g.id);
    for (const a of g.actions) {
      actions++; ids.push(a.id); ind(a.indicators);
      for (const s of a.steps) {
        steps++; ids.push(s.id); stepCodes.push(s.code); ind(s.indicators); bud(s.budget);
        if (s.obligation.leafModel) leaf++; if (s.obligation.stepAndTrackModel) both++;
        for (const t of s.tracks) { tracks++; ids.push(t.id); ind(t.indicators); bud(t.budget); if (t.obligation.leafModel) leaf++; if (t.obligation.stepAndTrackModel) both++; }
      }
    }
  }
  return { goals: goals.length, actions, steps, tracks, indicators, indicatorVersions, budgetLines, leafObligations: leaf, stepAndTrackItems: both, knownFixedPlanned: fixed, ids, stepCodes };
}

export function loadInstitutionalStructure(raw: unknown): LoadResult {
  const problems: string[] = [];
  const f = raw as Record<string, any> | null;
  if (!f || typeof f !== 'object') return { ok: false, structure: null, problems: ['not an object'] };
  if (f.exportType !== 'healthcare-institutional-structure') problems.push('unexpected export type');
  if (f.exportVersion !== 1) problems.push('unexpected export version');
  if (f.dataClass !== 'institutional') problems.push('data class is not institutional');
  if (f.source !== 'reporting-studio') problems.push('unexpected source');
  const data = f.data;
  if (!data || !Array.isArray(data.goals) || !Array.isArray(data.reportingPeriods)) return { ok: false, structure: null, problems: [...problems, 'data section missing'] };
  const sum = sha256Hex(JSON.stringify(data));
  if (!f.checksum || f.checksum.value !== sum) problems.push('internal checksum does not match the data section');
  const banned = [...forbiddenKeys(data)];
  if (banned.length) problems.push(`excluded fields present: ${banned.join(', ')}`);

  const c = countStructure(data.goals as InstGoal[]);
  const d = f.declaredCounts ?? {};
  const pairs: [string, number, unknown][] = [
    ['goals', c.goals, d.goals], ['actions', c.actions, d.actions], ['active steps', c.steps, d.activeSteps], ['active tracks', c.tracks, d.activeTracks],
    ['indicators', c.indicators, d.indicators], ['indicator versions', c.indicatorVersions, d.indicatorVersions], ['budget lines', c.budgetLines, d.budgetLines],
    ['leaf obligations', c.leafObligations, d.obligationsLeafModel], ['step-and-track items', c.stepAndTrackItems, d.obligationsStepAndTrackModel],
    ['known fixed planned', c.knownFixedPlanned, d.knownFixedPlannedUSD], ['reporting periods', data.reportingPeriods.length, d.reportingPeriods],
  ];
  for (const [name, got, declared] of pairs) if (got !== declared) problems.push(`${name}: ${got} counted, ${String(declared)} declared`);
  if (new Set(c.ids).size !== c.ids.length) problems.push('duplicate identifier');
  if (new Set(c.stepCodes).size !== c.stepCodes.length) problems.push('duplicate Step code');
  if (problems.length) return { ok: false, structure: null, problems };

  const { ids: _i, stepCodes: _s, ...counts } = c;
  return {
    ok: true, problems: [],
    structure: {
      dataClass: 'institutional', structureAsOf: String(f.structureAsOf), baseline: String(f.baseline ?? ''), checksum: sum,
      periods: [...(data.reportingPeriods as InstPeriod[])].sort((a, b) => a.order - b.order),
      goals: data.goals as InstGoal[], priorityChanges: data.priorityChanges ?? [], counts,
    },
  };
}

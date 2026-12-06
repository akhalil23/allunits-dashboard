/**
 * Assembler: the only place where the institutional structure and the synthetic layer are joined.
 * It produces Contract 2 periods and refuses the whole result when any period fails validation.
 */
import type { InstBudgetLine, InstIndicator, InstitutionalStructure, InstStep, InstTrack } from '../demo/institutional/load';
import type { SyntheticLayer, SyntheticPublication } from '../demo/synthetic/types';
import { sha256Hex } from './sha256';
import { canonicalStringify } from './canonical';
import {
  CONTRACT_VERSION, SCHEMA_VERSION,
  type Assignment, type BudgetLine, type Completeness, type Goal, type Indicator, type ItemUpdate, type PeriodEnvelope,
  type Provenance, type RequirementType, type Step, type Track,
} from './types';
import { validatePeriod } from './validate';

const INST: Provenance = { dataClass: 'institutional', source: 'Strategic plan structure — approved Q3 2026 baseline (authorized export)' };

export function bodyChecksum(body: PeriodEnvelope['body']): string { return sha256Hex(canonicalStringify(body)); }

function assemblePeriod(structure: InstitutionalStructure, periodKey: string, layer: SyntheticLayer | null, pub: SyntheticPublication | null, problems: string[]): PeriodEnvelope | null {
  const p = structure.periods.find((x) => x.key === periodKey);
  if (!p) { problems.push(`${periodKey}: not a reporting period of the structure`); return null; }
  const syn: Provenance | null = layer ? { dataClass: 'synthetic', source: 'Synthetic demonstration scenario', scenario: layer.scenario.name, generatedAt: layer.scenario.generatedAt } : null;
  const used = { item: new Set<string>(), action: new Set<string>(), result: new Set<string>(), line: new Set<string>(), target: new Set<string>() };
  const done: Completeness = { goals: 0, actions: 0, steps: 0, tracks: 0, indicators: 0, budgetLines: 0, itemUpdates: 0, actionUpdates: 0, indicatorResults: 0 };

  const indicator = (i: InstIndicator): Indicator => {
    done.indicators++;
    const versions = [...i.versions].sort((a, b) => a.versionNumber - b.versionNumber);
    const inForce = [...versions].reverse().find((v) => v.effectiveFrom === null || v.effectiveFrom <= periodKey) ?? versions[0];
    const t = layer?.illustrativeTargets[i.id]; if (t) used.target.add(i.id);
    const r = pub?.indicatorResults[i.id]; if (r) { used.result.add(i.id); done.indicatorResults++; }
    return {
      id: i.id, level: i.level, label: i.label, originalWording: i.originalWording, needsReview: i.needsReview, isMeasurable: i.isMeasurable,
      currentVersion: i.currentVersion, versionId: inForce.versionId, versionNumber: inForce.versionNumber, wording: inForce.wording,
      versions: versions.map((v) => ({ versionId: v.versionId, versionNumber: v.versionNumber, label: v.label, wording: v.wording, effectiveFrom: v.effectiveFrom, reason: v.reason })),
      type: i.type, targetCondition: i.targetCondition, targetValue: i.targetValue, targetUnit: i.targetUnit, targetPeriod: i.targetPeriod, baselineValue: i.baselineValue,
      illustrativeTarget: t && syn ? { ...t, prov: syn } : null,
      result: r && syn ? { ...r, versionId: inForce.versionId, prov: syn } : null,
      prov: INST,
    };
  };
  const line = (b: InstBudgetLine, recordedAt: 'step' | 'track'): BudgetLine => {
    done.budgetLines++;
    const e = pub?.budgetExecution[b.id]; if (e) used.line.add(b.id);
    return {
      id: b.id, planYear: b.planYear, requirementType: b.requirementType as RequirementType, amount: b.amount, amountMin: b.amountMin, amountMax: b.amountMax,
      planned: b.planned, allocated: b.allocated, utilized: b.utilized, currency: b.currency, originalText: b.originalText, needsReview: b.needsReview,
      recordedAt, execution: e && syn ? { ...e, prov: syn } : null, prov: INST,
    };
  };
  const update = (id: string): ItemUpdate | null => {
    const u = pub?.itemUpdates[id]; if (!u || !syn) return null;
    used.item.add(id); done.itemUpdates++;
    return { kind: 'submitted', ...u, prov: syn };
  };
  const assignment = (x: InstStep | InstTrack): Assignment => {
    const a = x.namedReporter?.[periodKey];
    return a ? { primary: a.primary, backup: a.backup } : { primary: null, backup: null };
  };
  const common = (x: InstStep | InstTrack, at: 'step' | 'track') => ({
    id: x.id, code: x.code, title: x.title, priority: x.priority, initialPriority: x.initialPriority, origin: x.origin,
    obligation: { ...x.obligation }, assignment: assignment(x), historicalNarrative: x.historicalNarrativeQuarters.includes(periodKey),
    update: update(x.id), indicators: x.indicators.map(indicator), budget: x.budget.map((b) => line(b, at)),
    budgetState: x.budgetState as Step['budgetState'], prov: INST,
  });

  const goals: Goal[] = structure.goals.map((g) => {
    done.goals++;
    return {
      id: g.id, code: g.code, title: g.title, champion: g.champion, prov: INST,
      actions: [...g.actions].sort((a, b) => a.order - b.order).map((a) => {
        done.actions++;
        const au = pub?.actionUpdates[a.id]; if (au) { used.action.add(a.id); done.actionUpdates++; }
        return {
          id: a.id, code: a.code, title: a.title, spoc: a.spoc, order: a.order, prov: INST,
          update: au && syn ? { ...au, prov: syn } : null,
          indicators: a.indicators.map(indicator),
          steps: a.steps.map((s): Step => {
            done.steps++;
            return {
              ...common(s, 'step'), intent: s.intent, progressSource: s.progressSource as Step['progressSource'],
              tracks: s.tracks.map((t): Track => { done.tracks++; return { ...common(t, 'track'), description: t.description }; }),
            };
          }),
        };
      }),
    };
  });

  // A synthetic record that points at nothing in the structure refuses the period.
  if (pub && layer) {
    const orphan = (name: string, keys: string[], seen: Set<string>) => { const n = keys.filter((k) => !seen.has(k)).length; if (n) problems.push(`${periodKey} v${pub.version}: ${n} synthetic ${name} point at no institutional record`); };
    orphan('item updates', Object.keys(pub.itemUpdates), used.item);
    orphan('Action updates', Object.keys(pub.actionUpdates), used.action);
    orphan('indicator results', Object.keys(pub.indicatorResults), used.result);
    orphan('budget execution records', Object.keys(pub.budgetExecution), used.line);
    orphan('illustrative targets', Object.keys(layer.illustrativeTargets), used.target);
  }

  const body: PeriodEnvelope['body'] = {
    goals,
    priorityChanges: pub && syn ? pub.priorityChanges.map((c) => ({ ...c, prov: syn })) : [],
  };
  const version = pub?.version ?? 1;
  return {
    contractVersion: CONTRACT_VERSION, schemaVersion: SCHEMA_VERSION, source: 'synthetic', dataClass: 'demonstration', environment: 'test',
    publication: {
      id: `demo:${periodKey}:v${version}`, idempotencyKey: `${periodKey}#v${version}`, version, state: 'published',
      publishedAt: pub?.publishedAt ?? structure.structureAsOf, publishedBy: pub?.publishedBy ?? 'Demonstration assembler',
      reissueReason: pub?.reissueReason ?? null,
    },
    period: {
      key: p.key, label: p.label, year: p.year, quarter: p.quarter,
      reportingMode: pub ? 'illustrative' : 'narrative-only',
      institutionalState: p.state, historicalNarrativeItems: p.historicalNarrativeOnActiveItems,
    },
    structureAsOf: structure.structureAsOf,
    scenario: layer ? { name: layer.scenario.name, generatedAt: layer.scenario.generatedAt } : null,
    checksum: { method: 'sha-256/json-body', value: bodyChecksum(body) },
    completeness: done,
    body,
  };
}

export interface AssembledDataset {
  /** Every accepted publication, oldest first; a period may hold several versions. */
  publications: PeriodEnvelope[];
  structureChecksum: string;
  scenario: SyntheticLayer['scenario'] | null;
}
/** `dataset` is set only when `ok`; `problems` is empty then. */
export interface AssembleResult { ok: boolean; dataset: AssembledDataset | null; problems: string[] }

/**
 * Narrative-only periods are those the structure knows and the scenario does not cover, up to the first
 * scenario quarter. All-or-nothing: one invalid period refuses the whole dataset.
 */
export function assembleDataset(structure: InstitutionalStructure, layer: SyntheticLayer | null): AssembleResult {
  const problems: string[] = [];
  if (layer) {
    if (layer.layerType !== 'healthcare-synthetic-scenario' || layer.layerVersion !== 1 || layer.dataClass !== 'synthetic') problems.push('synthetic layer: unexpected type, version or data class');
    if (layer.structureChecksum !== structure.checksum) problems.push('synthetic layer was generated for another structure');
    if (!layer.scenario?.name || !layer.scenario?.generatedAt) problems.push('synthetic layer: scenario name or generation date missing');
  }
  if (problems.length) return { ok: false, dataset: null, problems };
  const out: PeriodEnvelope[] = [];
  const pubs = layer?.publications ?? [];
  const firstScenario = pubs.map((x) => x.periodKey).sort()[0];
  for (const p of structure.periods) {
    const mine = pubs.filter((x) => x.periodKey === p.key).sort((a, b) => a.version - b.version);
    if (!mine.length) { if (!firstScenario || p.key < firstScenario) { const e = assemblePeriod(structure, p.key, layer, null, problems); if (e) out.push(e); } continue; }
    for (const pub of mine) { const e = assemblePeriod(structure, p.key, layer, pub, problems); if (e) out.push(e); }
  }
  for (const x of pubs) if (!structure.periods.some((p) => p.key === x.periodKey)) problems.push(`${x.periodKey}: scenario quarter unknown to the structure`);
  const keys = new Set<string>();
  for (const e of out) {
    for (const m of validatePeriod(e)) problems.push(`${e.publication.idempotencyKey}: ${m}`);
    if (keys.has(e.publication.idempotencyKey)) problems.push(`${e.publication.idempotencyKey}: delivered twice`);
    keys.add(e.publication.idempotencyKey);
  }
  if (problems.length) return { ok: false, dataset: null, problems };
  return { ok: true, problems: [], dataset: { publications: out, structureChecksum: structure.checksum, scenario: layer?.scenario ?? null } };
}

/** The version in force for each period (the highest); replaced versions are kept but never current. */
export function currentPublications(pubs: PeriodEnvelope[]): PeriodEnvelope[] {
  const by = new Map<string, PeriodEnvelope>();
  for (const e of pubs) { const c = by.get(e.period.key); if (!c || e.publication.version > c.publication.version) by.set(e.period.key, e); }
  return [...by.values()].sort((a, b) => a.period.key.localeCompare(b.period.key));
}

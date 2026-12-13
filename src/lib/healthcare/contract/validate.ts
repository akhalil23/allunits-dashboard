/**
 * Strict Contract 2 validator. Returns every problem found; a payload with any problem is refused as a whole.
 * Not a failure: no progress value under On Track, At Risk, Blocked or Deferred; a Step with Tracks and no update
 * of its own; an empty budget list; an indicator without target.
 */
import { sha256Hex } from './sha256';
import { canonicalStringify } from './canonical';
import { officialFieldProblems } from './official-fields';
import {
  APPROVED_SCHEMA_VERSIONS, BLOCKER_CATEGORIES, CONTRACT_VERSION, REQUIREMENT_TYPES, STATUSES,
  type BudgetLine, type Completeness, type Indicator, type ItemUpdate, type PeriodEnvelope, type Provenance,
} from './types';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isDate = (v: unknown) => isText(v) && !Number.isNaN(Date.parse(v));
const PERIOD_KEY = /^\d{4}-Q[1-4]$/;

export function validatePeriod(payload: unknown): string[] {
  try { return validateEnvelope(payload); } catch { return ['envelope structure malformed']; }
}
function validateEnvelope(payload: unknown): string[] {
  const out: string[] = [];
  const e = payload as PeriodEnvelope;
  if (!e || typeof e !== 'object') return ['not an object'];
  if (e.contractVersion !== CONTRACT_VERSION) return ['unknown contract version'];
  if (!isText(e.schemaVersion)) out.push('schema version missing');
  else if (!(APPROVED_SCHEMA_VERSIONS as readonly string[]).includes(e.schemaVersion)) out.push('unknown schema version');
  if (!e.publication || !e.period || !e.body || !Array.isArray(e.body.goals)) return [...out, 'envelope incomplete'];

  const official = e.dataClass === 'official';
  if (e.dataClass !== 'official' && e.dataClass !== 'demonstration') out.push('unknown data class');
  if ((e.dataClass === 'demonstration') !== (e.source === 'synthetic')) out.push('data class and source do not agree');
  if (e.source !== 'synthetic' && e.source !== 'reporting-studio') out.push('unknown source');
  if (e.environment && !['production', 'test'].includes(e.environment)) out.push('unknown environment');
  if (official && !e.environment) out.push('environment missing on official publication');
  if (official && e.scenario !== null) out.push('scenario must be null in an official payload');
  if (official) {
    out.push(...officialFieldProblems(e));
    if (e.schemaVersion !== '2.1.0') out.push('official publication requires schema 2.1.0');
    if (e.publication.id !== `studio:${e.period.key}:v${e.publication.version}`) out.push('official publication identity mismatch');
    if (e.publication.publishedBy !== 'Reporting Studio Admin') out.push('official publisher must be anonymized');
    if (e.publication.version === 1 && e.publication.reissueReason !== null) out.push('version 1 cannot carry a correction reason');
    // An open quarter may be published while reporting continues (owner decision of 13 Dec 2026); a quarter that has not opened may not.
    if (e.period.reportingMode !== 'structured' || !['open', 'closed'].includes(e.period.institutionalState as string)) out.push('official period must be open or closed, and structured');
    if (e.structureAsOf !== e.publication.publishedAt) out.push('structure must be captured at publication');
  }

  const pub = e.publication;
  if (pub.state !== 'published') out.push('period is not published');
  if (!Number.isInteger(pub.version) || pub.version < 1) out.push('publication version missing');
  if (!isDate(pub.publishedAt)) out.push('publication time missing');
  if (!isText(pub.publishedBy)) out.push('publisher missing');
  if (!isText(pub.id)) out.push('publication identity missing');
  if (pub.version > 1 && !isText(pub.reissueReason)) out.push('re-issue reason required for a version above 1');
  if (!PERIOD_KEY.test(e.period.key ?? '')) out.push('period key malformed');
  else {
    if (pub.idempotencyKey !== `${e.period.key}#v${pub.version}`) out.push('idempotency key does not match period and version');
    if (e.period.key !== `${e.period.year}-Q${e.period.quarter}`) out.push('period key does not match year and quarter');
  }
  if (!['structured', 'narrative-only', 'illustrative'].includes(e.period.reportingMode)) out.push('unknown reporting mode');
  if (official && e.period.reportingMode === 'illustrative') out.push('an official period cannot be illustrative');
  if (!official && e.period.reportingMode === 'structured') out.push('a demonstration period cannot be presented as structured reporting');
  if (!isDate(e.structureAsOf)) out.push('structure date missing');
  if (!official && e.period.reportingMode === 'illustrative' && (!e.scenario || !isText(e.scenario.name) || !isDate(e.scenario.generatedAt))) out.push('scenario name or generation date missing');
  if (!e.checksum || e.checksum.method !== 'sha-256/json-body') out.push('unknown checksum method');
  else if (e.checksum.value !== sha256Hex(official ? canonicalStringify(e.body) : JSON.stringify(e.body))) out.push('checksum does not match the payload');

  const ids = new Set<string>();
  const id = (v: unknown, what: string) => { if (!isText(v)) out.push(`${what}: identifier missing`); else if (ids.has(v)) out.push(`duplicate identifier (${what})`); else ids.add(v); };
  const seen: Completeness = { goals: 0, actions: 0, steps: 0, tracks: 0, indicators: 0, budgetLines: 0, itemUpdates: 0, actionUpdates: 0, indicatorResults: 0 };
  const narrativeOnly = e.period.reportingMode === 'narrative-only';

  const prov = (p: Provenance | undefined, what: string, expect: 'institutional' | 'synthetic') => {
    if (!p || !isText(p.source) || !['institutional', 'synthetic', 'derived'].includes(p.dataClass)) { out.push(`${what}: data class or provenance missing`); return; }
    if (p.dataClass !== expect) out.push(`${what}: expected ${expect} data, found ${p.dataClass}`);
    if (p.dataClass === 'synthetic') {
      if (!isText(p.scenario) || !isDate(p.generatedAt)) out.push(`${what}: synthetic record without scenario name or generation date`);
      if (official) out.push(`${what}: synthetic record in an official payload`);
    }
  };
  const pct = (v: unknown, what: string) => { if (v !== null && (!isNum(v) || v < 0 || v > 100)) out.push(`${what}: progress outside 0–100`); };

  const update = (u: ItemUpdate | null, what: string, reportsOwnProgress: boolean) => {
    if (u === null || u === undefined) return;
    seen.itemUpdates++;
    if (narrativeOnly) out.push(`${what}: structured update in a narrative-only quarter`);
    if (u.kind !== 'submitted') out.push(`${what}: only submitted updates are accepted`);
    if (!(STATUSES as readonly string[]).includes(u.status)) out.push(`${what}: status outside the seven`);
    pct(u.progressPct, what);
    if (!isDate(u.submittedAt)) out.push(`${what}: submission time missing`);
    if (reportsOwnProgress) {
      if (u.status === 'Completed' && u.progressPct !== 100) out.push(`${what}: Completed without 100`);
      if (u.status === 'Not Started' && u.progressPct !== 0) out.push(`${what}: Not Started without 0`);
      if (u.status === 'In Progress' && !isNum(u.progressPct)) out.push(`${what}: In Progress without a progress value`);
    }
    if (u.status === 'Blocked' && !u.blocker) out.push(`${what}: Blocked without a blocker`);
    if (u.blocker) {
      if (!(BLOCKER_CATEGORIES as readonly string[]).includes(u.blocker.category) || !isText(u.blocker.details)) out.push(`${what}: blocker without category and details`);
      if (!PERIOD_KEY.test(u.blocker.raisedInPeriod ?? '') || u.blocker.raisedInPeriod > e.period.key) out.push(`${what}: blocker raised in an unknown or later period`);
    }
    prov(u.prov, `${what} update`, official ? 'institutional' : 'synthetic');
  };

  const indicator = (i: Indicator, level: string) => {
    seen.indicators++; const what = `indicator ${i.id}`;
    id(i.id, what); prov(i.prov, what, 'institutional');
    if (i.level !== level) out.push(`${what}: level does not match its place`);
    if (!Array.isArray(i.versions) || !i.versions.length) { out.push(`${what}: no version`); return; }
    if (!i.versions.some((v) => v.versionId === i.versionId && v.versionNumber === i.versionNumber)) out.push(`${what}: version in force does not belong to the indicator`);
    if (!isText(i.wording)) out.push(`${what}: wording missing`);
    if (i.illustrativeTarget) {
      if (official) out.push(`${what}: illustrative target in an official payload`);
      if (!isNum(i.illustrativeTarget.value) || !['at_least', 'at_most'].includes(i.illustrativeTarget.condition)) out.push(`${what}: illustrative target malformed`);
      prov(i.illustrativeTarget.prov, `${what} illustrative target`, 'synthetic');
    }
    if (i.result) {
      seen.indicatorResults++;
      if (narrativeOnly) out.push(`${what}: result in a narrative-only quarter`);
      if (!['measured', 'not_measured', 'not_applicable'].includes(i.result.state)) out.push(`${what}: unknown result state`);
      if (!i.versions.some((v) => v.versionId === i.result!.versionId)) out.push(`${what}: result version does not belong to the indicator`);
      if (i.result.value !== null && !isNum(i.result.value)) out.push(`${what}: result value is not a number`);
      if (i.result.state !== 'measured' && i.result.value !== null) out.push(`${what}: value on a result that was not measured`);
      if (i.result.milestoneState !== null && !['Not started', 'In progress', 'Achieved'].includes(i.result.milestoneState)) out.push(`${what}: unknown milestone state`);
      prov(i.result.prov, `${what} result`, official ? 'institutional' : 'synthetic');
    }
  };

  const line = (b: BudgetLine, where: 'step' | 'track') => {
    seen.budgetLines++; const what = `budget line ${b.id}`;
    id(b.id, what); prov(b.prov, what, 'institutional');
    if (b.recordedAt !== where) out.push(`${what}: recorded level does not match its place`);
    if (!Number.isInteger(b.planYear) || b.planYear < 1 || b.planYear > 5) out.push(`${what}: plan year outside 1–5`);
    if (!(REQUIREMENT_TYPES as readonly string[]).includes(b.requirementType)) { out.push(`${what}: requirement type outside the four`); return; }
    if (b.requirementType === 'fixed_amount' && !isNum(b.amount)) out.push(`${what}: fixed without an amount`);
    if (b.requirementType === 'estimated_range' && (!isNum(b.amountMin) || !isNum(b.amountMax) || b.amountMin > b.amountMax)) out.push(`${what}: range without both bounds`);
    if ((b.requirementType === 'tbd' || b.requirementType === 'no_budget') && (b.amount !== null || b.amountMin !== null || b.amountMax !== null)) out.push(`${what}: ${b.requirementType} carrying an amount`);
    for (const v of [b.amount, b.amountMin, b.amountMax, b.planned, b.allocated, b.utilized]) if (v !== null && (!isNum(v) || v < 0)) out.push(`${what}: amount is not a non-negative number`);
    if (b.execution) {
      if (official) out.push(`${what}: illustrative execution in an official payload`);
      if (narrativeOnly) out.push(`${what}: execution in a narrative-only quarter`);
      for (const v of [b.execution.allocated, b.execution.utilized]) if (v !== null && (!isNum(v) || v < 0)) out.push(`${what}: execution amount is not a non-negative number`);
      prov(b.execution.prov, `${what} execution`, 'synthetic');
    }
  };

  for (const g of e.body.goals) {
    seen.goals++; id(g.id, `goal ${g?.code}`); prov(g.prov, `goal ${g.code}`, 'institutional');
    if (!isText(g.title) || !Array.isArray(g.actions)) { out.push(`goal ${g.code}: title or actions missing`); continue; }
    for (const a of g.actions) {
      seen.actions++; id(a.id, `action ${a?.code}`); prov(a.prov, `action ${a.code}`, 'institutional');
      if (a.update) {
        seen.actionUpdates++; const what = `action ${a.code} update`;
        if (narrativeOnly) out.push(`${what}: in a narrative-only quarter`);
        if (!['brief', 'comprehensive'].includes(a.update.format)) out.push(`${what}: unknown format`);
        if (!isDate(a.update.submittedAt)) out.push(`${what}: submission time missing`);
        if (!(STATUSES as readonly string[]).includes(a.update.status)) out.push(`${what}: status outside the seven`);
        pct(a.update.progressPct, what);
        if (a.update.summary !== undefined && a.update.summary !== null && typeof a.update.summary !== 'string') out.push(`${what}: summary must be text or null`);
        prov(a.update.prov, what, official ? 'institutional' : 'synthetic');
      }
      (a.indicators ?? []).forEach((i) => indicator(i, 'action'));
      for (const s of a.steps ?? []) {
        seen.steps++; const what = `step ${s.code}`;
        id(s.id, what); prov(s.prov, what, 'institutional');
        if (s.progressSource !== 'direct' && s.progressSource !== 'derived') out.push(`${what}: unknown progress source`);
        if (s.priority !== null && ![1, 2, 3].includes(s.priority)) out.push(`${what}: priority outside 1–3`);
        if (s.budgetState !== 'recorded' && s.budgetState !== 'no_line_recorded') out.push(`${what}: budget state missing`);
        else if ((s.budgetState === 'recorded') !== (s.budget.length > 0)) out.push(`${what}: budget state does not match its lines`);
        if (!s.obligation || typeof s.obligation.leafModel !== 'boolean' || typeof s.obligation.stepAndTrackModel !== 'boolean') out.push(`${what}: obligation not stated under both models`);
        else if (s.obligation.leafModel !== (s.tracks.length === 0)) out.push(`${what}: leaf obligation does not match its Tracks`);
        update(s.update, what, s.progressSource === 'direct');
        s.indicators.forEach((i) => indicator(i, 'step')); s.budget.forEach((b) => line(b, 'step'));
        for (const t of s.tracks) {
          seen.tracks++; const tw = `track ${t.code}`;
          id(t.id, tw); prov(t.prov, tw, 'institutional');
          if (t.priority !== null && ![1, 2, 3].includes(t.priority)) out.push(`${tw}: priority outside 1–3`);
          if (!t.obligation || t.obligation.leafModel !== true) out.push(`${tw}: a Track is always a leaf obligation`);
          if ((t.budgetState === 'recorded') !== (t.budget.length > 0)) out.push(`${tw}: budget state does not match its lines`);
          update(t.update, tw, true);
          t.indicators.forEach((i) => indicator(i, 'track')); t.budget.forEach((b) => line(b, 'track'));
        }
      }
    }
  }
  for (const c of e.body.priorityChanges ?? []) {
    if (!ids.has(c.itemId)) out.push('priority change for an unknown item');
    if (!isText(c.reason)) out.push('priority change without a reason');
    prov(c.prov, 'priority change', official ? 'institutional' : 'synthetic');
  }
  if (official && seen.itemUpdates + seen.actionUpdates + seen.indicatorResults === 0) out.push('nothing submitted for official publication');
  const d = e.completeness;
  if (!d) out.push('completeness counts missing');
  else for (const k of Object.keys(seen) as (keyof Completeness)[]) if (d[k] !== seen[k]) out.push(`completeness: ${k} declared ${d[k]}, received ${seen[k]}`);
  return out;
}

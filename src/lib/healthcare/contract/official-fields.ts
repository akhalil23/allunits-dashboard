/** Exact 2.1.0 field boundary; unknown fields never become public dashboard data. */
const FIELDS: Record<string, string> = {
  envelope: 'contractVersion schemaVersion source dataClass environment publication period structureAsOf scenario checksum completeness body',
  publication: 'id idempotencyKey version state publishedAt publishedBy reissueReason',
  period: 'key label year quarter reportingMode institutionalState historicalNarrativeItems',
  checksum: 'method value', completeness: 'goals actions steps tracks indicators budgetLines itemUpdates actionUpdates indicatorResults',
  body: 'goals priorityChanges',
  goal: 'id code title champion actions prov', action: 'id code title spoc order update indicators steps prov',
  step: 'id code title intent priority initialPriority origin progressSource obligation assignment historicalNarrative update indicators budget budgetState tracks prov',
  track: 'id code title description priority initialPriority origin obligation assignment historicalNarrative update indicators budget budgetState prov',
  itemUpdate: 'kind status progressPct blocker nextMilestone milestonePeriod submittedAt prov',
  actionUpdate: 'format status progressPct summary challenges submittedAt prov',
  blocker: 'category otherLabel details raisedInPeriod', obligation: 'leafModel stepAndTrackModel', assignment: 'primary backup',
  indicator: 'id level label originalWording needsReview isMeasurable currentVersion versionId versionNumber wording versions type targetCondition targetValue targetUnit targetPeriod baselineValue illustrativeTarget result prov',
  version: 'versionId versionNumber label wording effectiveFrom reason', result: 'state value milestoneState versionId prov',
  budget: 'id planYear requirementType amount amountMin amountMax planned allocated utilized currency originalText needsReview recordedAt execution prov',
  priorityChange: 'itemId previous next effectiveDate reason prov', prov: 'dataClass source',
};
const CHILDREN: Record<string, Record<string, string>> = {
  envelope: { publication: 'publication', period: 'period', checksum: 'checksum', completeness: 'completeness', body: 'body' },
  body: { goals: 'goal', priorityChanges: 'priorityChange' }, goal: { actions: 'action', prov: 'prov' },
  action: { update: 'actionUpdate', steps: 'step', indicators: 'indicator', prov: 'prov' },
  step: { update: 'itemUpdate', obligation: 'obligation', assignment: 'assignment', tracks: 'track', indicators: 'indicator', budget: 'budget', prov: 'prov' },
  track: { update: 'itemUpdate', obligation: 'obligation', assignment: 'assignment', indicators: 'indicator', budget: 'budget', prov: 'prov' },
  itemUpdate: { blocker: 'blocker', prov: 'prov' }, actionUpdate: { prov: 'prov' }, indicator: { versions: 'version', result: 'result', prov: 'prov' },
  result: { prov: 'prov' }, budget: { prov: 'prov' }, priorityChange: { prov: 'prov' },
};
export const WITHHELD_BLOCKER = 'Withheld — not authorized for publication';
export function officialFieldProblems(value: unknown, type = 'envelope', out: string[] = []): string[] {
  if (value === null) return out;
  if (Array.isArray(value)) { for (const v of value) officialFieldProblems(v, type, out); return out; }
  if (!value || typeof value !== 'object') { out.push(`${type}: expected an object`); return out; }
  const obj = value as Record<string, unknown>;
  for (const [key, v] of Object.entries(obj)) {
    if (!FIELDS[type]?.split(' ').includes(key)) out.push(`${type}: unauthorized field`);
    const child = CHILDREN[type]?.[key];
    if (child && v !== null) officialFieldProblems(v, child, out);
  }
  if (type === 'prov' && (obj.dataClass !== 'institutional' || obj.source !== 'Reporting Studio — official publication')) out.push('official provenance does not match the contract');
  if (type === 'actionUpdate' && obj.challenges !== null) out.push('Action challenges are withheld');
  if (type === 'actionUpdate' && obj.summary !== null && typeof obj.summary !== 'string') out.push('Action summary must be text or null');
  if (type === 'itemUpdate' && obj.nextMilestone !== null) out.push('Next milestone text is withheld');
  if (type === 'blocker' && obj.details !== WITHHELD_BLOCKER) out.push('Blocker details are withheld');
  return out;
}

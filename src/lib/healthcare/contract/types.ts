/**
 * Healthcare Contract 2 — one shape for the demonstration and the future one-way feed.
 * `null` always means "not reported / not recorded". Zero is a value.
 * Every record carries its data class and provenance; institutional and synthetic values never share a field.
 */
export type DataClass = 'institutional' | 'synthetic' | 'derived';

export interface Provenance {
  dataClass: DataClass;
  /** Where the record comes from, in words a reader can check. */
  source: string;
  /** Synthetic records only. */
  scenario?: string;
  generatedAt?: string;
}

export const STATUSES = ['Not Started', 'In Progress', 'On Track', 'At Risk', 'Blocked', 'Completed', 'Deferred'] as const;
export type Status = (typeof STATUSES)[number];
/** Presentation state for an obligation without a submitted update. It is never a reported status. */
export const NOT_REPORTED = 'Not Reported' as const;
export type PresentationStatus = Status | typeof NOT_REPORTED;

export const BLOCKER_CATEGORIES = [
  'Budget / Funding', 'Staffing / Capacity', 'Approval / Governance', 'External Dependency', 'Technology / Systems', 'Other',
] as const;
export type BlockerCategory = (typeof BLOCKER_CATEGORIES)[number];

export interface Blocker {
  category: BlockerCategory;
  otherLabel: string | null;
  details: string;
  /** Period key in which the blocker was first raised. */
  raisedInPeriod: string;
}

export interface ItemUpdate {
  kind: 'submitted';
  status: Status;
  progressPct: number | null;
  blocker: Blocker | null;
  nextMilestone: string | null;
  milestonePeriod: string | null;
  submittedAt: string;
  prov: Provenance;
}

export interface ActionUpdate {
  format: 'brief' | 'comprehensive';
  status: Status;
  /** Progress as reported by the Action SPOC; shown beside the roll-up, never merged. */
  progressPct: number | null;
  /** Authorized Action-level summary (schema 2.1.0). The only narrative text an official publication carries. */
  summary?: string | null;
  challenges: string | null;
  submittedAt: string;
  prov: Provenance;
}

export type IndicatorLevel = 'action' | 'step' | 'track';
export type ResultState = 'measured' | 'not_measured' | 'not_applicable';
export type MilestoneState = 'Not started' | 'In progress' | 'Achieved';

export interface IndicatorVersion {
  versionId: string;
  versionNumber: number;
  label: string | null;
  wording: string;
  /** Period key from which the version applies; null = from the start. */
  effectiveFrom: string | null;
  reason: string | null;
}

export interface IndicatorResult {
  state: ResultState;
  value: number | null;
  milestoneState: MilestoneState | null;
  /** The definition version the result was measured against. */
  versionId: string;
  prov: Provenance;
}

/** Synthetic only. Never present on an official payload. */
export interface IllustrativeTarget {
  condition: 'at_least' | 'at_most';
  value: number;
  unit: string;
  prov: Provenance;
}

export interface Indicator {
  id: string;
  level: IndicatorLevel;
  label: string | null;
  originalWording: string | null;
  needsReview: boolean;
  isMeasurable: boolean | null;
  currentVersion: number;
  /** The version in force in this period. */
  versionId: string;
  versionNumber: number;
  wording: string;
  versions: IndicatorVersion[];
  /** Structured target fields as recorded (all empty in the approved baseline). */
  type: string | null;
  targetCondition: string | null;
  targetValue: number | null;
  targetUnit: string | null;
  targetPeriod: string | null;
  baselineValue: number | null;
  illustrativeTarget: IllustrativeTarget | null;
  result: IndicatorResult | null;
  prov: Provenance;
}

export const REQUIREMENT_TYPES = ['fixed_amount', 'estimated_range', 'tbd', 'no_budget'] as const;
export type RequirementType = (typeof REQUIREMENT_TYPES)[number];

export interface BudgetExecution {
  allocated: number | null;
  utilized: number | null;
  prov: Provenance;
}

export interface BudgetLine {
  id: string;
  planYear: number;
  requirementType: RequirementType;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  planned: number | null;
  /** As recorded by the institution (empty in the approved baseline). */
  allocated: number | null;
  utilized: number | null;
  currency: string;
  /** Kept in the dataset; not shown on screens for now (owner decision). */
  originalText: string | null;
  needsReview: boolean;
  /** Where the line is recorded. A Track line is counted once, in its parent Step. */
  recordedAt: 'step' | 'track';
  /** Synthetic illustrative execution, separate from the recorded fields. */
  execution: BudgetExecution | null;
  prov: Provenance;
}

export type BudgetState = 'recorded' | 'no_line_recorded';
/** yes / no / unknown (null). Unknown is never read as "no". */
export type Flag = boolean | null;

export interface Obligation { leafModel: boolean; stepAndTrackModel: boolean }
export interface Assignment { primary: Flag; backup: Flag }

export interface Track {
  id: string; code: string; title: string; description: string | null;
  priority: number | null; initialPriority: number | null; origin: string | null;
  obligation: Obligation; assignment: Assignment;
  /** A migrated narrative record exists for this period (availability only; never the text). */
  historicalNarrative: boolean;
  update: ItemUpdate | null;
  indicators: Indicator[]; budget: BudgetLine[]; budgetState: BudgetState;
  prov: Provenance;
}

export interface Step {
  id: string; code: string; title: string; intent: string | null;
  priority: number | null; initialPriority: number | null; origin: string | null;
  progressSource: 'direct' | 'derived';
  obligation: Obligation; assignment: Assignment; historicalNarrative: boolean;
  update: ItemUpdate | null;
  indicators: Indicator[]; budget: BudgetLine[]; budgetState: BudgetState;
  tracks: Track[];
  prov: Provenance;
}

export interface Action {
  id: string; code: string; title: string; spoc: string | null; order: number;
  update: ActionUpdate | null;
  indicators: Indicator[]; steps: Step[];
  prov: Provenance;
}

export interface Goal {
  id: string; code: number; title: string; champion: string | null;
  actions: Action[];
  prov: Provenance;
}

export interface PriorityChange {
  itemId: string; previous: number | null; next: number | null; effectiveDate: string; reason: string;
  prov: Provenance;
}

export type ReportingMode = 'structured' | 'narrative-only' | 'illustrative';

export interface Completeness {
  goals: number; actions: number; steps: number; tracks: number; indicators: number; budgetLines: number;
  itemUpdates: number; actionUpdates: number; indicatorResults: number;
}

export interface PeriodEnvelope {
  contractVersion: 2;
  schemaVersion: string;
  source: 'reporting-studio' | 'synthetic';
  dataClass: 'official' | 'demonstration';
  /** Schema 2.1.0. Only "production" may ever be activated by a receiver; anything else is a rehearsal. */
  environment?: 'production' | 'test';
  publication: {
    id: string;
    idempotencyKey: string;
    version: number;
    state: 'published';
    publishedAt: string;
    publishedBy: string;
    reissueReason: string | null;
  };
  period: {
    key: string; label: string; year: number; quarter: number;
    reportingMode: ReportingMode;
    /** The quarter's state in the Studio when the structure was captured. */
    institutionalState: string | null;
    /** Migrated narrative records on active items (counts only). */
    historicalNarrativeItems: number;
  };
  structureAsOf: string;
  scenario: { name: string; generatedAt: string } | null;
  checksum: { method: 'sha-256/json-body'; value: string };
  completeness: Completeness;
  body: { goals: Goal[]; priorityChanges: PriorityChange[] };
}

export const CONTRACT_VERSION = 2;
export const SCHEMA_VERSION = '2.1.0';
export const APPROVED_SCHEMA_VERSIONS = ['2.1.0', '2.0-demo.1'] as const;

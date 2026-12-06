/**
 * Synthetic layer: illustrative reported results for the demonstration. It holds no structure of its own:
 * every record points at an institutional identifier, and the assembler is the only place the two layers meet.
 */
import type { BlockerCategory, MilestoneState, ResultState, Status } from '../../contract/types';

export interface SynItemUpdate {
  status: Status; progressPct: number | null;
  blocker: { category: BlockerCategory; otherLabel: string | null; details: string; raisedInPeriod: string } | null;
  nextMilestone: string | null; milestonePeriod: string | null; submittedAt: string;
}
export interface SynActionUpdate { format: 'brief' | 'comprehensive'; status: Status; progressPct: number | null; challenges: string | null; submittedAt: string }
export interface SynIndicatorResult { state: ResultState; value: number | null; milestoneState: MilestoneState | null }
export interface SynPriorityChange { itemId: string; previous: number | null; next: number | null; effectiveDate: string; reason: string }

export interface SyntheticPublication {
  periodKey: string; version: number; publishedAt: string; publishedBy: string; reissueReason: string | null;
  itemUpdates: Record<string, SynItemUpdate>;
  actionUpdates: Record<string, SynActionUpdate>;
  indicatorResults: Record<string, SynIndicatorResult>;
  budgetExecution: Record<string, { allocated: number | null; utilized: number | null }>;
  priorityChanges: SynPriorityChange[];
}

export interface SyntheticLayer {
  layerType: 'healthcare-synthetic-scenario';
  layerVersion: 1;
  dataClass: 'synthetic';
  scenario: { name: string; generatedAt: string; seed: number };
  /** Checksum of the institutional structure this scenario was generated for. */
  structureChecksum: string;
  illustrativeTargets: Record<string, { condition: 'at_least' | 'at_most'; value: number; unit: string }>;
  publications: SyntheticPublication[];
}

// Synthetic people and records for the staging preview. No production account, name or figure appears here.
import { UNIT_IDS } from '@/lib/unit-config';
import type { AccessState } from './engine';
import type { Person } from './context';
import { backfill, emptyState } from './simulation';
export type { Person };
import type { PublishedPeriod } from './healthcare-feed';


export const PEOPLE: Person[] = [
  { id: 'nadia', name: 'Nadia Haddad', title: 'Strategic Planning Office · current administrator', legacy: { role: 'admin' } },
  { id: 'karim', name: 'Karim Mansour', title: 'Provost Office', legacy: { role: 'university_viewer' } },
  { id: 'board12', name: 'Board Member 12', title: 'Board of Trustees', legacy: { role: 'board_member' } },
  { id: 'rima', name: 'Rima Khoury', title: 'Pillar Champion', legacy: { role: 'pillar_champion' } },
  { id: 'gsr', name: 'GSR Office', title: 'Graduate Studies & Research', legacy: { role: 'unit_user', unit: 'GSR' } },
  { id: 'son', name: 'SON Office', title: 'School of Nursing', legacy: { role: 'unit_user', unit: 'SON' } },
  { id: 'samir', name: 'Samir Aoun', title: 'Healthcare executive', legacy: { role: 'healthcare_executive' } },
  { id: 'maya', name: 'Maya Saleh', title: 'Healthcare Strategy Office', legacy: { role: 'healthcare_admin' } },
  { id: 'layla', name: 'Layla Farah', title: 'Healthcare quality team', legacy: { role: 'healthcare_viewer' } },
  { id: 'former', name: 'Former Member', title: 'Left the institution', legacy: { role: 'board_member', active: false } },
  { id: 'omar', name: 'Omar Tabbara', title: 'New colleague · no access yet' },
];
export const PERSON = Object.fromEntries(PEOPLE.map((p) => [p.id, p])) as Record<string, Person>;
export const personName = (id: string | null) => (id ? PERSON[id]?.name ?? id : 'Migration');

export function initialState(): AccessState {
  const s = emptyState(PEOPLE.map((p) => p.id), UNIT_IDS, ['1', '2', '3']);
  backfill(s, PEOPLE.filter((p) => p.legacy).map((p) => ({ user: p.id, role: p.legacy!.role, unit: p.legacy!.unit, active: p.legacy!.active })));
  return s;
}

// Synthetic Healthcare published periods, in the shape of the provisional published-period interface.
const step = (code: string, title: string, status: 'Not Started' | 'In Progress' | 'Done' | 'Blocked', progressPct: number, riskFlag: 'None' | 'Low' | 'Medium' | 'High',
  budget: number, extra: Partial<PublishedPeriod['goals'][number]['actions'][number]['steps'][number]> = {}) =>
  ({ code, title, status, progressPct, riskFlag, budget: [{ year: 'FY26', amount: budget }, { year: 'FY27', amount: Math.round(budget * 0.6) }], ...extra });

function period(code: string, label: string, publishedAt: string, version: number, shift: number): PublishedPeriod {
  const p = (n: number) => Math.max(0, Math.min(100, n + shift));
  const st = (n: number): 'Not Started' | 'In Progress' | 'Done' => (p(n) >= 100 ? 'Done' : p(n) <= 0 ? 'Not Started' : 'In Progress');
  return {
    contractVersion: 1, source: 'synthetic',
    period: { code, label, status: 'published', publishedAt, version },
    goals: [
      { code: '1', title: 'Synthetic goal — Clinical excellence', champion: 'Champion A', actions: [
        { code: '1.1', title: 'Accreditation readiness', steps: [
          step('1.1.1', 'Complete mock survey', st(70), p(70), 'Low', 120000, { kpi: { label: 'Standards met', target: 95, actual: p(70) > 60 ? 88 : 61, unit: '%' } }),
          step('1.1.2', 'Close priority findings', st(35), p(35), 'Medium', 80000) ] },
        { code: '1.2', title: 'Patient experience programme', steps: [
          step('1.2.1', 'Launch discharge call-back', st(90), p(90), 'None', 45000, { kpi: { label: 'Call-back coverage', target: 80, actual: p(90) > 80 ? 76 : 40, unit: '%' } }),
          step('1.2.2', 'Bedside feedback tablets', 'Blocked', 20, 'High', 150000, { blocker: { category: 'Pending Decision', details: 'Vendor selection awaits committee decision', raisedIn: 'Q2 2026' } }) ] } ] },
      { code: '2', title: 'Synthetic goal — Workforce and culture', champion: 'Champion B', actions: [
        { code: '2.1', title: 'Nursing retention plan', steps: [
          step('2.1.1', 'Career ladder approved', st(100), p(100), 'None', 30000),
          step('2.1.2', 'Mentorship cohorts running', st(50), p(50), 'Low', 60000, { kpi: { label: 'Cohorts launched', target: 6, actual: p(50) > 40 ? 3 : 1, unit: 'cohorts' } }) ] } ] },
      { code: '3', title: 'Synthetic goal — Digital and data', champion: 'Champion C', actions: [
        { code: '3.1', title: 'Clinical data platform', steps: [
          step('3.1.1', 'Data governance charter', st(80), p(80), 'None', 25000),
          step('3.1.2', 'Integrate laboratory feed', st(15), p(15), 'Medium', 210000),
          step('3.1.3', 'Analytics workspace for departments', st(0), p(0), 'Low', 95000) ] },
        { code: '3.2', title: 'Telehealth expansion', steps: [
          step('3.2.1', 'Pilot in two clinics', st(60), p(60), 'Low', 70000, { kpi: { label: 'Virtual visits per month', target: 400, actual: p(60) > 50 ? 260 : 90, unit: 'visits' } }),
          step('3.2.2', 'Reimbursement agreement', 'Blocked', 10, 'High', 0, { blocker: { category: 'External Dependency', details: 'Awaiting payer agreement', raisedIn: 'Q1 2026' } }) ] } ] },
    ],
  };
}
export const SYNTHETIC_PERIODS: PublishedPeriod[] = [
  period('2026-Q1', 'Q1 2026', '2026-04-14T09:00:00Z', 1, -30),
  period('2026-Q2', 'Q2 2026', '2026-07-15T09:00:00Z', 2, -12),
  period('2026-Q3', 'Q3 2026', '2026-10-13T09:00:00Z', 1, 0),
];

// Everything "received" in the design preview: the three shown periods, the first issue of Q2 that was later
// replaced, a Q4 that is still a draft and a payload that breaks the contract. Only valid, newest versions are shown.
const draftQ4 = { ...period('2026-Q4', 'Q4 2026', '2027-01-12T09:00:00Z', 1, 8), period: { code: '2026-Q4', label: 'Q4 2026', status: 'draft', publishedAt: '2027-01-12T09:00:00Z', version: 1 } };
const broken = (() => { const p = JSON.parse(JSON.stringify(period('2026-Q3', 'Q3 2026', '2026-10-20T09:00:00Z', 2, 0))); p.goals[0].actions[0].steps[0].progressPct = 140; delete p.goals[0].actions[1].steps[1].blocker; return p; })();
export const SYNTHETIC_RECEIVED: unknown[] = [period('2026-Q2', 'Q2 2026', '2026-07-09T09:00:00Z', 1, -16), ...SYNTHETIC_PERIODS, draftQ4, broken];

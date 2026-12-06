import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ATTAINMENT_LABEL, BASIS, BUDGET_CLASSES, KPI_STATE_LABEL, PARTIAL_SHARE_LABEL, STATUS_ORDER } from '@/lib/healthcare/calc';
import DashboardGuideDrawer, { GUIDE_DISABLED } from './DashboardGuideDrawer';

/** The Guide states each method in the calculation module's own words, and covers every status, class and state. */
describe('Dashboard Guide matches the calculation module', () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.appendChild(host);
  act(() => { createRoot(host).render(<DashboardGuideDrawer open expanded onOpenChange={() => {}} />); });
  const html = document.body.innerHTML.replace(/&amp;/g, '&');
  it('carries the synthetic-data label', () => expect(document.body.querySelector('[data-testid="synthetic-mark"]')).not.toBeNull());
  it('lists every status, budget classification and indicator result state', () => {
    expect(document.body.querySelectorAll('[data-guide-status]').length).toBe(STATUS_ORDER.length);
    expect(document.body.querySelectorAll('[data-guide-budget]').length).toBe(BUDGET_CLASSES.length);
    expect(document.body.querySelectorAll('[data-guide-kpi]').length).toBe(Object.keys(KPI_STATE_LABEL).length);
  });
  it('states every method in the words of the calculation module', () => {
    const text = (document.body.textContent ?? '');
    for (const b of Object.values(BASIS)) expect(text.includes(b.method)).toBe(true);
    expect(html.length).toBeGreaterThan(5000);
  });
  it('names the three attainment bands and the share that separates them, as a demonstration convention', () => {
    const text = (document.body.textContent ?? '');
    for (const l of Object.values(ATTAINMENT_LABEL)) expect(text.includes(l)).toBe(true);
    expect(text.includes(`at least ${PARTIAL_SHARE_LABEL} of the way to the target`)).toBe(true);
    expect(text.includes('not an institutional rule')).toBe(true);
  });
  it('lists the disabled methods', () => expect(document.body.querySelectorAll('[data-guide-disabled]').length).toBe(GUIDE_DISABLED.length));
});

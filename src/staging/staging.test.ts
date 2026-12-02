import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { decideAccess } from '@/lib/route-access';
import type { UserRole } from '@/hooks/use-user-role';
import { destinationsFor, hubAddresses } from './destinations';
import { grant, scopes } from './engine';
import { initialState, PEOPLE, SYNTHETIC_PERIODS } from './synthetic';
import { periodProblems, publishedPeriods, scopedPeriod, summarize, type PublishedPeriod } from './healthcare-feed';

describe('gateway navigation equals today\'s page guard for every existing kind of account', () => {
  const s = initialState();
  const candidates = ['/admin', '/admin/healthcare-analysis', '/university', '/pillars', '/healthcare', ...s.units.flatMap((u) => [`/units/${u}`, `/units/${u}/evolution-lab`])];
  for (const p of PEOPLE.filter((x) => x.legacy)) {
    it(`${p.legacy!.role}${p.legacy!.unit ? ' ' + p.legacy!.unit : ''}${p.legacy!.active === false ? ' (inactive)' : ''}`, () => {
      const legacy = { role: p.legacy!.role, unitId: p.legacy!.unit ?? null, isActive: p.legacy!.active !== false } as UserRole;
      const today = candidates.filter((path) => decideAccess(legacy, path, path.startsWith('/units/') ? path.split('/')[2] : undefined).type === 'allow').sort();
      expect(hubAddresses(s, p.id).sort()).toEqual(today);
    });
  }
  it('an account without grants is offered nothing', () => expect(destinationsFor(s, 'omar')).toEqual([]));
  it('a person with University and Healthcare grants sees both workspaces and no administration', () => {
    const t = initialState(); t.settings.multiGrantEnabled = true;
    grant(t, 'nadia', 'layla', 'university_board_viewer', 'all', null, null, 'joins the Board');
    const d = destinationsFor(t, 'layla');
    expect([...new Set(d.map((x) => x.workspace))].sort()).toEqual(['healthcare', 'university']);
    expect(d.some((x) => x.section === 'administration')).toBe(false);
  });
  it('administration is independent per workspace', () => {
    expect(destinationsFor(s, 'maya').filter((d) => d.section === 'administration').map((d) => d.id)).toEqual(['a-healthcare']);
  });
});

describe('Healthcare published-period interface (provisional, synthetic)', () => {
  it('accepts the synthetic periods and refuses drafts, duplicates and malformed payloads', () => {
    for (const p of SYNTHETIC_PERIODS) expect(periodProblems(p)).toEqual([]);
    const base = SYNTHETIC_PERIODS[2]; const clone = () => JSON.parse(JSON.stringify(base));
    const draft = clone(); draft.period.status = 'draft'; expect(periodProblems(draft)).toContain('period is not published');
    const dup = clone(); dup.goals[0].actions[0].steps.push(dup.goals[0].actions[0].steps[0]); expect(periodProblems(dup).some((x) => x.startsWith('duplicate step'))).toBe(true);
    const bad = clone(); bad.goals[0].actions[0].steps[0].progressPct = 140; expect(periodProblems(bad).length).toBe(1);
    const blocked = clone(); delete blocked.goals[0].actions[1].steps[1].blocker; expect(periodProblems(blocked).length).toBe(1);
    expect(periodProblems(null)).toEqual(['not an object']); expect(periodProblems({ ...clone(), goals: [] })).toContain('no goals');
    const v2 = clone(); v2.period.version = 2;
    const offered = publishedPeriods([draft, base, v2, bad, ...SYNTHETIC_PERIODS.slice(0, 2)]);
    expect(offered.map((p) => `${p.period.code}v${p.period.version}`)).toEqual(['2026-Q1v1', '2026-Q2v2', '2026-Q3v2']);
  });
  it('gives a scoped caller only its goals, and nothing without a scope', () => {
    const p = SYNTHETIC_PERIODS[2];
    expect(scopedPeriod(p, [{ scopeType: 'all', scopeId: null }])).toBe(p);
    const one = scopedPeriod(p, [{ scopeType: 'hc_goal', scopeId: '3' }]) as PublishedPeriod;
    expect(one.goals.map((g) => g.code)).toEqual(['3']); expect(JSON.stringify(one)).not.toContain('Clinical excellence');
    expect(scopedPeriod(p, [])).toBeNull(); expect(scopedPeriod(p, [{ scopeType: 'unit', scopeId: 'GSR' }])).toBeNull();
    const s = initialState(); expect(scopedPeriod(p, scopes(s, 'gsr', 'healthcare.data.read'))).toBeNull();
    expect(scopedPeriod(p, scopes(s, 'samir', 'healthcare.data.read'))).toBe(p);
  });
  it('summaries are plain counts of what was published', () => {
    const m = summarize(SYNTHETIC_PERIODS[2]);
    expect(m.steps).toBe(11); expect(Object.values(m.status).reduce((a, b) => a + b, 0)).toBe(11); expect(m.blockers.length).toBe(m.status.Blocked);
  });
});

describe('staging isolation', () => {
  const files: string[] = [];
  const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)) files.push(p); } };
  walk(join(process.cwd(), 'src/staging'));
  it('no staging file reaches the backend, the sign-in session or a network address', () => {
    expect(files.length).toBeGreaterThan(8);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const banned of ['integrations/supabase', 'AuthContext', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'functions.invoke', 'https://', 'http://'])
        expect(src.includes(banned), `${f} contains ${banned}`).toBe(false);
    }
  });
  it('the staging route is registered only through the preview-host check', () => {
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(app).toMatch(/isPreviewHost\(\)\s*&&\s*<Route path="\/staging\/\*"/);
  });
});

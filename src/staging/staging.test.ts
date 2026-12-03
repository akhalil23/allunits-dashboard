import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { decideAccess } from '@/lib/route-access';
import type { UserRole } from '@/hooks/use-user-role';
import { destinationsFor, hubAddresses } from './destinations';
import { scopes } from './engine';
import { grant } from './simulation';
import { initialState, PEOPLE, SYNTHETIC_PERIODS, SYNTHETIC_RECEIVED } from './synthetic';
import { feedReceipts, periodChanges, periodProblems, publishedPeriods, replacedVersions, scopedPeriod, summarize, type PublishedPeriod } from './healthcare-feed';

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
  it('changes between two periods list only what differs, and nothing from a goal the caller may not see', () => {
    const [, q2, q3] = SYNTHETIC_PERIODS;
    expect(periodChanges(q3, q3)).toEqual([]);
    const all = periodChanges(q2, q3);
    expect(all.length).toBeGreaterThan(0);
    const flat = (p: PublishedPeriod) => new Map(p.goals.flatMap((g) => g.actions.flatMap((a) => a.steps.map((s) => [s.code, s] as const))));
    for (const c of all.filter((x) => x.kind === 'status')) { expect(flat(q2).get(c.step)!.status).toBe(c.from); expect(flat(q3).get(c.step)!.status).toBe(c.to); expect(c.from).not.toBe(c.to); }
    const one = (p: PublishedPeriod) => scopedPeriod(p, [{ scopeType: 'hc_goal', scopeId: '3' }]) as PublishedPeriod;
    const scoped = periodChanges(one(q2), one(q3));
    expect(scoped.every((c) => c.goal === '3')).toBe(true); expect(scoped).toEqual(all.filter((c) => c.goal === '3'));
    const gone = JSON.parse(JSON.stringify(q3)) as PublishedPeriod; const removed = gone.goals[0].actions[0].steps.pop()!;
    expect(periodChanges(q3, gone)).toEqual([{ step: removed.code, title: removed.title, goal: gone.goals[0].code, kind: 'removed step', from: removed.status }]);
  });
  it('the publication log says what was shown, replaced or refused, and the dashboard shows only the newest valid version', () => {
    const shown = publishedPeriods(SYNTHETIC_RECEIVED);
    expect(shown.map((p) => `${p.period.code}v${p.period.version}`)).toEqual(['2026-Q1v1', '2026-Q2v2', '2026-Q3v1']);
    expect(shown).toEqual(SYNTHETIC_PERIODS);
    const log = feedReceipts(SYNTHETIC_RECEIVED);
    expect(log.map((r) => `${r.code}v${r.version}:${r.state}`)).toEqual(['2026-Q1v1:shown', '2026-Q2v1:replaced', '2026-Q2v2:shown', '2026-Q3v1:shown', '2026-Q3v2:refused', '2026-Q4v1:refused']);
    expect(log.find((r) => r.code === '2026-Q4')!.reasons).toEqual(['period is not published']);
    expect(log.find((r) => r.code === '2026-Q3' && r.version === 2)!.reasons.length).toBe(2);
    expect(feedReceipts([null, 'x', {}]).every((r) => r.state === 'refused' && r.code === 'unknown')).toBe(true);
    expect(replacedVersions(SYNTHETIC_RECEIVED, shown[1]).map((p) => p.version)).toEqual([1]);
    expect(replacedVersions(SYNTHETIC_RECEIVED, shown[2])).toEqual([]);   // the broken version 2 never replaces the valid version 1
    expect(JSON.stringify(log)).not.toContain('Clinical excellence');   // receipts describe payloads, they never carry their content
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
  const isolated = files.filter((f) => f.includes('/staging/isolated/'));
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
  it('no synthetic staging file reaches a backend, the sign-in session or a network address', () => {
    const synthetic = files.filter((f) => !isolated.includes(f));
    expect(synthetic.length).toBeGreaterThan(8);
    for (const f of synthetic) {
      const src = readFileSync(f, 'utf8');
      for (const banned of ['integrations/supabase', 'AuthContext', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'functions.invoke', 'https://', 'http://'])
        expect(src.includes(banned), `${f} contains ${banned}`).toBe(false);
    }
  });
  it('the isolated mode can only reach the test harness: one request function, same-origin /__isolated paths, no address, no key, no stored session', () => {
    expect(isolated.map((f) => f.split('/staging/isolated/')[1]).sort()).toEqual(['IsolatedProvider.tsx', 'client.ts']);
    for (const f of isolated) {
      const src = readFileSync(f, 'utf8');
      for (const banned of ['integrations/supabase', 'AuthContext', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'functions.invoke', 'https://', 'http://', 'VITE_SUPABASE', 'apikey', 'createClient'])
        expect(src.includes(banned), `${f} contains ${banned}`).toBe(false);
    }
    const client = read('src/staging/isolated/client.ts');
    expect(client.match(/fetch\(/g)?.length).toBe(1);
    expect(client).toContain("const ROOT = '/__isolated';");
    expect(client).toMatch(/await fetch\(ROOT \+ path,/);
    expect(read('src/staging/isolated/IsolatedProvider.tsx').includes('fetch(')).toBe(false);
  });
  it('the isolated mode is switched on only by the harness, never by the project configuration', () => {
    expect(read('src/staging/StagingApp.tsx')).toMatch(/import\.meta\.env\.VITE_ISOLATED_STACK === '1' \? lazy\(\(\) => import\('\.\/isolated\/IsolatedProvider'\)\) : null/);
    for (const f of ['.env', '.env.production', '.env.development', 'vite.config.ts', 'index.html']) {
      let src = ''; try { src = read(f); } catch { /* file absent */ }
      expect(src.includes('ISOLATED'), `${f} mentions the isolated stack`).toBe(false);
      expect(src.includes('__isolated'), `${f} forwards the isolated path`).toBe(false);
    }
  });
  it('published builds contain no staging code: the only import is behind the development flag, and the route behind the preview-host check', () => {
    const app = read('src/App.tsx');
    expect(app).toMatch(/const StagingApp = import\.meta\.env\.DEV \? lazy\(\(\) => import\("\.\/staging\/StagingApp"\)\) : null;/);
    expect(app.match(/staging\//g)?.length).toBe(2);   // that import and the route path, nothing else
    expect(app).toMatch(/StagingApp && isPreviewHost\(\)\s*&&\s*<Route path="\/staging\/\*"/);
    // Nothing outside the staging folder imports from it.
    const outside: string[] = [];
    const walkAll = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) { if (!p.endsWith('/staging')) walkAll(p); } else if (/\.(ts|tsx)$/.test(f)) outside.push(p); } };
    walkAll(join(process.cwd(), 'src'));
    for (const f of outside) if (!f.endsWith('/App.tsx')) expect(/from ['"][^'"]*\/staging\//.test(readFileSync(f, 'utf8')), `${f} imports staging code`).toBe(false);
  });
});

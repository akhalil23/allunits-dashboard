/**
 * Healthcare V3 boundary (selective freeze, owner approval of 4 Dec 2026).
 * 1. Healthcare code imports from outside Healthcare only the listed shared parts.
 * 2. Nothing outside Healthcare imports Healthcare code, except the listed imports (the route table, and the
 *    SP Hub home page reading the Reporting Studio address).
 * 3. The V3 data path makes one backend call only: the access-controlled dataset delivery. Only the pilot
 *    reader (data.ts) and the delivery source (delivery/source.ts) may hold a backend client, no other
 *    Healthcare file imports the pilot reader, and no Healthcare file calls any other service.
 * 4. The only outside address in Healthcare code is the Reporting Studio link (studio-link.ts), opened in a
 *    new window; nothing is requested from it.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const SRC = join(ROOT, 'src');
const rel = (p: string) => relative(ROOT, p).split('\\').join('/');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'data' || !p.includes('healthcare')) walk(p, out); }
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const HEALTHCARE_DIRS = ['src/components/healthcare/', 'src/lib/healthcare/'];
const HEALTHCARE_FILES = ['src/pages/HealthcareDashboard.tsx', 'src/hooks/use-healthcare-advisor.ts'];
export const isHealthcare = (file: string) => HEALTHCARE_DIRS.some((d) => file.startsWith(d)) || HEALTHCARE_FILES.includes(file);

const PILOT_READER = 'src/lib/healthcare/data.ts';
/** Hands the signed-in session to the dataset reader; the only V3 file with a backend client. */
const DELIVERY_SOURCE = 'src/lib/healthcare/delivery/source.ts';
/** Holds the Reporting Studio address and nothing else that reaches a network. */
const STUDIO_LINK = 'src/lib/healthcare/studio-link.ts';
const BACKEND_HOLDERS = [PILOT_READER, DELIVERY_SOURCE];
const ALLOWED_OUTSIDE = [/^src\/components\/ui\//, /^src\/hooks\/use-theme(\.tsx?)?$/, /^src\/hooks\/use-mobile(\.tsx?)?$/, /^src\/hooks\/use-user-role(\.tsx?)?$/, /^src\/assets\//];
/**
 * In the Phase 2 release candidate the sidebar's role lookup is rewritten to the entitlement lookup by
 * security/phase2/cutover/derive_app.py (three lines of that one file). Allowed for that file only.
 */
const ALLOWED_OUTSIDE_FOR: Record<string, RegExp[]> = {
  'src/components/healthcare/HealthcareSidebar.tsx': [/^src\/hooks\/use-entitlements(\.tsx?)?$/, /^src\/lib\/entitlements(\.ts)?$/],
};
const BACKEND_CLIENT = /^src\/integrations\/supabase\/client(\.ts)?$/;
/** Existing imports of Healthcare code from outside Healthcare (baseline e813513). */
const ALLOWED_INBOUND: Record<string, RegExp> = {
  'src/App.tsx': /^src\/pages\/HealthcareDashboard(\.tsx)?$/,
  // SP Hub home page (owner approval of 6 Dec 2026): reads the Reporting Studio address from its one holder.
  'src/lib/hub-destinations.ts': /^src\/lib\/healthcare\/studio-link(\.ts)?$/,
  'src/test/hub-destinations.test.ts': /^src\/lib\/healthcare\/studio-link(\.ts)?$/,
};

const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|import\.meta\.glob\(\s*\[?\s*)['"`]([^'"`]+)['"`]/g;
/** Every import target of a file, as a project-relative path; packages are returned as null. */
export function importsOf(file: string, text: string): { spec: string; target: string | null }[] {
  const out: { spec: string; target: string | null }[] = [];
  for (const m of text.matchAll(SPEC)) {
    const spec = m[1];
    if (spec.startsWith('@/')) out.push({ spec, target: 'src/' + spec.slice(2) });
    else if (spec.startsWith('.') || spec.startsWith('/')) out.push({ spec, target: rel(normalize(join(dirname(join(ROOT, file)), spec))) });
    else out.push({ spec, target: null });
  }
  return out;
}

/** The one outside address allowed, in the one file allowed to hold it. */
const STUDIO_ADDRESS = 'https://sp-reporting-healthcare.lovable.app';
const NETWORK = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|supabase|functions\/v1|VITE_SUPABASE|https?:\/\/(?!www\.w3\.org)/;

export function boundaryProblems(files: { file: string; text: string }[]): string[] {
  const problems: string[] = [];
  for (const { file, text } of files) {
    const inside = isHealthcare(file);
    const isTest = /\.test\.tsx?$/.test(file);
    for (const { spec, target } of importsOf(file, text)) {
      if (target === null) continue;
      const toHealthcare = isHealthcare(target) || HEALTHCARE_FILES.some((f) => f.replace(/\.tsx?$/, '') === target);
      if (inside) {
        if (toHealthcare) {
          if (/^src\/lib\/healthcare\/testing\//.test(target) && !isTest) problems.push(`${file}: loads a TEST-ONLY fixture outside a test`);
          if (target.replace(/\.ts$/, '') === PILOT_READER.replace(/\.ts$/, '')) problems.push(`${file}: imports the pilot reader (${spec})`);
          continue;
        }
        if (BACKEND_CLIENT.test(target)) { if (!BACKEND_HOLDERS.includes(file)) problems.push(`${file}: backend client outside the pilot reader and the delivery source`); continue; }
        if (![...ALLOWED_OUTSIDE, ...(ALLOWED_OUTSIDE_FOR[file] ?? [])].some((r) => r.test(target))) problems.push(`${file}: imports ${spec}, which is outside Healthcare and not allowed`);
      } else if (toHealthcare) {
        const ok = ALLOWED_INBOUND[file];
        if (!ok || !ok.test(target)) problems.push(`${file}: imports Healthcare code (${spec})`);
      }
    }
    if (inside && !isTest && !BACKEND_HOLDERS.includes(file) && NETWORK.test(file === STUDIO_LINK ? text.split(STUDIO_ADDRESS).join('') : text)) problems.push(`${file}: network or backend reference in the V3 data path`);
  }
  return problems;
}

const SELF = 'src/lib/healthcare/import-boundary.test.ts';
const ALL = walk(SRC).map((p) => ({ file: rel(p), text: readFileSync(p, 'utf8') })).filter((f) => f.file !== SELF);

describe('Healthcare import boundary', () => {
  it('scans the whole application', () => {
    expect(ALL.length).toBeGreaterThan(100);
    expect(ALL.filter((f) => isHealthcare(f.file)).length).toBeGreaterThan(10);
  });
  it('has no boundary violation and no network call in the V3 data path', () => {
    expect(boundaryProblems(ALL)).toEqual([]);
  });
  it('detects each kind of violation (TEST-ONLY inputs)', () => {
    const p = (file: string, text: string) => boundaryProblems([{ file, text }]);
    expect(p('src/lib/healthcare/x.ts', "import { a } from '@/lib/unit-config';")).toHaveLength(1);
    expect(p('src/components/healthcare/x.tsx', "import { a } from '../executive/ExecutiveHeader';")).toHaveLength(1);
    expect(p('src/lib/healthcare/x.ts', "import { supabase } from '@/integrations/supabase/client';").length).toBeGreaterThan(0);
    expect(p('src/lib/healthcare/x.ts', "const r = await fetch('/x');")).toHaveLength(1);
    expect(p('src/lib/healthcare/x.ts', "import { fetchHealthcareDataset } from './data';")).toHaveLength(1);
    expect(p('src/pages/UniversityDashboard.tsx', "import { x } from '@/lib/healthcare/calc';")).toHaveLength(1);
    expect(p('src/components/healthcare/tabs/x.tsx', "import { testOnlyExport } from '@/lib/healthcare/testing/fixture';")).toHaveLength(1);
    expect(p('src/pages/UniversityDashboard.tsx', "const m = await import('../components/healthcare/KPICard');")).toHaveLength(1);
    expect(p('src/lib/healthcare/x.ts', "import { Card } from '@/components/ui/card'; import { useTheme } from '@/hooks/use-theme';")).toEqual([]);
    expect(p('src/App.tsx', 'import HealthcareDashboard from "./pages/HealthcareDashboard";')).toEqual([]);
    expect(p('src/components/healthcare/HealthcareSidebar.tsx', "import { useEntitlements } from '@/hooks/use-entitlements'; import { can } from '@/lib/entitlements';")).toEqual([]);
    expect(p('src/components/healthcare/HealthcareHeader.tsx', "import { useEntitlements } from '@/hooks/use-entitlements';")).toHaveLength(1);
    // delivery: the backend client only in the delivery source; the Studio address only in the link file
    expect(p('src/lib/healthcare/delivery/source.ts', "import { supabase } from '@/integrations/supabase/client';")).toEqual([]);
    expect(p('src/lib/healthcare/delivery/reader.ts', "import { supabase } from '@/integrations/supabase/client';").length).toBeGreaterThan(0);
    expect(p('src/lib/healthcare/studio-link.ts', "export const U = 'https://sp-reporting-healthcare.lovable.app';")).toEqual([]);
    expect(p('src/lib/healthcare/studio-link.ts', "export const U = 'https://example.org';")).toHaveLength(1);
    expect(p('src/components/healthcare/HealthcareSidebar.tsx', "const u = 'https://sp-reporting-healthcare.lovable.app';")).toHaveLength(1);
    expect(p('src/lib/healthcare/studio-link.ts', "await fetch('https://sp-reporting-healthcare.lovable.app');")).toHaveLength(1);
  });
});

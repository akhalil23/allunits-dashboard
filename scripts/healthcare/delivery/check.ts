/**
 * Healthcare V3 dataset delivery — isolated end-to-end check (run by run.sh after setup.sh; never touches production).
 * Uses the application's own reader and the same backend client library the browser uses, signing in as each
 * synthetic account through the local test gateway, against the candidate table and its access rule.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readDeliveredDataset, DATASET_TABLE, type DatasetClient } from '../../../src/lib/healthcare/delivery/reader';
import { loadInstitutionalStructure } from '../../../src/lib/healthcare/demo/institutional/load';
import { assembleDataset } from '../../../src/lib/healthcare/contract/assemble';

const GW = process.env.HC_GW ?? 'http://127.0.0.1:55597';
const DATA = process.env.HC_DATA ?? '/mnt/documents/sp-hub-2.0/healthcare-v3/delivery-dataset';
const keys = await (await fetch(`${GW}/test/keys`)).json() as { anon: string; service: string };
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const files = { structure: readFileSync(`${DATA}/institutional-structure.json`, 'utf8'), layer: readFileSync(`${DATA}/synthetic-scenario.json`, 'utf8') };

let pass = 0; const fails: string[] = [];
const ok = (name: string, cond: boolean, detail = '') => { if (cond) { pass++; console.log(`ok   ${name}`); } else { fails.push(name); console.log(`FAIL ${name} ${detail}`); } };
const fresh = () => createClient(GW, keys.anon, { auth: { persistSession: false, autoRefreshToken: false } });
const uid = (n: string) => { const h = createHash('md5').update(`authz-test-${n}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
/** A client carrying a signed session token of the synthetic account, exactly as the browser sends it. */
async function signedIn(user: string) {
  const t = await (await fetch(`${GW}/test/mint?user=${uid(user)}&ttl=600`)).json() as { access_token?: string } | null;
  if (!t?.access_token) throw new Error(`no session for ${user}`);
  return createClient(GW, keys.anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${t.access_token}` } } });
}
const assembled = (structure: unknown, layer: unknown) => {
  const l = loadInstitutionalStructure(structure); if (!l.ok) throw new Error('structure refused');
  const a = assembleDataset(l.structure, layer as never); if (!a.ok) throw new Error('assembly refused');
  return sha(JSON.stringify(a.dataset));
};
const expected = assembled(JSON.parse(files.structure), JSON.parse(files.layer));

// 1. Authorized roles receive the complete, byte-identical files and the identical assembled dataset
for (const u of ['t_admin', 't_hc_admin', 't_hc_exec', 't_hc_viewer']) {
  const r = await readDeliveredDataset(await signedIn(u) as unknown as DatasetClient);
  ok(`${u}: receives the dataset`, r.state === 'ready', JSON.stringify(r).slice(0, 200));
  if (r.state === 'ready') {
    ok(`${u}: files identical to the validated files`, r.checksums.institutional_structure === sha(files.structure) && r.checksums.synthetic_scenario === sha(files.layer));
    ok(`${u}: assembled dataset identical to the validated one`, assembled(r.structure, r.layer) === expected);
  }
}
// 2. Every other account receives nothing
for (const u of ['t_viewer', 't_board', 't_pillar', 't_unit_gsr', 't_unit_son', 't_norole', 't_nounit', 't_inactive', 't_inactive_admin']) {
  const state = (await readDeliveredDataset(await signedIn(u) as unknown as DatasetClient)).state;
  ok(`${u}: receives nothing`, state === 'unavailable', state);
}
// 3. No sign-in: refused outright, also for a count or a single column
{
  const anon = fresh();
  const r = await readDeliveredDataset(anon as unknown as DatasetClient);
  ok('visitor without sign-in: refused', r.state === 'error', JSON.stringify(r).slice(0, 120));
  const head = await anon.from(DATASET_TABLE).select('id', { count: 'exact', head: true });
  ok('visitor without sign-in: cannot even count', head.error !== null && head.count === null);
  const raw = await fetch(`${GW}/rest/v1/${DATASET_TABLE}?select=sha256`);
  ok('request without any key: refused', raw.status === 401);
}
// 4. Nobody can write through the application, authorized readers included
for (const u of ['t_admin', 't_hc_admin', 't_hc_exec', 't_unit_gsr']) {
  const c = await signedIn(u);
  const ins = await c.from(DATASET_TABLE).insert({ release_label: 'x', kind: 'synthetic_scenario', data_class: 'synthetic', content: '{}', sha256: sha('{}'), byte_length: 2, is_active: false });
  const upd = await c.from(DATASET_TABLE).update({ is_active: false }).eq('is_active', true).select('id');
  const del = await c.from(DATASET_TABLE).delete().eq('is_active', true).select('id');
  ok(`${u}: cannot add, change or remove files`, ins.error !== null && upd.error !== null && del.error !== null, `${ins.error?.code} ${upd.error?.code} ${del.error?.code}`);
}
// 5. Inactive files are invisible, and storage refuses altered or mislabelled content (service key = approved administrative path)
{
  const svc = createClient(GW, keys.service, { auth: { persistSession: false, autoRefreshToken: false } });
  const body = '{"old":true}';
  const add = await svc.from(DATASET_TABLE).insert({ release_label: 'older', kind: 'synthetic_scenario', data_class: 'synthetic', content: body, sha256: sha(body), byte_length: body.length, is_active: false }).select('id').single();
  ok('administrative path can store an inactive file', add.error === null, add.error?.message);
  const seen = await (await signedIn('t_hc_exec')).from(DATASET_TABLE).select('release_label');
  ok('readers see only the two active files', seen.data?.length === 2 && seen.data.every((r) => r.release_label === 'isolated-test'));
  const second = await svc.from(DATASET_TABLE).insert({ release_label: 'dup', kind: 'synthetic_scenario', data_class: 'synthetic', content: body, sha256: sha(body), byte_length: body.length, is_active: true });
  ok('a second active file of the same kind is refused', second.error !== null);
  const altered = await svc.from(DATASET_TABLE).insert({ release_label: 'bad', kind: 'synthetic_scenario', data_class: 'synthetic', content: body + ' ', sha256: sha(body), byte_length: body.length + 1, is_active: false });
  ok('content that does not match its checksum is refused', altered.error !== null);
  const mixed = await svc.from(DATASET_TABLE).insert({ release_label: 'bad', kind: 'institutional_structure', data_class: 'synthetic', content: body, sha256: sha(body), byte_length: body.length, is_active: false });
  ok('institutional content labelled synthetic is refused', mixed.error !== null);
  if (add.data) await svc.from(DATASET_TABLE).delete().eq('id', add.data.id);
}
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);

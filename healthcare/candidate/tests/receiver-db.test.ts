import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { fullSizePublication } from './full-size';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { processPublicationRequest, handlePublicationRequest, type PublicationStorage } from '../lib/receiver-logic';
import { Webhook } from 'standardwebhooks';
import { canonicalStringify } from '../../../src/lib/healthcare/contract/canonical';
import { obligations } from '../../../src/lib/healthcare/calc';
import type { PeriodEnvelope } from '../../../src/lib/healthcare/contract/types';
const fixtures = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/receiver.json'), 'utf8'));
const args = ['-h','127.0.0.1','-p','55532','-U','postgres','-d','hc_receiver_test','-v','ON_ERROR_STOP=1','-Atq'];
const env = { ...process.env }; for (const k of Object.keys(env)) if (k.startsWith('PG')) delete env[k];
const sql = (query: string) => execFileSync('psql', [...args,'-c',query], { env, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] }).trim();
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const asService = (s: string) => `SET ROLE service_role; ${s}`;
const storage: PublicationStorage = { async accept(e, raw) {
  const query = asService(`SELECT public.hc_receive_official_publication(${quote(JSON.stringify(e))}::jsonb,${quote(raw)})`);
  const stdout = await new Promise<string>((resolve,reject) => {
    const child=spawn('psql',args,{env}); let output='';
    child.stdout.on('data',d=>{output+=d;}); child.stderr.resume(); child.on('error',reject);
    child.on('close',code=>code===0?resolve(output):reject(new Error('isolated storage failure'))); child.stdin.end(query);
  });
  return JSON.parse(stdout.trim());
} };
const config = { secret: fixtures.signing.secret, environment: 'test' as const };
const signed = (e: PeriodEnvelope, secret = config.secret) => {
  const raw = canonicalStringify(e); const headers = { 'content-type': 'application/json', 'webhook-id': e.publication.idempotencyKey, 'webhook-timestamp': String(Math.floor(Date.now()/1000)), 'webhook-signature': new Webhook(secret, { format: 'raw' }).sign(e.publication.idempotencyKey,new Date(),raw) }; return { raw, headers };
};
const version = (n: number, base = 0): PeriodEnvelope => { const e = JSON.parse(fixtures.cases[base].request.body); e.publication.version=n; e.publication.id=`studio:${e.period.key}:v${n}`; e.publication.idempotencyKey=`${e.period.key}#v${n}`; e.publication.reissueReason=n>1?'Synthetic correction':null; return e; };
describe.skipIf(process.env.HC_INTEGRATION_DB !== '1')('Receiver against the isolated database', () => {
  beforeAll(() => { expect(sql('SELECT count(*) FROM hc_official_publications')).toBe('0'); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(fixtures.signing.clock)); });
  afterAll(() => vi.useRealTimers());
  for (const [index,c] of fixtures.cases.entries()) it(`signed fixture ${index+1}`, async () => {
    const res = await processPublicationRequest(c.request.body,c.request.headers,config,storage);
    expect(res.http).toBe(c.expected.http); expect(res.body).toMatchObject(c.expected.body);
  });
  it('records exactly two immutable versions, one current, with no activation', () => {
    expect(sql('SELECT count(*) FROM hc_official_publications')).toBe('2');
    expect(sql('SELECT version FROM hc_official_publications WHERE is_current')).toBe('2');
    expect(sql("SELECT value FROM hc_integration_settings WHERE key='official_mode_active'")).toBe('false');
  });
  it('denies direct service writes, end-user ingestion, and history mutation/deletion', () => {
    expect(() => sql(asService("UPDATE hc_official_publications SET checksum=repeat('0',64)"))).toThrow();
    expect(() => sql("SET ROLE authenticated; SELECT hc_receive_official_publication('{}','{}')")).toThrow();
    expect(() => sql("UPDATE hc_official_publications SET payload='{}'" )).toThrow();
    expect(() => sql('DELETE FROM hc_official_publications')).toThrow();
    expect(() => sql('DELETE FROM hc_publication_receipts')).toThrow();
  });
  it('concurrent identical requests produce one accepted and one replay, never two publications', async () => {
    const s = signed(version(3)); const results = await Promise.all([processPublicationRequest(s.raw,s.headers,config,storage),processPublicationRequest(s.raw,s.headers,config,storage)]);
    expect(results.map(r=>r.body.status).sort()).toEqual(['accepted','replayed']);
    expect(sql('SELECT count(*) FROM hc_official_publications WHERE version=3')).toBe('1');
  });
  it('storage failure and invalid correction retain version 3', async () => {
    const e = version(4); const s = signed(e);
    expect((await processPublicationRequest(s.raw,s.headers,config,{accept:async()=>{throw new Error('offline');}})).http).toBe(503);
    e.publication.reissueReason=null; const bad=signed(e);
    expect((await processPublicationRequest(bad.raw,bad.headers,config,storage)).http).toBe(422);
    expect(sql('SELECT version FROM hc_official_publications WHERE is_current')).toBe('3');
  });
  it('transaction failure after superseding does not remove last valid publication', () => {
    const e=version(4); e.publication.publishedAt='invalid'; e.structureAsOf='invalid'; const raw=canonicalStringify(e);
    expect(()=>sql(asService(`SELECT hc_receive_official_publication(${quote(raw)}::jsonb,${quote(raw)})`))).toThrow();
    expect(sql('SELECT version FROM hc_official_publications WHERE is_current')).toBe('3');
  });
  it('test activation refuses and leaves the gate off', () => {
    const e=version(3);
    expect(()=>sql(asService(`SELECT hc_set_official_mode(true,${quote(e.publication.idempotencyKey)},${quote(e.checksum.value)},'Test authorization')`))).toThrow();
    expect(sql("SELECT value FROM hc_integration_settings WHERE key='official_mode_active'")).toBe('false');
  });
  it('production acceptance stays inactive until explicit gated activation', async () => {
    sql("UPDATE hc_integration_settings SET value='production' WHERE key='receiver_environment'");
    const e=version(4,8); const s=signed(e); const prod={...config, environment:'production' as const};
    expect((await processPublicationRequest(s.raw,s.headers,prod,storage)).body.activated).toBe(false);
    expect(sql(asService(`SELECT hc_set_official_mode(true,${quote(e.publication.idempotencyKey)},${quote(e.checksum.value)},'Isolated owner authorization')`))).toBe('t');
    expect((await processPublicationRequest(s.raw,s.headers,prod,storage)).body.activated).toBe(true);
    expect(sql(asService(`SELECT hc_set_official_mode(false,NULL,NULL,'Isolated deactivation')`))).toBe('f');
  });
  it('full-size signed HTTP publication preserves all handover counts and both obligation models', async () => {
    const e=fullSizePublication(version(5,8)); const s=signed(e);
    expect(new TextEncoder().encode(s.raw).length).toBeGreaterThan(320000);
    expect(obligations(e,{},'leaf')).toHaveLength(142); expect(obligations(e,{},'step-and-track')).toHaveLength(156);
    expect(e.completeness).toMatchObject({goals:7,actions:21,steps:98,tracks:58,indicators:130,budgetLines:173});
    const response=await handlePublicationRequest(new Request('http://localhost/receiver',{method:'POST',headers:s.headers,body:s.raw}),{...config,environment:'production'},storage);
    expect(response.status).toBe(200); expect((await response.json()).activated).toBe(false);
    expect(sql("SELECT payload->'completeness'->>'steps' FROM hc_official_publications WHERE is_current")).toBe('98');
  });
  it('Healthcare roles read official data only after activation; receipts are administrator-only', () => {
    const e=fullSizePublication(version(5,8));
    sql(asService(`SELECT hc_set_official_mode(true,${quote(e.publication.idempotencyKey)},${quote(e.checksum.value)},'Isolated access check')`));
    for (const role of ['admin','healthcare_admin','healthcare_executive','healthcare_viewer','unit_user','board_member','pillar_champion','university_viewer']) {
      const uid=sql(`SELECT user_id FROM public.user_roles WHERE role=${quote(role)} AND public.get_user_is_active(user_id) ORDER BY user_id LIMIT 1`);
      expect(uid).not.toBe('');
      const asUser=(q:string)=>`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims',${quote(JSON.stringify({sub:uid,role:'authenticated'}))},true); ${q}; ROLLBACK;`;
      const count=(q:string)=>sql(asUser(q)).split('\n').at(-1);
      const allowed=['admin','healthcare_admin','healthcare_executive','healthcare_viewer'].includes(role);
      expect(count("SELECT count(*) FROM hc_official_publications WHERE is_current")).toBe(allowed?'1':'0');
      expect(count("SELECT count(*) FROM hc_official_publications WHERE environment='test'")).toBe('0');
      expect(Number(count('SELECT count(*) FROM hc_publication_receipts'))>0).toBe(role==='admin');
      expect(count('SELECT count(*) FROM hc_integration_settings')).toBe(allowed?'1':'0');
    }
    expect(()=>sql('SET ROLE anon; SELECT * FROM hc_official_publications')).toThrow();
    sql(asService(`SELECT hc_set_official_mode(false,NULL,NULL,'Isolated access check complete')`));
  });
  it('the database accepts an open quarter and refuses a quarter that has not opened', () => {
    const call=(e:PeriodEnvelope)=>{ const raw=canonicalStringify(e); return JSON.parse(sql(asService(`SELECT hc_receive_official_publication(${quote(raw)}::jsonb,${quote(raw)})`)).split('\n').at(-1)!); };
    const upcoming=version(6,8); upcoming.period.institutionalState='not_open';
    expect(call(upcoming)).toMatchObject({status:'refused',code:'invalid_publication'});
    const open=version(6,8); open.period.institutionalState='open';
    expect(call(open)).toMatchObject({status:'accepted',version:6});
    expect(sql('SELECT version FROM hc_official_publications WHERE is_current')).toBe('6');
  });
  it('bounded stream refuses over 5 MB without signature or storage work', async () => {
    let called=false; const huge=new Request('http://localhost/receiver',{method:'POST',body:' '.repeat(5242881)});
    const response=await handlePublicationRequest(huge,config,{accept:async()=>{called=true; return {};}});
    expect(response.status).toBe(413); expect(called).toBe(false);
  });
});

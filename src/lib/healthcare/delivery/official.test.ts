import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readDeliveredDataset, type DatasetClient } from './reader';
import { contextForDelivery } from '../HealthcareDataProvider';
import { selectPeriod } from '../contract/period-selection';
import { blockerAging, blockerDurationKnown, signals, namedList } from '../calc';
import type { PeriodEnvelope } from '../contract/types';
import { answer } from '../advisor/engine';
import { validatePeriod } from '../contract/validate';
import { canonicalStringify } from '../contract/canonical';
import { sha256Hex } from '../contract/sha256';
const fixtures=JSON.parse(readFileSync(resolve(__dirname,'../../../../healthcare/candidate/tests/fixtures/receiver.json'),'utf8'));
const publication=():PeriodEnvelope=>JSON.parse(fixtures.cases[8].request.body);
const row=(p:PeriodEnvelope)=>({period_key:p.period.key,version:p.publication.version,checksum:p.checksum.value,payload:p});
const client=(settings:unknown,pubs:unknown,error:{message:string;code?:string}|null=null,seen:string[]=[]):DatasetClient=>({from:t=>({select:()=>({eq:async()=>{seen.push(t);return {data:t==='hc_integration_settings'?settings:pubs,error};}})})});
const active=[{key:'official_mode_active',value:'true'}];
describe('Official Healthcare delivery rules',()=>{
  it('reads only official publications after activation, never the demonstration table',async()=>{
    const seen:string[]=[]; const p=publication(); const result=await readDeliveredDataset(client(active,[row(p)],null,seen));
    expect(result).toMatchObject({state:'ready',mode:'official',periods:[p]}); expect(seen).toEqual(['hc_integration_settings','hc_official_publications']);
    expect(contextForDelivery(result)).toMatchObject({state:'ready',mode:'official',scenario:null});
  });
  it('activation state failure never falls back to synthetic data',async()=>{
    const seen:string[]=[];expect((await readDeliveredDataset(client(null,[],{message:'offline'},seen))).state).toBe('error');expect(seen).toEqual(['hc_integration_settings']);
  });
  it('only explicit missing-table errors permit legacy delivery before the migration',async()=>{
    const seen:string[]=[];
    const legacy:DatasetClient={from:t=>({select:()=>({eq:async()=>{seen.push(t);return t==='hc_integration_settings'?{data:null,error:{message:'missing table',code:'PGRST205'}}:{data:[],error:null};}})})};
    expect(await readDeliveredDataset(legacy)).toEqual({state:'unavailable'});expect(seen).toEqual(['hc_integration_settings','hc_v3_dataset_files']);
    expect((await readDeliveredDataset(client(null,[],{message:'permission denied',code:'42501'}))).state).toBe('error');
  });
  it('official test publications are refused',async()=>{
    const p=publication();p.environment='test';expect((await readDeliveredDataset(client(active,[row(p)]))).state).toBe('refused');
  });
  it('stored metadata and body checksum must agree',async()=>{
    const p=publication();expect((await readDeliveredDataset(client(active,[{...row(p),checksum:'0'.repeat(64)}]))).state).toBe('refused');
    p.body.goals[0].title='Altered synthetic test';expect((await readDeliveredDataset(client(active,[row(p)]))).state).toBe('refused');
  });
  it('active mode without a publication has an explicit empty official state',async()=>{
    expect(contextForDelivery(await readDeliveredDataset(client(active,[])))).toMatchObject({state:'ready',mode:'official',periods:[]});
  });
  it('an explicitly selected unpublished quarter never substitutes any other quarter',()=>{
    expect(selectPeriod([publication()],'2099-Q4',true,'2099-Q4')).toEqual({env:null,previous:null});
  });
  it('official default opens the latest period and comparisons require consecutive quarters',()=>{
    const p=publication(); const next=publication();next.period={...next.period,key:'2100-Q2',year:2100,quarter:2};
    expect(selectPeriod([p,next],null,true,p.period.key)).toEqual({env:next,previous:null});
  });
  it('official blockers retain category but never claim a first-raised quarter or duration',()=>{
    const p=publication();for(const g of p.body.goals)for(const a of g.actions)for(const s of a.steps)if(s.update?.blocker)s.update.blocker.raisedInPeriod='2090-Q1';
    expect(blockerDurationKnown(p)).toBe(false);expect(blockerAging(p)).toEqual([]);
    expect(signals(p,null).attention).toEqual([]);
    expect(Object.values(namedList('blockers',p,null)?.reasons??{}).some(x=>x.includes('standing'))).toBe(false);
  });
  it('demonstration Advisor refuses official calculation requests',()=>{
    expect(answer('What is progress?',{env:publication(),previous:null,scope:{},model:'leaf'}).topic).toBe('official_unavailable');
  });
  it('unknown narrative fields are refused even with a valid checksum',()=>{
    const p=publication(); Object.assign(p.body.goals[0],{reporterEmail:'synthetic@example.invalid'});p.checksum.value=sha256Hex(canonicalStringify(p.body));expect(validatePeriod(p).length).toBeGreaterThan(0);
  });
  it('confidential blocker details are never accepted as official data',()=>{
    const p=publication();for(const g of p.body.goals)for(const a of g.actions)for(const s of a.steps)if(s.update?.blocker)s.update.blocker.details='Synthetic confidential test';
    p.checksum.value=sha256Hex(canonicalStringify(p.body));expect(validatePeriod(p).length).toBeGreaterThan(0);
  });
});

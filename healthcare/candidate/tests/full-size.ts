/** Synthetic-only full structure stress case; matches the handover's counts, not institutional content. */
import type { PeriodEnvelope, Step, Track, Indicator, BudgetLine } from '../../../src/lib/healthcare/contract/types';
import { canonicalStringify } from '../../../src/lib/healthcare/contract/canonical';
import { sha256Hex } from '../../../src/lib/healthcare/contract/sha256';
export function fullSizePublication(seed: PeriodEnvelope): PeriodEnvelope {
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)); const e=clone(seed);
  const g=e.body.goals[0], a=g.actions[0], s=a.steps[0], t=s.tracks[0] ?? a.steps.flatMap(x=>x.tracks)[0];
  const ind=a.indicators[0], line=a.steps.flatMap(x=>x.budget)[0];
  if (!t || !ind || !line) throw new Error('Synthetic seed incomplete');
  let stepCount=0,trackCount=0,indicatorCount=0,budgetCount=0;
  const indicator=(level: Indicator['level']): Indicator => { const x=clone(ind); x.id=`indicator-${++indicatorCount}`; x.level=level; return x; };
  const budget=(recordedAt: BudgetLine['recordedAt']): BudgetLine => {const x=clone(line); x.id=`budget-${++budgetCount}`;x.recordedAt=recordedAt;return x;};
  e.body.goals=Array.from({length:7},(_,gi)=>({...clone(g),id:`goal-${gi}`,code:gi+1,title:`Synthetic goal ${gi+1}`,actions:Array.from({length:3},(_,ai)=>{
    const actionIndex=gi*3+ai;
    const update=clone(a.update); if (update) update.summary='Synthetic authorized summary. '.repeat(64);
    return {...clone(a),update,id:`action-${actionIndex}`,code:`${gi+1}.${ai+1}`,order:ai,indicators:[indicator('action')],steps:Array.from({length:Math.floor(98/21)+(actionIndex<98%21?1:0)},()=>{
      const n=stepCount++; const tracks: Track[]=n<14?Array.from({length:n<2?5:4},()=>{ const ti=trackCount++; return {...clone(t),id:`track-${ti}`,code:`T${ti}`,title:`Synthetic track ${ti}`,budget:[budget('track')],budgetState:'recorded',indicators:ti<11?[indicator('track')]:[],update:clone(s.update),obligation:{leafModel:true,stepAndTrackModel:true}}; }):[];
      return {...clone(s),id:`step-${n}`,code:`S${n}`,title:`Synthetic step ${n}`,tracks,obligation:{leafModel:tracks.length===0,stepAndTrackModel:true},indicators:[indicator('step')],budget:[budget('step'),...(n<17?[budget('step')]:[])],budgetState:'recorded'} as Step;
    })};
  })}));
  e.body.priorityChanges=[];
  e.completeness={goals:7,actions:21,steps:98,tracks:58,indicators:130,budgetLines:173,itemUpdates:156,actionUpdates:21,indicatorResults:130};
  e.checksum.value=sha256Hex(canonicalStringify(e.body));return e;
}

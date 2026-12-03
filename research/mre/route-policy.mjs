// Research policy only. No risk, quality or causality overrides.
import {PROFILES,createContinuation} from './continuation-ablation.mjs';
import {createReversal} from './reversal-route.mjs';
import {createRouteController} from './route-controller.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const keys=(x,expected)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===expected.slice().sort().join(',');
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function validatePolicy(p){
 need(keys(p,['schemaVersion','continuation','reversal'])&&p.schemaVersion===1,'policy schema');
 need(keys(p.continuation,['profile','maxBars'])&&Object.hasOwn(PROFILES,p.continuation.profile)&&integer(p.continuation.maxBars,4,48),'continuation policy');
 need(keys(p.reversal,['maxBars','detailEveryBars'])&&integer(p.reversal.maxBars,2,24)&&integer(p.reversal.detailEveryBars,1,4)&&p.reversal.detailEveryBars<p.reversal.maxBars,'reversal policy');
 return Object.freeze({schemaVersion:1,continuation:Object.freeze({profile:p.continuation.profile,maxBars:p.continuation.maxBars}),reversal:Object.freeze({maxBars:p.reversal.maxBars,detailEveryBars:p.reversal.detailEveryBars})});
}
const policy=(profile='EXACT_ORDERED',c=24,r=12,detail=1)=>validatePolicy({schemaVersion:1,continuation:{profile,maxBars:c},reversal:{maxBars:r,detailEveryBars:detail}});
export const RESEARCH_POLICIES=Object.freeze({
 BASELINE:policy(),
 SHORTER_HORIZON:policy('EXACT_ORDERED',12,6),
 FLEXIBLE_CONTINUATION:policy('BUFFER_COMPOSITE'),
 SPACED_REVERSAL_DETAIL:policy('EXACT_ORDERED',24,12,2)
});
export function createConfiguredController(symbol,raw=RESEARCH_POLICIES.BASELINE){
 const p=validatePolicy(raw);
 const policyKey=JSON.stringify(p);
 const core=createRouteController(symbol,[
  {id:'continuation',trigger:'BOS',preemptsOpposite:false,create:s=>createContinuation(s,p.continuation.profile,{maxBars:p.continuation.maxBars})},
  {id:'reversal',trigger:'CHOCH',preemptsOpposite:true,create:s=>createReversal(s,p.reversal)}
 ]);
 return Object.freeze({policy:p,policyKey,step:(f,ask)=>({...core.step(f,ask),policyKey})});
}

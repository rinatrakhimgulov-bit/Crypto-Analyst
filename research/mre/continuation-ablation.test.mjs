import assert from 'node:assert/strict';
import {createContinuation as baseline,STEP} from './continuation-route.mjs';
import {createContinuation,PROFILES} from './continuation-ablation.mjs';
const start=Date.UTC(2025,0,1),scope={symbol:'X',timeframe:'4h'};
const f=(i,close,low=close-1,high=close+1,events=[],structure='UP',priorATR=8)=>({symbol:'X',asOf:start+i*STEP,valid:true,close,low,high,structure,priorATR,events:events.map(e=>({...e,scope,availableAt:start+i*STEP})),levelFor:()=>100});
const seed={type:'BOS',direction:'UP',eventId:'seed'};
const ans=q=>({status:'VALID',symbol:q.symbol,timeframe:q.timeframe,asOf:q.asOf,structure:'UP',events:[{type:'BOS',direction:'UP',scope:{symbol:'X',timeframe:'1h'},eventId:'detail',availableAt:q.asOf}]});
const run=(p,frames,ask=ans)=>{const m=createContinuation('X',p);return frames.map(x=>m.step(x,ask))};
const seq=[f(0,110,108,111,[seed]),f(1,106),f(2,102,99,104),f(3,105)];
const shape=r=>({active:r.active?.stage??null,transitions:r.transitions.map(t=>[t.from,t.to,t.reason,t.asOf,t.refs]),detail:r.detail,suppressed:r.suppressed,sameBarContact:r.sameBarContact,decision:r.decision});
const original=baseline('X');assert.deepEqual(run('EXACT_ORDERED',seq).map(shape),seq.map(x=>shape(original.step(x,ans))));
const same=[seq[0],f(1,102,99,104),f(2,105)];
assert.equal(run('EXACT_ORDERED',same)[1].active.stage,'PULLBACK_OBSERVED');
const c=run('EXACT_COMPOSITE',same);assert.deepEqual(c[1].transitions.map(t=>t.to),['PULLBACK_OBSERVED','LEVEL_CONTACT']);assert.equal(c[1].detail,null);assert.equal(c[2].transitions[0].to,'ASSESSED');
const tol=[seq[0],f(1,106),f(2,99,98,101,[],'UP',100),f(3,104)];
assert.equal(run('EXACT_ORDERED',tol)[2].transitions[0].to,'INVALIDATED');
const t=run('BUFFER_ORDERED',tol);assert.equal(t[2].active.stage,'LEVEL_CONTACT');assert.equal(t[2].active.buffer,2);assert.equal(t[3].transitions[0].to,'ASSESSED');
assert.equal(run('BUFFER_ORDERED',[seq[0],f(1,97)])[1].transitions[0].reason,'CLOSE_BEYOND_FROZEN_LEVEL');
for(const p of Object.keys(PROFILES)){
 const a=run(p,seq);
 for(let i=1;i<=seq.length;i++)assert.deepEqual(run(p,seq.slice(0,i)),a.slice(0,i));
 assert.ok(a.every(x=>x.decision==='WAIT'&&!x.decisionAuthority));
 assert.equal(run(p,[seq[0],f(1,106,105,107,[{type:'CHOCH',direction:'DOWN',eventId:'opp'}])])[1].transitions[0].reason,'OPPOSITE_CHOCH');
 assert.equal(run(p,seq,()=>({status:'BLOCKED'})).at(-1).transitions[0].reason,'DETAIL_DATA_BLOCKED');
 assert.throws(()=>run(p,seq,q=>({...ans(q),asOf:q.asOf+1})),/scope/);
}
assert.throws(()=>createContinuation('X','UNKNOWN'),/profile/);
console.log('PASS frozen 2x2 ablation: baseline parity, co-observed contact, frozen ATR buffer, hard vetoes, prefix invariance');

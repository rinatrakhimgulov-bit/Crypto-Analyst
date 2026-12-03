import assert from 'node:assert/strict';
import {createDispatcher} from './dispatcher.mjs';
const frame={snapshotId:'s1',symbol:'BTC',timeframe:'4h',asOf:100,qualityValid:true,data:{n:2}};
const result=(f,value)=>({status:'VALID',snapshotId:f.snapshotId,symbol:f.symbol,timeframe:f.timeframe,asOf:f.asOf,value});
const mod=(id,deps,run,version='1')=>({id,version,dependencies:deps,run});
const registry=[
 mod('A',[],f=>result(f,{n:f.data.n})),
 mod('B',['A'],(f,d)=>result(f,{n:d.A.n*2})),
 mod('C',['A','B'],(f,d)=>result(f,{n:d.A.n+d.B.n})),
 mod('UNUSED',[],()=>{throw Error('must not execute')})
];
const d=createDispatcher(registry),s=d.openFrame(frame);
assert.equal(s.request('C').value.n,6);
assert.deepEqual(s.trace().filter(x=>x.action==='RUN').map(x=>x.id),['A','B','C']);
assert.equal(s.request('C').value.n,6);assert.equal(s.request('A').value.n,2);
assert.equal(s.trace().filter(x=>x.action==='RUN').length,3);
assert.ok(Object.isFrozen(s.request('C').value));
assert.equal(s.decisionAuthority,false);
assert.throws(()=>s.request('UNKNOWN'),/unknown module/);
const b=d.openFrame({...frame,qualityValid:false});assert.equal(b.request('C').reason,'QUALITY_GATE');assert.equal(b.trace().filter(x=>x.action==='RUN').length,0);
const f=d.openFrame({...frame,snapshotId:'s2',data:{n:3}});assert.equal(f.request('C').value.n,9);
const replaced=createDispatcher([mod('A',[],f=>result(f,{n:5}),'2'),...registry.slice(1)]).openFrame(frame);
assert.equal(replaced.request('C').value.n,15);assert.equal(replaced.request('A').version,'2');
assert.throws(()=>createDispatcher([mod('A',['B'],()=>{}),mod('B',['A'],()=>{})]),/cycle/);
assert.throws(()=>createDispatcher([mod('A',['B'],()=>{})]),/unknown dependency/);
assert.throws(()=>createDispatcher([registry[0],registry[0]]),/duplicate module/);
const faulty=createDispatcher([mod('A',[],()=>{throw Error('boom')}),registry[1],registry[2]]).openFrame(frame);
assert.equal(faulty.request('C').status,'BLOCKED');assert.equal(faulty.trace().filter(x=>x.action==='RUN').length,1);
assert.match(faulty.request('A').reason,/boom/);
const wrong=createDispatcher([mod('A',[],f=>({...result(f,{n:2}),asOf:101})),registry[1]]).openFrame(frame);
assert.equal(wrong.request('B').status,'BLOCKED');assert.match(wrong.request('A').reason,/scope/);
const raw={...frame,data:{n:7}},frozen=d.openFrame(raw);raw.data.n=99;assert.equal(frozen.request('A').value.n,7);
for(let i=1;i<=200;i++){
 const x=d.openFrame({...frame,asOf:100+i,data:{n:i}}),y=d.openFrame({...frame,asOf:100+i,data:{n:i}});
 x.request('A');x.request('B');assert.deepEqual(x.request('C'),y.request('C'));
 assert.equal(x.trace().filter(t=>t.action==='RUN').length,3);
}
console.log('PASS MRE dispatcher: dependency ordering, cycle rejection, frame cache, replaceability, unused modules, failure propagation, scope and 200 request-order fixtures');

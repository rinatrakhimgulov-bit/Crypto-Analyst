import {inspectCoreHealth} from './core-health.mjs';
function runHealthTests(inspect){
 const at=Date.UTC(2025,1,3)+1000,scope='test:BTC';
 const steps={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000,'5m':300000};
 const close=tf=>Math.floor((at-500)/steps[tf])*steps[tf];
 const valid=()=>({status:'VALID'});
 const frame=(tf,structure)=>({tf,scope,at,closedAt:close(tf),status:'VALID',structure,move:{efficiency:.35,volumeAvailable:true},a:{...valid(),pivots:[{available_at_ms:at-500}]},b:valid(),c:{...valid(),events:[{available_at_ms:at-500}]},d:valid(),regime:valid()});
 function fixture(){return {scope,at,large:{scope,status:'VALID',analysis_as_of_ms:at,globalTrend:'UP',price:100,referenceAt:at-500,frames:Object.fromEntries(['1d','4h','1h'].map(tf=>[tf,{structure:'UP',closedAt:close(tf),zoneStatus:'VALID',rayStatus:'VALID',regime:'TREND'}]))},small:{scope,at,status:'VALID',allowed:'LONG',sequence:{gap:false},local15:frame('15m','DOWN'),local5:frame('5m','UP')}};}
 let count=0;const check=(condition,label)=>{if(!condition)throw Error(label);};
 const test=(label,edit,verify)=>{const f=fixture();edit(f);const before=JSON.stringify(f);const r=inspect(f);check(verify(r),label);check(JSON.stringify(f)===before,label+' mutated');count++;};
 test('healthy with opposing local directions',()=>{},r=>r.assessment==='HEALTHY'&&r.decisionReadiness==='TECHNICALLY_ELIGIBLE'&&r.decision_authority==='NONE');
 test('missing small',x=>delete x.small,r=>r.health.large==='HEALTHY'&&r.health.small==='BLOCKED'&&r.decisionReadiness==='WAIT');
 test('missing parent',x=>delete x.large,r=>r.health.large==='BLOCKED'&&r.health.small==='HEALTHY');
 test('invalid 5m regime and no volume',x=>{x.small.local5.regime.status='INVALID';x.small.local5.move.volumeAvailable=false;},r=>r.health.large==='HEALTHY'&&r.health.small==='DEGRADED'&&r.decisionReadiness==='WAIT');
 test('stale observation',x=>x.now=at+30001,r=>r.health.system==='BLOCKED');
 test('future observation',x=>x.now=at-1,r=>r.health.system==='BLOCKED');
 test('stale reference',x=>x.large.referenceAt=at-900001,r=>r.health.large==='BLOCKED');
 test('future reference',x=>x.large.referenceAt=at+1,r=>r.health.large==='BLOCKED');
 test('cross scope',x=>x.small.local5.scope='other',r=>r.health.small==='BLOCKED'&&r.health.large==='HEALTHY');
 test('stale 5m',x=>x.small.local5.closedAt-=300000,r=>r.health.small==='BLOCKED');
 test('future 15m',x=>x.small.local15.closedAt+=900000,r=>r.health.small==='BLOCKED');
 test('gap',x=>x.small.sequence.gap=true,r=>r.health.small==='BLOCKED');
 test('future evidence',x=>x.small.local5.c.events[0].available_at_ms=at+1,r=>r.health.small==='BLOCKED');
 test('direction mismatch',x=>x.small.allowed='SHORT',r=>r.health.interface==='BLOCKED');
 test('unknown global',x=>{x.large.globalTrend='UNESTABLISHED';x.large.frames['1d'].structure='UNESTABLISHED';x.small.allowed=null;},r=>r.assessment==='HEALTHY'&&r.decisionReadiness==='WAIT');
 test('lower frame leak',x=>x.large.frames['5m']={},r=>r.health.large==='BLOCKED');
 test('daily inconsistency',x=>x.large.frames['1d'].structure='DOWN',r=>r.health.large==='BLOCKED');
 test('missing structural module',x=>delete x.small.local5.c,r=>r.health.small==='BLOCKED');
 test('invalid efficiency',x=>x.small.local5.move.efficiency=2,r=>r.health.small==='BLOCKED');
 test('stale parent cutoff',x=>x.large.analysis_as_of_ms-=300000,r=>r.health.large==='BLOCKED');
 return count;
}
console.log('CORE_HEALTH_TESTS '+runHealthTests(inspectCoreHealth)+' passed');

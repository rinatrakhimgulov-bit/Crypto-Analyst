import assert from 'node:assert/strict';
const roles=new Set(['SUPPORT','RESISTANCE']);
const good=(x)=>Number.isFinite(x)&&x>0;
const time=(x)=>Number.isSafeInteger(x);
function zone({id,role,lower,upper,knownAt,visibleAt,touches=null,lastTouchAt=null},at){
 assert.ok(typeof id==='string'&&id&&roles.has(role)&&good(lower)&&good(upper)&&lower<=upper,'ZONE_GEOMETRY');
 assert.ok(time(knownAt)&&time(visibleAt)&&knownAt<=visibleAt&&visibleAt<=at,'ZONE_CAUSALITY');
 assert.ok(touches===null||(Number.isInteger(touches)&&touches>=2),'TOUCH_COUNT');
 assert.ok(lastTouchAt===null||(time(lastTouchAt)&&lastTouchAt<=knownAt),'TOUCH_TIME');
 return {id,role,lower,upper,knownAt,visibleAt,touches,lastTouchAt};
}
function unique(a){assert.equal(new Set(a.map(x=>x.id)).size,a.length,'DUPLICATE_ZONE');return a}
export function rawZones(r,at){
 assert.equal(r.status,'VALID');assert.equal(r.analysis_as_of_ms,at);
 return unique(r.zones.map(z=>{
  assert.equal(z.evidence_status,'CONFIRMED_CLUSTER');assert.ok(z.first_visible_at_ms<=at&&z.first_visible_at_ms>=z.available_at_ms);
  return zone({id:z.zone_id,role:z.role,lower:z.lower_bound,upper:z.upper_bound,knownAt:z.available_at_ms,visibleAt:z.projection_visible_from_ms,touches:z.touch_count,lastTouchAt:z.last_touch_time_ms},at)
 }));
}
export function projectedZones(r,at){
 assert.equal(r.status,'VALID');
 return unique(r.zones.map(z=>zone({id:z.id,role:z.role,lower:z.lower_bound,upper:z.upper_bound,knownAt:z.evidence_available_at_ms,visibleAt:z.visible_from_ms},at)));
}
// Candidate-time geometry, independent of next open. Roles are original classifications, not proven active obstacles.
export function describe(zones,price,target,side){
 assert.ok(good(price)&&good(target)&&['LONG','SHORT'].includes(side));
 const d=side==='LONG'?1:-1;assert.ok(d*(target-price)>0,'TARGET_DIRECTION');
 const opposite=d===1?'RESISTANCE':'SUPPORT',same=d===1?'SUPPORT':'RESISTANCE';
 const coordinates=z=>{const a=d*(z.lower-price),b=d*(z.upper-price);return {z,a:Math.min(a,b),b:Math.max(a,b)}};
 const a=zones.map(coordinates);
 const forward=a.filter(x=>x.z.role===opposite&&x.b>=0).sort((a,b)=>Math.max(0,a.a)-Math.max(0,b.a));
 const behind=a.filter(x=>x.z.role===same&&x.a<=0).sort((a,b)=>Math.max(0,-a.b)-Math.max(0,-b.b));
 const distance=d*(target-price),block=forward.filter(x=>x.a<=distance&&x.b>=0);
 const nearest=forward[0],support=behind[0];
 return {count:zones.length,oppositeAhead:forward.length,oppositeBetween:block.length,oppositeInside:forward.some(x=>x.a<=0&&x.b>=0),oppositeBeyondTarget:forward.filter(x=>x.a>distance).length,nearestOppositePct:nearest?100*Math.max(0,nearest.a)/price:null,nearestOppositeTargetFraction:nearest?Math.max(0,nearest.a)/distance:null,nearestSameBehindPct:support?100*Math.max(0,-support.b)/price:null,oppositeIds:block.map(x=>x.z.id)};
}

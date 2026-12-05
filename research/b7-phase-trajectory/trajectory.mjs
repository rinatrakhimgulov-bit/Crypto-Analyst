// Read-only, causal phase trajectory. No signal or execution authority.
import assert from 'node:assert/strict';
const H=3600000;
export function createPhaseTrajectory(){
 const states=new Map();
 function observe({context:c,price}){
  assert.equal(c.status,'VALID');assert.equal(c.version,'unified-r1');
  assert.ok(typeof c.scope==='string'&&c.scope&&Number.isSafeInteger(c.at)&&Number.isFinite(price)&&price>0&&['UP','DOWN'].includes(c.global)&&typeof c.phase==='string');
  assert.equal(c.frames.day.structure,c.global);assert.equal(c.frames.h1.closedAt,Math.floor((c.at-500)/H)*H);
  const old=states.get(c.scope);assert.ok(!old||c.at>old.at);
  const continuous=!!old&&c.at-old.at===H&&c.global===old.global;
  const same=continuous&&c.phase===old.phase;
  const s=same?{...old,history:[...old.history]}:{start:c.at,origin:price,extreme:price,extremeAt:c.at,censored:!continuous,previousPhase:continuous?old.phase:null,history:[]};
  const d=c.global==='UP'?1:-1,priorExtreme=s.history.length?d*s.extreme:Infinity;
  if(d*(price-s.extreme)<0){s.extreme=price;s.extremeAt=c.at;}
  s.history.push(d*price);if(s.history.length>5)s.history.shift();
  const age=(c.at-s.start)/H,move=100*d*(price/s.origin-1);
  let recovery=null;
  if(!s.censored&&s.history.length===5){
   const p=s.history;
   if(p[4]<=priorExtreme)recovery='AT_ADVERSE_EXTREME';
   else if(p[4]>p[0]&&Math.min(...p.slice(3))>Math.min(...p.slice(1,3)))recovery='RECOVERY';
   else if(p[4]<p[0]&&Math.min(...p.slice(3))<Math.min(...p.slice(1,3)))recovery='ADVERSE_PROGRESS';
   else recovery='MIXED';
  }
  Object.assign(s,{at:c.at,global:c.global,phase:c.phase});states.set(c.scope,s);
  const phase=c.phase==='TRANSITION_AGAINST',known=!s.censored;
  return {at:c.at,scope:c.scope,global:c.global,phase:c.phase,episodeId:JSON.stringify([c.scope,s.start]),phaseStartAt:s.start,previousPhase:s.previousPhase,ageHours:age,leftCensored:s.censored,phaseMovePct:move,adverseMovePct:100*d*(s.extreme/s.origin-1),reboundPct:100*d*(price/s.extreme-1),hoursSinceExtreme:(c.at-s.extremeAt)/H,recoveryState:recovery,flags:{phase,known:phase&&known,late:known?age>=24:null,below:known?move<0:null,recovery:recovery===null?null:recovery==='RECOVERY'},decision_authority:'NONE'};
 }
 return {observe};
}

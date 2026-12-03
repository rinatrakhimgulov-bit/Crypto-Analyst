'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('./pattern_path_pilot.cjs');
const {input,WARM,LAG,write,hash,bytes}=require('./stage_f_pilot.cjs');
const {create,STEP,VERSION}=require('./market_reasoning_core.cjs');
const {H1,H4,START,EVAL}=P;
function facts(symbol,r,c,t){
 assert.equal(r.asOf,t);assert.equal(r.b2c.status,'VALID');assert.equal(r.b2d.status,'VALID');
 return {symbol,asOf:t,close:c.close,low:c.low,high:c.high,structure:r.b2c.structure_state,
 pivots:r.b2c.pivots.slice(-8),structureEvents:r.b2c.events.filter(e=>e.available_at_ms===t),
 zones:r.b2d.zones.map(z=>({id:z.zone_id,role:z.role,lo:z.lower_bound,hi:z.upper_bound,available:z.available_at_ms,touches:z.touch_count}))};
}
async function replay(){
 const {m,rows}=P.load(),four=P.aggregate(rows,H4),hour=P.aggregate(rows,H1);
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const base=createReplayCoordinator(),detail=createReplayCoordinator();let memory=create(m.symbol);
 const records=[],counts={eligible:0,blocked:0,questions:0,detailBlocked:0,focusBars:0,noFocus:0,events:{},questionTriggers:{}};
 let last=null;
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),c=w.at(-1),t=c.close_time_ms+LAG;
  if(c.close_time_ms<EVAL)continue;
  counts.eligible++;
  const r=base.analyze(input(w,m.symbol,'4h',dependencies));
  if(r.status!=='VALID'||r.b2c?.status!=='VALID'||r.b2d?.status!=='VALID'){counts.blocked++;memory=create(m.symbol);last=null;continue;}
  if(last!==null&&t-last!==STEP)memory=create(m.symbol);last=t;
  const rec=memory.observe(facts(m.symbol,r,c,t));
  assert.equal(rec.asOf,t);assert.equal(rec.decisionAuthority,false);
  for(const p of rec.pivots)assert.ok(p.available<=t);
  for(const z of rec.focus)assert.ok(z.firstSeen<=t&&z.lastSeen===t);
  for(const e of rec.events){assert.equal(e.asOf,t);if(e.knownSince!==undefined)assert.ok(e.knownSince<t);counts.events[e.kind]=(counts.events[e.kind]||0)+1;}
  if(rec.focus.length)counts.focusBars++;else counts.noFocus++;
  if(rec.questions.length){
   counts.questions++;
   const k=(c.close_time_ms-START)/H1,hw=hour.slice(k-WARM,k);assert.equal(hw.length,WARM);assert.equal(hw.at(-1).close_time_ms,c.close_time_ms);
   const h=detail.analyze(input(hw,m.symbol,'1h',dependencies));
   if(h.status!=='VALID'||h.b2c?.status!=='VALID'){counts.detailBlocked++;rec.answer={status:'UNKNOWN'};}
   else{assert.equal(h.asOf,t);rec.answer={status:'OBSERVED',asOf:t,structure:h.b2c.structure_state,protectedLevel:h.b2c.protected_level?.price??null,relations:rec.hypotheses.map(x=>({zone:x.evidence.zone,kind:x.kind,relation:h.b2c.structure_state==='UNESTABLISHED'?'UNKNOWN':(h.b2c.structure_state==='UP'?1:-1)===x.direction?'SUPPORTS_DIRECTION':'OPPOSES_DIRECTION'}))};}
   for(const e of rec.events.filter(e=>rec.questions[0].triggerIds.includes(e.id)))counts.questionTriggers[e.kind]=(counts.questionTriggers[e.kind]||0)+1;
  }
  records.push(rec);
 }
 // Independent audit of recorded causal references, observation IDs and no future dependence.
 const known=new Map();
 for(const rec of records)for(const e of rec.events){
  for(const k of ['after','previousDeparture'])if(e[k]){const p=known.get(e[k]);assert.ok(p&&p.asOf<e.asOf&&p.zone===e.zone,'broken historical reference');}
  assert.ok(!known.has(e.id));known.set(e.id,e);
 }
 write('reasoning-report.json',{version:VERSION,symbol:m.symbol,manifest:hash(bytes('manifest.json')),counts,records});
 console.log(JSON.stringify({symbol:m.symbol,...counts,maxMemory:Math.max(0,...records.map(r=>r.remembered)),records:records.length}));
}
function fixture(){
 const start=Date.UTC(2025,0,1),z={id:'R1',role:'RESISTANCE',lo:109,hi:111,available:start,touches:3};
 const f=(i,close,low,high,zones=[z],structure='UP')=>({symbol:'X',asOf:start+i*STEP,close,low,high,structure,pivots:[],structureEvents:[],zones});
 const seq=[f(0,105,104,110),f(1,108,106,110),f(2,107,105,108),f(3,110,108,111),f(4,113,109,114),f(5,108,107,113),f(6,106,105,108,[]),f(7,110,106,111,[])];
 const run=a=>{const m=create('X');return a.map(x=>m.observe(x))};
 const a=run(seq);
 assert.deepEqual(a[0].events.map(e=>e.kind),['ZONE_OBSERVED']);assert.equal(a[0].questions.length,0);
 assert.equal(a[1].events[0].kind,'CONTACT_START');assert.equal(a[2].events[0].kind,'CONTACT_DEPARTURE');
 assert.equal(a[3].focus[0].episodes,2);assert.equal(a[3].events[0].previousDeparture,a[2].events[0].id);
 assert.ok(a[4].events.some(e=>e.kind==='CLOSE_BREAK'));assert.ok(a[5].events.some(e=>e.kind==='CLOSE_RECLAIM'));
 assert.equal(a[7].remembered,1,'remember absent level');assert.equal(a[7].focus.length,0);
 assert.equal(a[1].questions.length,1);assert.equal(a[1].hypotheses.length,2);
 for(let i=1;i<=seq.length;i++)assert.deepEqual(run(seq.slice(0,i)),a.slice(0,i),'prefix stability');
 const m=create('X');m.observe(seq[0]);assert.throws(()=>m.observe(seq[2]),/noncontiguous/);
 assert.throws(()=>create('X').observe({...seq[0],zones:[{...z,available:start+1}]}));
 console.log('PASS new-level causality, separate contacts, break/reclaim, persistent memory, alternatives, selective question, prefix stability and gap rejection');
}
if(require.main===module)Promise.resolve().then(()=>process.argv[2]==='selftest'?fixture():replay()).catch(e=>{console.error(e);process.exitCode=1;});

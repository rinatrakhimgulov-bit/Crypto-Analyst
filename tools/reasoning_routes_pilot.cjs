'use strict';
const assert=require('node:assert/strict');
const P=require('./pattern_path_pilot.cjs');
const {input,WARM,LAG,write,hash,bytes}=require('./stage_f_pilot.cjs');
const memoryCore=require('./market_reasoning_core.cjs'),routes=require('./reasoning_routes_core.cjs');
const {H1,H4,START,EVAL}=P;
async function replay(){
 const {m,rows}=P.load(),four=P.aggregate(rows,H4),hour=P.aggregate(rows,H1);
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const base=createReplayCoordinator(),detail=createReplayCoordinator();let memory=memoryCore.create(m.symbol),fsm=routes.create(m.symbol),last=null;
 const records=[],counts={eligible:0,blocked:0,detailCalls:0,detailBlocked:0,transitions:{},reasons:{},starts:{},assessments:0,profiles:{LOOSE:0,BALANCED:0,STRICT:0},uniqueSupported:{LOOSE:0,BALANCED:0,STRICT:0}},supported=Object.fromEntries(['LOOSE','BALANCED','STRICT'].map(k=>[k,new Set()]));
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),c=w.at(-1),t=c.close_time_ms+LAG;
  if(c.close_time_ms<EVAL)continue;
  counts.eligible++;const r=base.analyze(input(w,m.symbol,'4h',dependencies));
  if(r.status!=='VALID'||r.b2c?.status!=='VALID'||r.b2d?.status!=='VALID'){counts.blocked++;last=null;memory=memoryCore.create(m.symbol);fsm=routes.create(m.symbol);continue}
  if(last!==null&&t-last!==routes.STEP){memory=memoryCore.create(m.symbol);fsm=routes.create(m.symbol)}last=t;
  const f=memory.observe({symbol:m.symbol,asOf:t,close:c.close,low:c.low,high:c.high,structure:r.b2c.structure_state,
   pivots:r.b2c.pivots.slice(-8),structureEvents:r.b2c.events.filter(e=>e.available_at_ms===t),
   zones:r.b2d.zones.map(z=>({id:z.zone_id,role:z.role,lo:z.lower_bound,hi:z.upper_bound,available:z.available_at_ms,touches:z.touch_count}))});
  const rec=fsm.step({...f,close:c.close},q=>{
   counts.detailCalls++;const k=(c.close_time_ms-START)/H1,hw=hour.slice(k-WARM,k);assert.equal(hw.length,WARM);assert.equal(hw.at(-1).close_time_ms,c.close_time_ms);
   const h=detail.analyze(input(hw,m.symbol,'1h',dependencies));
   if(h.status!=='VALID'||h.b2c?.status!=='VALID'){counts.detailBlocked++;return {asOf:t,valid:false,events:[]}}
   assert.equal(h.asOf,t);return {asOf:t,valid:true,structure:h.b2c.structure_state,events:h.b2c.events.filter(e=>e.available_at_ms>q.since&&e.available_at_ms<=t).map(e=>({event_id:e.event_id,event_type:e.event_type,direction:e.direction,available_at_ms:e.available_at_ms}))};
  });
  assert.equal(rec.decisionAuthority,false);
  for(const tr of rec.transitions){const k=tr.kind+':'+tr.from+'>'+tr.to;counts.transitions[k]=(counts.transitions[k]||0)+1;counts.reasons[tr.why]=(counts.reasons[tr.why]||0)+1;if(tr.from==='START')counts.starts[tr.kind]=(counts.starts[tr.kind]||0)+1;}
  if(rec.assessment){
   counts.assessments++;const a=rec.assessment;assert.ok(a.statuses.STRICT!=='SUPPORTED'||a.statuses.BALANCED==='SUPPORTED');assert.ok(a.statuses.BALANCED!=='SUPPORTED'||a.statuses.LOOSE==='SUPPORTED');
   for(const k of Object.keys(supported))if(a.statuses[k]==='SUPPORTED'){counts.profiles[k]++;supported[k].add(a.routeId)}
  }
  records.push(rec);
 }
 for(const k of Object.keys(supported))counts.uniqueSupported[k]=supported[k].size;
 write('reasoning-routes-report.json',{version:routes.VERSION,symbol:m.symbol,manifest:hash(bytes('manifest.json')),counts,records});
 console.log(JSON.stringify({symbol:m.symbol,...counts,records:records.length}));
}
function fixture(){
 const start=Date.UTC(2025,0,1),z={id:'S',role:'SUPPORT',lo:99,hi:101,distance:0,touches:3};
 const f=(i,close,events=[],structure='UP',focus=[z])=>({symbol:'X',asOf:start+i*routes.STEP,close,structure,events:events.map(e=>({...e,asOf:start+i*routes.STEP})),focus});
 const bos={kind:'STRUCTURE_EVENT',type:'BULLISH_BOS',direction:'BULLISH',nativeId:'b'};
 const touch={kind:'CONTACT_START',zone:'S',knownSince:start,id:'contact'};
 const choch={kind:'STRUCTURE_EVENT',type:'BEARISH_CHOCH',direction:'BEARISH',nativeId:'c'};
 const seq=[f(0,110,[bos]),f(1,108),f(2,100,[touch]),f(3,103),f(4,104),f(5,98,[choch],'DOWN',[])];
 const run=(frames,local='UP')=>{let m=routes.create('X');return frames.map(x=>m.step(x,q=>({asOf:q.asOf,valid:true,structure:local,events:[]})))};
 const a=run(seq);assert.deepEqual(a.slice(0,5).map(x=>x.route.stage),['IMPULSE_OBSERVED','PULLBACK_OBSERVED','LEVEL_CONTACT','LOCAL_CHECK','ASSESSED']);
 assert.equal(a[3].assessment.statuses.BALANCED,'SUPPORTED');assert.equal(a[3].assessment.statuses.STRICT,'WAIT');assert.equal(a[5].route.kind,'REVERSAL');assert.equal(a[5].transitions.length,2);
 const bad=run(seq.slice(0,5),'DOWN');assert.equal(bad[4].assessment.statuses.LOOSE,'WAIT');assert.equal(bad[4].route.stage,'LOCAL_CHECK');
 for(let i=1;i<=seq.length;i++)assert.deepEqual(run(seq.slice(0,i)),a.slice(0,i));
 const lost=run([...seq.slice(0,3),f(3,97)]);assert.equal(lost[3].route,null);assert.equal(lost[3].answer,null);
 assert.equal(routes.classify({valid:false,zoneReaction:true,localAlignment:true,freshLocalBreak:true}).LOOSE,'WAIT');
 assert.equal(routes.classify({valid:true,contradiction:false,zoneReaction:true,localAlignment:false,freshLocalBreak:false}).BALANCED,'WAIT');
 const m=routes.create('X');m.step(seq[0],()=>{throw Error('unexpected dispatch')});assert.throws(()=>m.step(seq[2],()=>{}),/noncontiguous/);
 console.log('PASS ordered route, explicit reversal switch, fresh detail request, contradiction wait, level invalidation, nested evidence profiles, prefix and gap checks');
}
if(require.main===module)Promise.resolve().then(()=>process.argv[2]==='selftest'?fixture():replay()).catch(e=>{console.error(e);process.exitCode=1;});

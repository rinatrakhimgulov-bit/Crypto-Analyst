'use strict';
const assert=require('node:assert/strict');
const P=require('./pattern_path_pilot.cjs');
const {input,WARM,LAG,write,hash,bytes}=require('./stage_f_pilot.cjs');
async function main(){
 const {dependencies}=await import('./stage_f_coordinator.mjs');
 const {createB2Dispatcher}=await import('../research/mre/b2-dispatch-adapter.mjs');
 const {extractB2Events}=await import('../research/mre/b2-event-adapter.mjs');
 const {createEventMemory}=await import('../research/mre/event-memory.mjs');
 const {createContinuation,VERSION}=await import('../research/mre/continuation-route.mjs');
 const {m,rows}=P.load(),four=P.aggregate(rows,P.H4),hour=P.aggregate(rows,P.H1),dispatcher=createB2Dispatcher(dependencies);
 const scope={venue:'BINANCE_USDM',symbol:m.symbol,timeframe:'4h',stream:'2025-400bars-'+hash(bytes('manifest.json')).slice(0,16)};
 const memory=createEventMemory(scope),route=createContinuation(m.symbol);
 const counts={eligible:0,baseBlocked:0,baseRuns:0,detailRequests:0,detailRuns:0,detailBlocked:0,suppressed:0,sameBarContacts:0,transitions:{},reasons:{},memoryEvents:0};
 const records=[];
 function query(window,tf){
  const frame=dispatcher.open(input(window,m.symbol,tf,dependencies));
  const c=frame.request('B2C'),a=frame.request('B2A');
  const runs=frame.trace().filter(t=>t.action==='RUN').length;
  assert.ok(runs<=3);
  if(c.status!=='VALID'||a.status!=='VALID')return {status:'BLOCKED',reason:c.reason||a.reason,runs};
  return {status:'VALID',asOf:c.asOf,symbol:c.symbol,timeframe:c.timeframe,structure:c.value.structure_state,native:c.value.events,events:extractB2Events({scope:{...scope,timeframe:tf},asOf:c.asOf,b2a:a.value,b2c:c.value}).events,runs};
 }
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),c=w.at(-1),asOf=c.close_time_ms+LAG;
  if(c.close_time_ms<P.EVAL)continue;
  counts.eligible++;
  const base=query(w,'4h');counts.baseRuns+=base.runs;
  const valid=base.status==='VALID';if(!valid)counts.baseBlocked++;
  const events=valid?base.events.filter(e=>e.availableAt===asOf):[];
  const receipt=memory.append(events,asOf);assert.equal(receipt.inserted,events.length);
  const rec=route.step({symbol:m.symbol,asOf,valid,close:c.close,low:c.low,high:c.high,structure:base.structure,events,levelFor:e=>base.native.find(n=>n.event_id===e.subjectRef)?.level_price},q=>{
   counts.detailRequests++;const k=(c.close_time_ms-P.START)/P.H1,hw=hour.slice(k-WARM,k);
   assert.equal(hw.length,WARM);assert.equal(hw.at(-1).close_time_ms,c.close_time_ms);
   const a=query(hw,'1h');counts.detailRuns+=a.runs;if(a.status!=='VALID'){counts.detailBlocked++;return a}
   assert.equal(a.asOf,asOf);return {...a,events:a.events.filter(e=>e.availableAt>q.since&&e.availableAt<=q.asOf)};
  });
  assert.equal(rec.decisionAuthority,false);assert.equal(rec.decision,'WAIT');
  counts.suppressed+=rec.suppressed;counts.sameBarContacts+=Number(rec.sameBarContact);
  for(const t of rec.transitions){counts.transitions[t.from+'>'+t.to]=(counts.transitions[t.from+'>'+t.to]||0)+1;counts.reasons[t.reason]=(counts.reasons[t.reason]||0)+1;}
  records.push(rec);
 }
 counts.memoryEvents=memory.size;
 assert.equal(counts.detailRequests,records.filter(r=>r.detail).length);
 assert.ok(counts.detailRequests<=counts.eligible);
 write('mre-continuation-replay.json',{version:VERSION,scope,counts,records,decisionAuthority:false});
 console.log(JSON.stringify({symbol:m.symbol,...counts}));
}
main().catch(e=>{console.error(e);process.exitCode=1});

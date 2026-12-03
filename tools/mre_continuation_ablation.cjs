'use strict';
const assert=require('node:assert/strict');
const P=require('./pattern_path_pilot.cjs');
const {input,WARM,LAG,write,hash,bytes}=require('./stage_f_pilot.cjs');
async function main(){
 const {dependencies}=await import('./stage_f_coordinator.mjs');
 const {createB2Dispatcher}=await import('../research/mre/b2-dispatch-adapter.mjs');
 const {extractB2Events}=await import('../research/mre/b2-event-adapter.mjs');
 const {createEventMemory}=await import('../research/mre/event-memory.mjs');
 const {createContinuation,PROFILES,VERSION}=await import('../research/mre/continuation-ablation.mjs');
 const {createContinuation:baseline}=await import('../research/mre/continuation-route.mjs');
 const {m,rows}=P.load(),four=P.aggregate(rows,P.H4),hour=P.aggregate(rows,P.H1),dispatcher=createB2Dispatcher(dependencies);
 const scope={venue:'BINANCE_USDM',symbol:m.symbol,timeframe:'4h',stream:'2025-400bars-'+hash(bytes('manifest.json')).slice(0,16)};
 const mem=createEventMemory(scope),old=baseline(m.symbol),profiles=Object.keys(PROFILES).map(id=>({id,route:createContinuation(m.symbol,id),counts:{starts:0,pullbacks:0,contacts:0,assessed:0,detailRequests:0,detailBlocked:0,suppressed:0,sameBarContacts:0,reasons:{}},records:[],outcomes:[]}));
 const counts={eligible:0,baseBlocked:0,baseRuns:0,physicalDetailRequests:0,physicalDetailRuns:0,baselineParityFrames:0};
 const shape=r=>({active:r.active?.stage??null,transitions:r.transitions.map(t=>[t.routeId,t.from,t.to,t.reason,t.asOf,t.refs]),detail:r.detail,suppressed:r.suppressed,sameBarContact:r.sameBarContact,decision:r.decision});
 function query(window,tf){
  const frame=dispatcher.open(input(window,m.symbol,tf,dependencies)),c=frame.request('B2C'),a=frame.request('B2A'),runs=frame.trace().filter(t=>t.action==='RUN').length;
  if(c.status!=='VALID'||a.status!=='VALID')return {status:'BLOCKED',reason:c.reason||a.reason,runs};
  return {status:'VALID',asOf:c.asOf,symbol:c.symbol,timeframe:c.timeframe,structure:c.value.structure_state,native:c.value.events,events:extractB2Events({scope:{...scope,timeframe:tf},asOf:c.asOf,b2a:a.value,b2c:c.value}).events,runs};
 }
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),c=w.at(-1),asOf=c.close_time_ms+LAG;
  if(c.close_time_ms<P.EVAL)continue;
  counts.eligible++;const base=query(w,'4h');counts.baseRuns+=base.runs;
  const valid=base.status==='VALID';if(!valid)counts.baseBlocked++;
  const events=valid?base.events.filter(e=>e.availableAt===asOf):[];
  assert.equal(mem.append(events,asOf).inserted,events.length);
  const f={symbol:m.symbol,asOf,valid,close:c.close,low:c.low,high:c.high,priorATR:P.atr(w.slice(0,-1)),structure:base.structure,events,levelFor:e=>base.native.find(n=>n.event_id===e.subjectRef)?.level_price};
  let detail=null;
  function ask(q){
   if(detail===null){
    counts.physicalDetailRequests++;const k=(c.close_time_ms-P.START)/P.H1,hw=hour.slice(k-WARM,k);
    assert.equal(hw.length,WARM);assert.equal(hw.at(-1).close_time_ms,c.close_time_ms);
    detail=query(hw,'1h');counts.physicalDetailRuns+=detail.runs;
   }
   if(detail.status!=='VALID')return detail;
   assert.equal(detail.asOf,asOf);return {...detail,events:detail.events.filter(e=>e.availableAt>q.since&&e.availableAt<=q.asOf)};
  }
  const ref=old.step(f,ask);
  for(const p of profiles){
   const rec=p.route.step(f,q=>{p.counts.detailRequests++;const a=ask(q);if(a.status!=='VALID')p.counts.detailBlocked++;return a;});
   assert.equal(rec.decisionAuthority,false);assert.equal(rec.decision,'WAIT');
   if(p.id==='EXACT_ORDERED'){assert.deepEqual(shape(rec),shape(ref));counts.baselineParityFrames++;}
   p.counts.suppressed+=rec.suppressed;p.counts.sameBarContacts+=Number(rec.sameBarContact);
   for(const t of rec.transitions){
    p.counts.reasons[t.reason]=(p.counts.reasons[t.reason]||0)+1;
    const key={BOS_OBSERVED:'starts',PULLBACK_OBSERVED:'pullbacks',LEVEL_CONTACT:'contacts',ASSESSED:'assessed'}[t.to];if(key)p.counts[key]++;
    if(t.to==='ASSESSED'){
     // Descriptive, not a portfolio backtest. First complete 15m bar whose open >= cutoff; fixed 48h horizon.
     const entry=Math.ceil(asOf/P.Q)*P.Q,j=(entry-P.START)/P.Q,b=rows.slice(j,j+P.H),atr=P.atr(w);
     let outcome=null,mae=null,mfe=null;
     if(b.length===P.H&&b[0].open_time_ms===entry&&b.at(-1).close_time_ms===entry+P.H*P.Q&&atr>0){
      outcome=P.outcome({dir:t.dir,atr},b);
      mae=Math.max(0,...b.map(x=>t.dir*(b[0].open-(t.dir===1?x.low:x.high))))/atr;
      mfe=Math.max(0,...b.map(x=>t.dir*((t.dir===1?x.high:x.low)-b[0].open)))/atr;
     }
     p.outcomes.push({routeId:t.routeId,asOf,entry,dir:t.dir,atr,outcome,mae,mfe});
    }
   }
   if(rec.transitions.length||rec.detail)p.records.push(rec);
  }
 }
 const summary=profiles.map(p=>{
  const a=p.outcomes.filter(x=>x.outcome),mean=k=>a.length?a.reduce((s,x)=>s+x.outcome[k],0)/a.length:null;
  return {profile:p.id,policy:PROFILES[p.id],...p.counts,evaluated:a.length,net16:mean('net16'),net32:mean('net32'),tp:a.filter(x=>x.outcome.status==='TP').length,sl:a.filter(x=>x.outcome.status==='SL').length,unfinished:p.outcomes.length-a.length};
 });
 assert.equal(counts.baselineParityFrames,counts.eligible);
 write('mre-continuation-ablation.json',{version:VERSION,scope,counts,summary,profiles:profiles.map(({route,...p})=>p),decisionAuthority:false});
 console.log(JSON.stringify({symbol:m.symbol,counts,summary}));
}
main().catch(e=>{console.error(e);process.exitCode=1});

'use strict';
const assert=require('node:assert/strict');
const P=require('./pattern_path_pilot.cjs');
const {input,WARM,LAG,write,hash,bytes}=require('./stage_f_pilot.cjs');
async function main(){
 const {dependencies}=await import('./stage_f_coordinator.mjs');
 const {createB2Dispatcher}=await import('../research/mre/b2-dispatch-adapter.mjs');
 const {extractB2Events}=await import('../research/mre/b2-event-adapter.mjs');
 const {createEventMemory}=await import('../research/mre/event-memory.mjs');
 const {createRouteController}=await import('../research/mre/route-controller.mjs');
 const {createConfiguredController,RESEARCH_POLICIES}=await import('../research/mre/route-policy.mjs');
 const {m,rows}=P.load(),four=P.aggregate(rows,P.H4),hour=P.aggregate(rows,P.H1),dispatcher=createB2Dispatcher(dependencies);
 const scope={venue:'BINANCE_USDM',symbol:m.symbol,timeframe:'4h',stream:'2025-400bars-'+hash(bytes('manifest.json')).slice(0,16)};
 const mem=createEventMemory(scope),old=createRouteController(m.symbol);
 const profiles=Object.entries(RESEARCH_POLICIES).map(([id,p])=>({id,controller:createConfiguredController(m.symbol,p),counts:{switches:0,detailRequests:0,detailBlocked:0,routes:{},actions:{}},records:[]}));
 const counts={eligible:0,baseBlocked:0,baseRuns:0,physicalDetailRequests:0,physicalDetailRuns:0,baselineParityFrames:0};
 function query(w,tf){
  const frame=dispatcher.open(input(w,m.symbol,tf,dependencies)),c=frame.request('B2C'),a=frame.request('B2A'),runs=frame.trace().filter(x=>x.action==='RUN').length;
  if(c.status!=='VALID'||a.status!=='VALID')return {status:'BLOCKED',reason:c.reason||a.reason,runs};
  return {status:'VALID',symbol:c.symbol,timeframe:c.timeframe,asOf:c.asOf,structure:c.value.structure_state,native:c.value.events,events:extractB2Events({scope:{...scope,timeframe:tf},asOf:c.asOf,b2a:a.value,b2c:c.value}).events,runs};
 }
 const inc=(o,k,n=1)=>o[k]=(o[k]||0)+n;
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),c=w.at(-1),asOf=c.close_time_ms+LAG;
  if(c.close_time_ms<P.EVAL)continue;
  counts.eligible++;const base=query(w,'4h');counts.baseRuns+=base.runs;
  const valid=base.status==='VALID';if(!valid)counts.baseBlocked++;
  const events=valid?base.events.filter(e=>e.availableAt===asOf):[];
  assert.equal(mem.append(events,asOf).inserted,events.length);
  const f={symbol:m.symbol,asOf,valid,close:c.close,low:c.low,high:c.high,priorATR:P.atr(w.slice(0,-1)),structure:base.structure,events,ambiguous:valid&&base.native.some(e=>e.event_type==='AMBIGUOUS_BREAK'&&e.available_at_ms===asOf),levelFor:e=>base.native.find(n=>n.event_id===e.subjectRef)?.level_price};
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
   const rec=p.controller.step(f,q=>{p.counts.detailRequests++;const a=ask(q);if(a.status!=='VALID')p.counts.detailBlocked++;return a;});
   assert.equal(rec.decision,'WAIT');assert.equal(rec.decisionAuthority,false);
   if(p.id==='BASELINE'){const {policyKey,...x}=rec;assert.deepEqual(x,ref);counts.baselineParityFrames++;}
   p.counts.switches+=rec.switchCount;
   for(const t of rec.trace)inc(p.counts.actions,t.action+(t.reason?':'+t.reason:''));
   for(const x of rec.results){
    const z=p.counts.routes[x.route]??(p.counts.routes[x.route]={starts:0,assessed:0,invalidated:0,expired:0,detailRequests:0,reasons:{}});
    if(x.detail)z.detailRequests++;
    for(const t of x.transitions){
     if(t.from==='START')z.starts++;
     if(t.to==='ASSESSED')z.assessed++;
     if(t.to==='INVALIDATED')z.invalidated++;
     if(t.to==='EXPIRED')z.expired++;
     inc(z.reasons,t.reason);
    }
   }
   if(rec.trace.length||rec.results.some(x=>x.transitions.length||x.detail))p.records.push(rec);
  }
 }
 assert.equal(counts.baselineParityFrames,counts.eligible);
 for(const p of profiles)assert.equal(p.counts.detailRequests,Object.values(p.counts.routes).reduce((s,x)=>s+x.detailRequests,0));
 const summary=profiles.map(p=>({id:p.id,policy:p.controller.policy,...p.counts}));
 write('mre-policy-replay.json',{version:'mre-policy-v1',scope,counts,summary,profiles:profiles.map(({controller,...p})=>p),decisionAuthority:false});
 console.log(JSON.stringify({symbol:m.symbol,counts,summary}));
}
main().catch(e=>{console.error(e);process.exitCode=1});

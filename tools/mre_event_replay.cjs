'use strict';
const assert=require('node:assert/strict');
const P=require('./pattern_path_pilot.cjs');
const {input,WARM,LAG,write,hash,bytes}=require('./stage_f_pilot.cjs');
async function main(){
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const {extractB2Events}=await import('../research/mre/b2-event-adapter.mjs');
 const {createEventMemory}=await import('../research/mre/event-memory.mjs');
 const {m,rows}=P.load(),four=P.aggregate(rows,P.H4);
 const scope={venue:'BINANCE_USDM',symbol:m.symbol,timeframe:'4h',stream:'2025-400bars-'+hash(bytes('manifest.json')).slice(0,16)};
 const mem=createEventMemory(scope),base=createReplayCoordinator();
 const counts={eligible:0,blocked:0,inserted:0,duplicates:0,types:{},historicalOnlyDistinct:0,reconstructedConflicts:0,admittedMissingInLaterWindow:0,zoneMembershipOverlapPairs:0,zoneOverlapFrames:0};
 const admitted=new Map(),historical=new Set(),conflicts=new Set(),missing=new Set();
 const driftExamples=[],frameCounts=[];
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),c=w.at(-1),asOf=c.close_time_ms+LAG;
  if(c.close_time_ms<P.EVAL)continue;
  counts.eligible++;const r=base.analyze(input(w,m.symbol,'4h',dependencies));
  if(r.status!=='VALID'||r.b2a?.status!=='VALID'||r.b2c?.status!=='VALID'){counts.blocked++;mem.append([],asOf);continue}
  const out=extractB2Events({scope,asOf,b2a:r.b2a,b2c:r.b2c});
  const current=out.events.filter(e=>e.availableAt===asOf);
  const observedIds=new Set(out.events.map(e=>e.eventId));
  for(const e of out.events){
   const known=admitted.get(e.eventId);
   if(known&&JSON.stringify(known)!==JSON.stringify(e)){if(!conflicts.has(e.eventId)&&driftExamples.length<20)driftExamples.push({kind:'CHANGED_PAYLOAD',asOf,previous:known,current:e});conflicts.add(e.eventId)}
   if(!known&&e.availableAt<asOf)historical.add(e.eventId);
  }
  // Only compare recent admitted events, far from the rolling window's left edge.
  // A disappearance is a diagnostic of reconstructed output, not a corrected past record.
  for(const e of admitted.values())if(e.availableAt>=asOf-24*P.H4&&e.availableAt<asOf&&!observedIds.has(e.eventId))missing.add(e.eventId);
  const before=mem.size,receipt=mem.append(current,asOf);
  assert.equal(receipt.inserted,current.length);assert.equal(mem.size,before+current.length);
  const retry=mem.append([...current].reverse(),asOf);assert.equal(retry.inserted,0);assert.equal(retry.duplicates,current.length);
  counts.inserted+=receipt.inserted;counts.duplicates+=retry.duplicates;
  for(const e of current){admitted.set(e.eventId,e);counts.types[e.type]=(counts.types[e.type]||0)+1;}
  // Zone versions share native pivots: diagnostic only, not automatic physical-level merging.
  const z=r.b2d?.zones??[];let overlap=0;
  for(let a=0;a<z.length;a++)for(let b=a+1;b<z.length;b++){
   if(z[a].role===z[b].role&&z[a].zone_id!==z[b].zone_id&&z[a].pivot_ids.some(id=>z[b].pivot_ids.includes(id)))overlap++;
  }
  counts.zoneMembershipOverlapPairs+=overlap;if(overlap)counts.zoneOverlapFrames++;
  frameCounts.push({asOf,events:current.length,size:mem.size});
 }
 counts.historicalOnlyDistinct=historical.size;counts.reconstructedConflicts=conflicts.size;counts.admittedMissingInLaterWindow=missing.size;
 const all=mem.view();
 assert.equal(new Set(all.map(e=>e.eventId)).size,all.length);
 for(const frame of frameCounts.filter((_,i)=>i%100===0))assert.equal(mem.view(frame.asOf).length,frame.size);
 write('mre-event-replay.json',{version:'MRE-B2-ADAPTER-v1',scope,counts,driftExamples,frameCounts,events:all,decisionAuthority:false});
 console.log(JSON.stringify({symbol:m.symbol,...counts}));
}
main().catch(e=>{console.error(e);process.exitCode=1});

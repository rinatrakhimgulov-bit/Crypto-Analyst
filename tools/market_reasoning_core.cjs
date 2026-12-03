'use strict';
const assert=require('node:assert/strict');
const STEP=14400000, RETAIN=42*STEP, VERSION='MRE-OBSERVATION-v1';
const dir=s=>s==='UP'?1:s==='DOWN'?-1:0;
const clone=x=>JSON.parse(JSON.stringify(x));
const distance=(z,p)=>Math.max(z.lo-p,p-z.hi,0);
function create(symbol){
 let last=null,previousClose=null,structure=null,priorFocus=[],cases=new Map(),seq=0;
 function observe(f){
  assert.equal(f.symbol,symbol);assert.ok(Number.isSafeInteger(f.asOf)&&f.asOf>0);
  assert.ok(last===null||f.asOf===last+STEP,'noncontiguous observations; reset required');
  assert.ok(Number.isFinite(f.close)&&f.close>0&&Number.isFinite(f.low)&&Number.isFinite(f.high)&&f.low>0&&f.low<=f.close&&f.close<=f.high);
  assert.ok(['UP','DOWN','UNESTABLISHED'].includes(f.structure));
  const events=[],present=new Set(),priorRelevant=new Set(priorFocus);
  const emit=(kind,z,extra={})=>{const e={id:symbol+':'+f.asOf+':'+(++seq),kind,asOf:f.asOf,zone:z?.id??null,...extra};events.push(e);return e.id};
  // Ordered stages: admit structure and pivots, observe previously known levels, admit new levels, decide questions.
  for(const p of f.pivots){assert.ok(p.available_at_ms<=f.asOf&&p.source_time_ms<=p.available_at_ms);}
  for(const e of f.structureEvents){
   assert.equal(e.available_at_ms,f.asOf);emit('STRUCTURE_EVENT',null,{nativeId:e.event_id,direction:e.direction,type:e.event_type});
  }
  if(structure!==null&&structure!==f.structure)emit('STRUCTURE_CONTEXT_CHANGED',null,{from:structure,to:f.structure});
  structure=f.structure;
  for(const z of f.zones){
   assert.ok(typeof z.id==='string'&&z.id&&['SUPPORT','RESISTANCE'].includes(z.role)&&Number.isFinite(z.lo)&&Number.isFinite(z.hi)&&z.lo>0&&z.hi>=z.lo&&z.available<=f.asOf&&z.touches>=2);
   assert.ok(!present.has(z.id),'duplicate zone');present.add(z.id);
  }
  for(const [id,z] of cases){
   if(!present.has(id)&&f.asOf-z.lastSeen>RETAIN){cases.delete(id);emit('MEMORY_EXPIRED',z);continue;}
   // No interaction with levels first discovered on this candle.
   assert.ok(z.firstSeen<f.asOf);
   const intersects=f.low<=z.hi&&f.high>=z.lo;
   const adverse=z.role==='SUPPORT'?-1:1,far=adverse===1?z.hi:z.lo,near=adverse===1?z.lo:z.hi;
   if(intersects&&!z.contact){
    z.episodes++;z.contact=true;z.lastTouch=emit('CONTACT_START',z,{episode:z.episodes,knownSince:z.firstSeen,previousDeparture:z.lastDeparture});
   }else if(!intersects&&z.contact){
    z.contact=false;z.lastDeparture=emit('CONTACT_DEPARTURE',z,{after:z.lastTouch});
   }
   const brokenBefore=z.breakId;
   if(!brokenBefore&&adverse*(previousClose-far)<=0&&adverse*(f.close-far)>0){
    z.breakId=emit('CLOSE_BREAK',z,{knownSince:z.firstSeen,previousClose,close:f.close});
   }else if(brokenBefore&&adverse*(f.close-near)<0){
    z.lastReclaim=emit('CLOSE_RECLAIM',z,{after:brokenBefore,close:f.close});z.breakId=null;
   }
   if(present.has(id))z.lastSeen=f.asOf;
  }
  for(const v of f.zones){
   const old=cases.get(v.id);
   if(old){assert.equal(old.lo,v.lo,'membership id changed lower boundary');assert.equal(old.hi,v.hi,'membership id changed upper boundary');assert.equal(old.role,v.role);continue;}
   const z={...v,firstSeen:f.asOf,lastSeen:f.asOf,contact:false,episodes:0,lastTouch:null,lastDeparture:null,breakId:null,lastReclaim:null};
   cases.set(z.id,z);emit('ZONE_OBSERVED',z,{nativeAvailable:v.available,touches:v.touches,lo:v.lo,hi:v.hi,role:v.role});
  }
  // Focus is not a declaration of strength: retain every version, prioritize two current levels per role by distance.
  const focus=['SUPPORT','RESISTANCE'].flatMap(role=>[...cases.values()].filter(z=>z.role===role&&present.has(z.id)).sort((a,b)=>distance(a,f.close)-distance(b,f.close)||b.touches-a.touches||a.id.localeCompare(b.id)).slice(0,2));
  priorFocus=focus.map(z=>z.id);
  const relevant=events.filter(e=>priorRelevant.has(e.zone)&&['CONTACT_START','CLOSE_BREAK','CLOSE_RECLAIM'].includes(e.kind));
  const hypotheses=[];
  for(const z of focus){
   const toward=z.role==='RESISTANCE'?1:-1,away=-toward;
   const reason={zone:z.id,nativeTouches:z.touches,observedEpisodes:z.episodes,knownSince:z.firstSeen,breakEvidence:z.breakId,reclaimEvidence:z.lastReclaim};
   hypotheses.push({kind:'BREAK_OR_ACCEPTANCE',direction:toward,relation:dir(structure)===toward?'WITH_STRUCTURE':dir(structure)===away?'AGAINST_STRUCTURE':'UNKNOWN',evidence:reason,invalidatedBy:'closed return beyond opposite zone edge'});
   hypotheses.push({kind:'REJECTION_OR_RECLAIM',direction:away,relation:dir(structure)===away?'WITH_STRUCTURE':dir(structure)===toward?'AGAINST_STRUCTURE':'UNKNOWN',evidence:reason,invalidatedBy:'closed passage beyond far zone edge'});
  }
  const questions=relevant.length?[{module:'B2C',timeframe:'1h',question:'Does the lower-timeframe structure support or contradict either direction?',triggerIds:relevant.map(e=>e.id)}]:[];
  last=f.asOf;previousClose=f.close;
  return clone({version:VERSION,symbol,asOf:f.asOf,structure,pivots:f.pivots.map(p=>({id:p.pivot_id,price:p.price,label:p.structure_label??null,available:p.available_at_ms})),events,focus:focus.map(z=>({...z,distance:distance(z,f.close)})),hypotheses,questions,remembered:cases.size,decisionAuthority:false});
 }
 return {observe};
}
module.exports={create,STEP,RETAIN,VERSION};

'use strict';
const assert=require('node:assert/strict');
const STEP=14400000, VERSION='MRE-ROUTES-v1', MAX_AGE=42*STEP;
const direction=s=>s==='UP'?1:s==='DOWN'?-1:0;
const eventDir=e=>e.direction==='BULLISH'?1:e.direction==='BEARISH'?-1:0;
const isBreak=e=>/_(BOS|CHOCH|BREAK)$/.test(e.type)&&eventDir(e)!==0;
const clone=x=>JSON.parse(JSON.stringify(x));
const favorable=(p,z,d)=>d*(p-(d===1?z.hi:z.lo))>0;
const adverse=(p,z,d)=>d*(p-(d===1?z.lo:z.hi))<0;
const profiles={LOOSE:1,BALANCED:2,STRICT:3};
function classify(e){
 if(!e.valid||e.contradiction)return Object.fromEntries(Object.keys(profiles).map(k=>[k,'WAIT']));
 const n=[e.zoneReaction,e.localAlignment,e.freshLocalBreak].filter(Boolean).length;
 return Object.fromEntries(Object.entries(profiles).map(([k,v])=>[k,n>=v?'SUPPORTED':'WAIT']));
}
function create(symbol){
 let last=null,previous=null,route=null,serial=0;
 function step(f,ask){
  assert.equal(f.symbol,symbol);assert.ok(Number.isSafeInteger(f.asOf)&&f.asOf>0);
  assert.ok(last===null||f.asOf===last+STEP,'noncontiguous input');
  assert.ok(Number.isFinite(f.close)&&f.close>0);
  assert.ok(['UP','DOWN','UNESTABLISHED'].includes(f.structure));
  for(const e of f.events)assert.equal(e.asOf,f.asOf);
  const t=f.asOf,transitions=[];let answer=null,assessment=null;
  const change=(to,why,refs=[])=>{
   assert.ok(route);assert.ok(refs.every(x=>x.asOf<=t));
   transitions.push({id:route.id,kind:route.kind,from:route.stage,to,asOf:t,why,refs:clone(refs)});
   route.stage=to;route.stageAt=t;
  };
  const terminate=(why,refs=[])=>{change('CLOSED',why,refs);route=null};
  const start=(kind,e)=>{
   const d=eventDir(e);assert.ok(d);
   route={id:symbol+':'+t+':'+(++serial),kind,dir:d,stage:'START',stageAt:t,started:t,anchor:clone(e),zone:null,contact:null,extreme:f.close};
   change(kind==='REVERSAL'?'STRUCTURE_BROKEN':'IMPULSE_OBSERVED','confirmed native 4H structure event',[e]);
  };
  const native=f.events.filter(e=>e.kind==='STRUCTURE_EVENT'&&isBreak(e));
  const contrary=native.find(e=>e.type.endsWith('_CHOCH')&&(!route||eventDir(e)!==route.dir));
  const current=native.find(e=>eventDir(e)===direction(f.structure));
  if(contrary){
   if(route)terminate('OPPOSITE_CHOCH_SWITCH',[contrary]);
   start('REVERSAL',contrary);
  }else if(route&&direction(f.structure)!==route.dir&&direction(f.structure)!==0){
   terminate('STRUCTURE_CONTRADICTION');
  }else if(route&&t-route.started>MAX_AGE){
   terminate('OBSERVATION_HORIZON_EXPIRED');
  }else if(!route&&current){
   start(current.type.endsWith('_CHOCH')?'REVERSAL':'CONTINUATION',current);
  }else if(route){
   const z=route.zone;
   if(z&&adverse(f.close,z,route.dir)){
    terminate('FROZEN_LEVEL_LOST',[{asOf:t,kind:'CLOSE',price:f.close,zone:z.id}]);
   }else if(route.stage==='IMPULSE_OBSERVED'||route.stage==='STRUCTURE_BROKEN'){
    // A later adverse close is a correction/pullback observation, not a simultaneous impulse filter.
    route.extreme=route.dir===1?Math.max(route.extreme,f.close):Math.min(route.extreme,f.close);
    if(previous&&route.dir*(f.close-previous.close)<0){
     change('PULLBACK_OBSERVED','later counter-directional close',[{asOf:previous.asOf,kind:'CLOSE',price:previous.close},{asOf:t,kind:'CLOSE',price:f.close}]);
    }
   }else if(route.stage==='PULLBACK_OBSERVED'){
    // Only a level already visible on the preceding bar can be chosen. Freeze membership and bounds.
    const expected=route.dir===1?'SUPPORT':'RESISTANCE';
    const contacts=f.events.filter(e=>e.kind==='CONTACT_START'&&e.knownSince<t);
    const candidates=(previous?.focus??[]).filter(z=>z.role===expected&&contacts.some(e=>e.zone===z.id)&&!adverse(f.close,z,route.dir));
    candidates.sort((a,b)=>a.distance-b.distance||b.touches-a.touches||a.id.localeCompare(b.id));
    if(candidates.length){
     route.zone=clone(candidates[0]);route.contact=clone(contacts.find(e=>e.zone===route.zone.id));
     change('LEVEL_CONTACT','previously visible level contacted',[route.contact]);
    }
   }else if(route.stage==='LEVEL_CONTACT'||route.stage==='LOCAL_CHECK'){
    assert.ok(route.contact&&route.contact.asOf<t);
    answer=ask({timeframe:'1h',module:'B2C',asOf:t,since:route.contact.asOf,routeId:route.id});
    assert.equal(answer.asOf,t);
    if(answer.valid){
     assert.ok(['UP','DOWN','UNESTABLISHED'].includes(answer.structure));
     for(const e of answer.events)assert.ok(e.available_at_ms>route.contact.asOf&&e.available_at_ms<=t);
    }
    const e={valid:answer.valid,contradiction:answer.valid&&direction(answer.structure)===-route.dir,
     zoneReaction:favorable(f.close,z,route.dir),
     localAlignment:answer.valid&&direction(answer.structure)===route.dir,
     freshLocalBreak:answer.valid&&answer.events.some(x=>eventDir(x)===route.dir&&/_(BOS|CHOCH|BREAK)$/.test(x.event_type))};
    const statuses=classify(e);
    assessment={routeId:route.id,kind:route.kind,asOf:t,evidence:e,statuses,zone:z.id,contact:route.contact.id};
    if(route.stage==='LEVEL_CONTACT')change('LOCAL_CHECK','first post-contact lower-timeframe assessment',[{asOf:t,kind:'1H_ANSWER',valid:answer.valid}]);
    else if(statuses.BALANCED==='SUPPORTED')change('ASSESSED','balanced evidence condition met; descriptive only',[{asOf:t,kind:'ASSESSMENT',statuses}]);
    // Contradictory 1H context means wait, not automatic reversal.
   }else if(route.stage==='ASSESSED'){
    terminate('ASSESSMENT_RECORDED');
   }
  }
  assert.ok(transitions.length<=2,'one forward transition per observation, except explicit close/switch');
  last=t;previous={asOf:t,close:f.close,focus:clone(f.focus)};
  return clone({version:VERSION,symbol,asOf:t,route,transitions,answer,assessment,decisionAuthority:false});
 }
 return {step};
}
module.exports={create,STEP,VERSION,classify,profiles};

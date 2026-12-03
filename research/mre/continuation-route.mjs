// One narrow research route. No trade authority, no calibrated probabilities.
export const VERSION='continuation-frozen-break-level-v1';
export const STEP=14400000, MAX_AGE=24*STEP;
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const dir=s=>s==='UP'?1:s==='DOWN'?-1:0;
const copy=x=>JSON.parse(JSON.stringify(x));
export function createContinuation(symbol){
 let last=null,previous=null,route=null;
 function step(f,request){
  need(f.symbol===symbol&&Number.isSafeInteger(f.asOf)&&f.asOf>0&&typeof f.valid==='boolean','invalid frame');
  need(last===null||f.asOf===last+STEP,'noncontiguous frame');
  if(f.valid){
   need(['UP','DOWN','UNESTABLISHED'].includes(f.structure)&&[f.low,f.high,f.close].every(x=>Number.isFinite(x)&&x>0)&&f.low<=f.close&&f.close<=f.high,'invalid market facts');
   need(Array.isArray(f.events)&&f.events.every(e=>e.scope.symbol===symbol&&e.scope.timeframe==='4h'&&e.availableAt===f.asOf),'event scope/cutoff');
  }
  const transitions=[];let detail=null,suppressed=0,sameBarContact=false;
  const change=(to,reason,refs=[])=>{
   transitions.push({routeId:route.id,from:route.stage,to,reason,asOf:f.asOf,refs:copy(refs)});
   route.stage=to;route.stageAt=f.asOf;
  };
  const end=(to,reason,refs=[])=>{change(to,reason,refs);route=null};
  const seeds=f.valid?f.events.filter(e=>e.type==='BOS'&&dir(e.direction)!==0&&e.direction===f.structure):[];
  if(!f.valid){if(route)end('INVALIDATED','BASE_DATA_BLOCKED')}
  else if(route){
   suppressed=seeds.length;
   const opposite=f.events.find(e=>e.type==='CHOCH'&&dir(e.direction)===-route.dir);
   if(opposite)end('INVALIDATED','OPPOSITE_CHOCH',[opposite.eventId]);
   else if(dir(f.structure)!==route.dir)end('INVALIDATED','STRUCTURE_LOST');
   else if(f.asOf-route.started>=MAX_AGE)end('EXPIRED','HORIZON');
   else if(route.dir*(f.close-route.level)<0)end('INVALIDATED','CLOSE_BEYOND_FROZEN_LEVEL');
   else if(route.stage==='BOS_OBSERVED'){
    if(previous!==null&&route.dir*(f.close-previous)<0){
     sameBarContact=f.low<=route.level&&f.high>=route.level;
     change('PULLBACK_OBSERVED','COUNTER_DIRECTION_CLOSE');
    }
   }else if(route.stage==='PULLBACK_OBSERVED'){
    if(f.low<=route.level&&f.high>=route.level){
     route.contactAt=f.asOf;change('LEVEL_CONTACT','LATER_RANGE_INTERSECTION');
    }
   }else if(route.stage==='LEVEL_CONTACT'){
    const q={module:'B2C',timeframe:'1h',symbol,asOf:f.asOf,since:route.contactAt,routeId:route.id};
    let a;
    try{a=request(q)}catch(e){a={status:'BLOCKED',reason:'REQUEST_ERROR'};}
    detail={request:q,status:a?.status??'BLOCKED',reason:a?.reason??null};
    if(a?.status!=='VALID')end('INVALIDATED','DETAIL_DATA_BLOCKED');
    else{
     need(a.symbol===symbol&&a.timeframe==='1h'&&a.asOf===f.asOf&&['UP','DOWN','UNESTABLISHED'].includes(a.structure)&&Array.isArray(a.events),'detail scope/cutoff');
     need(a.events.every(e=>e.scope.symbol===symbol&&e.scope.timeframe==='1h'&&e.availableAt>route.contactAt&&e.availableAt<=f.asOf),'detail event chronology');
     if(dir(a.structure)===-route.dir)end('INVALIDATED','OPPOSITE_LOCAL_STRUCTURE');
     else{
      const fresh=a.events.find(e=>e.type==='BOS'&&dir(e.direction)===route.dir);
      detail.structure=a.structure;detail.freshEventId=fresh?.eventId??null;
      if(fresh&&dir(a.structure)===route.dir&&route.dir*(f.close-route.level)>0)end('ASSESSED','LOCAL_BOS_AND_FROZEN_LEVEL_HELD',[fresh.eventId]);
     }
    }
   }
  }else if(seeds.length===1){
   const e=seeds[0],level=f.levelFor(e);
   need(Number.isFinite(level)&&level>0&&routeSide(e,level,f.close),'invalid native BOS level');
   route={id:e.eventId,stage:'START',stageAt:f.asOf,started:f.asOf,dir:dir(e.direction),level,contactAt:null};
   change('BOS_OBSERVED','NATIVE_CONTINUATION_BOS',[e.eventId]);
  }else suppressed=seeds.length;
  last=f.asOf;previous=f.valid?f.close:null;
  return copy({version:VERSION,asOf:f.asOf,active:route,transitions,detail,suppressed,sameBarContact,decision:'WAIT',decisionAuthority:false});
 }
 return Object.freeze({step});
}
function routeSide(e,level,close){return dir(e.direction)*(close-level)>0}

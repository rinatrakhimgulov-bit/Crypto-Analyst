// One narrow research route. No trade authority, no calibrated probabilities.
export const VERSION='continuation-ablation-v1';
export const STEP=14400000, MAX_AGE=24*STEP;
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const dir=s=>s==='UP'?1:s==='DOWN'?-1:0;
const copy=x=>JSON.parse(JSON.stringify(x));
export const PROFILES=Object.freeze({
 EXACT_ORDERED:Object.freeze({bufferATR:0,sameBar:false}),
 BUFFER_ORDERED:Object.freeze({bufferATR:0.25,sameBar:false}),
 EXACT_COMPOSITE:Object.freeze({bufferATR:0,sameBar:true}),
 BUFFER_COMPOSITE:Object.freeze({bufferATR:0.25,sameBar:true})
});
export function createContinuation(symbol,profile,options={maxBars:24}){
 need(options&&Object.keys(options).length===1&&Number.isSafeInteger(options.maxBars)&&options.maxBars>=4&&options.maxBars<=48,'continuation horizon');
 const maxAge=options.maxBars*STEP;
 need(Object.hasOwn(PROFILES,profile),'unknown frozen profile');
 const policy=PROFILES[profile];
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
   transitions.push({routeId:route.id,from:route.stage,to,reason,asOf:f.asOf,refs:copy(refs),level:route.level,dir:route.dir,buffer:route.buffer,started:route.started});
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
   else if(f.asOf-route.started>=maxAge)end('EXPIRED','HORIZON');
   else if(route.dir*(f.close-route.level)<-route.buffer)end('INVALIDATED','CLOSE_BEYOND_FROZEN_LEVEL');
   else if(route.stage==='BOS_OBSERVED'){
    if(previous!==null&&route.dir*(f.close-previous)<0){
     sameBarContact=f.low<=route.level&&f.high>=route.level;
     change('PULLBACK_OBSERVED','COUNTER_DIRECTION_CLOSE');
     if(policy.sameBar&&sameBarContact){route.contactAt=f.asOf;change('LEVEL_CONTACT','COOBSERVED_PULLBACK_CONTACT');}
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
   const buffer=policy.bufferATR===0?0:policy.bufferATR*f.priorATR;
   need(Number.isFinite(buffer)&&buffer>=0&&(policy.bufferATR===0||buffer>0)&&level-buffer>0,'invalid frozen ATR buffer');
   route={id:e.eventId,stage:'START',stageAt:f.asOf,started:f.asOf,dir:dir(e.direction),level,buffer,contactAt:null};
   change('BOS_OBSERVED','NATIVE_CONTINUATION_BOS',[e.eventId]);
  }else suppressed=seeds.length;
  last=f.asOf;previous=f.valid?f.close:null;
  return copy({version:VERSION,profile,asOf:f.asOf,active:route,transitions,detail,suppressed,sameBarContact,decision:'WAIT',decisionAuthority:false});
 }
 return Object.freeze({step});
}
function routeSide(e,level,close){return dir(e.direction)*(close-level)>0}

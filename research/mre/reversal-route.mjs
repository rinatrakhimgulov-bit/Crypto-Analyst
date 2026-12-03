// Isolated research route: CHoCH is a hypothesis trigger, not a confirmed reversal.
export const VERSION='reversal-acceptance-v1';
export const POLICY=Object.freeze({maxBars:12,stepMs:14400000});
const dir=s=>s==='UP'?1:s==='DOWN'?-1:0;
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
export function createReversal(symbol,options={maxBars:12,detailEveryBars:1}){
 need(options&&Object.keys(options).length===2&&Number.isSafeInteger(options.maxBars)&&options.maxBars>=2&&options.maxBars<=24&&Number.isSafeInteger(options.detailEveryBars)&&options.detailEveryBars>=1&&options.detailEveryBars<=4&&options.detailEveryBars<options.maxBars,'reversal settings');
 const maxBars=options.maxBars,detailEveryBars=options.detailEveryBars;
 let active=null,last=null;
 function step(f,ask){
  need(f.symbol===symbol&&Number.isSafeInteger(f.asOf)&&f.asOf>0&&typeof f.valid==='boolean','invalid frame');
  need(last===null||f.asOf===last+POLICY.stepMs,'noncontiguous frame');
  const transitions=[];let detail=null;
  const change=(to,reason,refs=[])=>{
   transitions.push({routeId:active.id,from:active.stage,to,reason,asOf:f.asOf,refs,dir:active.dir,level:active.level});
   active.stage=to;
  };
  const end=(to,reason,refs=[])=>{change(to,reason,refs);active=null};
  if(f.valid){
   need(['UP','DOWN','UNESTABLISHED'].includes(f.structure)&&Number.isFinite(f.close)&&f.close>0,'market facts');
   need(Array.isArray(f.events)&&f.events.every(e=>e.scope.symbol===symbol&&e.scope.timeframe==='4h'&&e.availableAt===f.asOf),'event scope/cutoff');
  }
  if(!f.valid){if(active)end('INVALIDATED','BASE_DATA_BLOCKED');}
  else if(active){
   const opposite=f.events.find(e=>e.type==='CHOCH'&&dir(e.direction)===-active.dir);
   if(opposite)end('INVALIDATED','OPPOSITE_CHOCH',[opposite.eventId]);
   else if(dir(f.structure)!==active.dir)end('INVALIDATED','STRUCTURE_LOST');
   else if(f.asOf-active.started>=maxBars*POLICY.stepMs)end('EXPIRED','HORIZON');
   else if(active.dir*(f.close-active.level)<0)end('INVALIDATED','RECLAIM_OF_BROKEN_LEVEL');
   else if(((f.asOf-active.started)/POLICY.stepMs)%detailEveryBars===0){
    // Only on a strictly later closed 4H observation; never infer intrabar ordering.
    const q={module:'B2C',symbol,timeframe:'1h',asOf:f.asOf,since:active.started,routeId:active.id};
    let a;try{a=ask(q)}catch(e){a={status:'BLOCKED',reason:'REQUEST_ERROR'}}
    detail={request:q,status:a?.status??'BLOCKED',reason:a?.reason??null};
    if(a?.status!=='VALID')end('INVALIDATED','DETAIL_DATA_BLOCKED');
    else{
     need(a.symbol===symbol&&a.timeframe==='1h'&&a.asOf===f.asOf&&['UP','DOWN','UNESTABLISHED'].includes(a.structure)&&Array.isArray(a.events),'detail scope/cutoff');
     need(a.events.every(e=>e.scope.symbol===symbol&&e.scope.timeframe==='1h'&&e.availableAt>active.started&&e.availableAt<=f.asOf),'detail event chronology');
     const fresh=a.events.find(e=>e.type==='BOS'&&dir(e.direction)===active.dir);
     detail.structure=a.structure;detail.freshEventId=fresh?.eventId??null;
     // Local countertrend is unresolved, not evidence for the opposite 4H route.
     if(fresh&&dir(a.structure)===active.dir&&active.dir*(f.close-active.level)>0)end('ASSESSED','LOCAL_BOS_AND_NEW_SIDE_HELD',[fresh.eventId]);
    }
   }
  }else{
   const seeds=f.events.filter(e=>e.type==='CHOCH'&&dir(e.direction)!==0&&e.direction===f.structure);
   if(seeds.length===1){
    const e=seeds[0],level=f.levelFor(e);
    need(Number.isFinite(level)&&level>0&&dir(e.direction)*(f.close-level)>0,'invalid native CHOCH level');
    active={id:e.eventId,stage:'START',dir:dir(e.direction),level,started:f.asOf};
    change('CHOCH_OBSERVED','NATIVE_REVERSAL_CHOCH',[e.eventId]);
   }
  }
  last=f.asOf;
  return JSON.parse(JSON.stringify({version:VERSION,asOf:f.asOf,active,transitions,detail,decision:'WAIT',decisionAuthority:false}));
 }
 return Object.freeze({step});
}

// B7 v2 R1: causal research hypotheses, no production authority or calibrated probabilities.
const STEP=900000,LAG=500,TTL=48;
const sideOf=x=>x==='UP'?'LONG':x==='DOWN'?'SHORT':null;
const sign=s=>s==='LONG'?1:-1;
const goodZone=z=>z&&Number.isFinite(z.lower)&&Number.isFinite(z.upper)&&z.lower>0&&z.upper>=z.lower;
const touch=(b,z)=>goodZone(z)&&b.low<=z.upper&&b.high>=z.lower;
const boundary=(z,s)=>s==='LONG'?z.upper:z.lower;
const outer=(z,s)=>s==='LONG'?z.lower:z.upper;
const copy=x=>JSON.parse(JSON.stringify(x));
const terminal=new Set(['INVALIDATED','EXPIRED','TRIGGERED']);
export function createContextHypothesisEngine(){
 let previous=null,scope=null,active=[];
 const seen=new Set(),counts={},transitions={};
 const bump=(o,k)=>o[k]=(o[k]??0)+1;
 const change=(x,status,at,reason)=>{
  bump(transitions,x.status+'->'+status);x.status=status;x.trace.push({status,at,reason});
 };
 function observe(input){
  const at=input?.at,b=input?.bar;
  if(!Number.isSafeInteger(at)||typeof input?.scope!=='string'||!input.scope||scope!==null&&scope!==input.scope)throw Error('B7V2_SCOPE_TIME');
  if(previous&&at<=previous.at)throw Error('B7V2_OUT_OF_ORDER');
  scope=input.scope;
  const ended=[],triggered=[],born=[];
  if(input.status!=='VALID'||!b||b.close_time_ms+LAG>at||![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)||b.high<Math.max(b.open,b.low,b.close)||b.low>Math.min(b.open,b.high,b.close)||!input.views?.['1h']||!input.views?.['4h']||!input.views?.['15m']){
   for(const h of active){change(h,'INVALIDATED',at,'QUALITY_OR_GAP');ended.push(copy(h));}
   active=[];previous=null;bump(counts,'blocked');return {status:'BLOCKED',triggered,born,ended,active:[],decision_authority:'NONE'};
  }
  if(!Array.isArray(input.events)||input.events.some(e=>!Number.isSafeInteger(e.available_at_ms)||e.available_at_ms>at))throw Error('B7V2_FUTURE_EVENT');
  if(previous&&b.close_time_ms!==previous.bar.close_time_ms+STEP){
   for(const h of active){change(h,'INVALIDATED',at,'OBSERVATION_GAP');ended.push(copy(h));}active=[];previous=null;bump(counts,'gap');
  }
  if(b.close_time_ms+LAG>at||at-b.close_time_ms>=STEP)throw Error('B7V2_STALE_BAR');
  const p=previous,allowed=sideOf(input.global);
  const currentEvents=input.events.filter(e=>e.available_at_ms>b.close_time_ms&&e.available_at_ms<=at&&e.breaking_candle_close_time_ms===b.close_time_ms&&e.confirmation_method==='CLOSED_CANDLE_CLOSE');
  const fresh=s=>currentEvents.filter(e=>e.direction===(s==='LONG'?'BULLISH':'BEARISH')&&/(BOS|CHOCH)$/.test(e.event_type));
  const tag=s=>{const f=input.candleFeatures;if(f?.status!=='VALID')return 'UNKNOWN';return s==='LONG'?(f.hammer||f.bullish_engulfing?'WITH':f.shooting_star||f.bearish_engulfing?'AGAINST':'NONE'):(f.shooting_star||f.bearish_engulfing?'WITH':f.hammer||f.bullish_engulfing?'AGAINST':'NONE');};
  const ctx=()=>({global:input.global,phase:input.phase,structure1h:input.views['1h'].structure,structure15m:input.views['15m'].structure,atr:input.atr??null,impulse:input.impulse??null,avwap:input.avwap??[],rays:input.views['15m'].rays??[],nearestSupport:input.views['15m'].nearestSupport??null,nearestResistance:input.views['15m'].nearestResistance??null});
  for(const h of active){
   if(h.side!==allowed){change(h,'INVALIDATED',at,'DAILY_DIRECTION_CHANGED_OR_UNKNOWN');ended.push(copy(h));continue;}
   const d=sign(h.side),stopTouched=d===1?b.low<=h.stop:b.high>=h.stop;
   // No same-bar ordering inference: a stop touch defeats any later close trigger.
   if(stopTouched){change(h,'INVALIDATED',at,'FROZEN_BOUNDARY_TOUCHED');ended.push(copy(h));continue;}
   if(at-h.bornAt>=TTL*STEP){change(h,'EXPIRED',at,'FIXED_48_BAR_LIFETIME');ended.push(copy(h));continue;}
   if(h.route==='PULLBACK'&&sideOf(input.views['4h'].structure)!==h.side){change(h,'INVALIDATED',at,'PARENT_STRUCTURE_CHANGED');ended.push(copy(h));continue;}
   if(h.route==='RANGE_REJECTION'&&input.range&&input.range.support.id!==h.rangeSupportId&&input.range.resistance.id!==h.rangeResistanceId){change(h,'INVALIDATED',at,'RANGE_REPLACED');ended.push(copy(h));continue;}
   if(h.route==='RANGE_REJECTION'&&((h.side==='LONG'&&input.phase==='RANGE_EXIT_DOWN')||(h.side==='SHORT'&&input.phase==='RANGE_EXIT_UP'))){change(h,'INVALIDATED',at,'RANGE_EXIT_AGAINST');ended.push(copy(h));continue;}
   if(h.status==='WATCHING'){
    if(d*(b.close-h.reclaim)>0){
     h.formedAt=at;h.triggerLevel=d===1?b.high:b.low;h.formationPattern=tag(h.side);h.formationContext=ctx();
     change(h,'FORMING',at,'LATER_CLOSE_RECLAIMS_FROZEN_LEVEL');
    }
   }else if(h.status==='FORMING'&&at>h.formedAt&&d*(b.close-h.triggerLevel)>0&&d*(b.close-h.stop)>0){
    h.triggerAt=at;h.triggerPattern=tag(h.side);h.freshStructureIds=fresh(h.side).map(e=>e.event_id);
    h.triggerContext=ctx();h.referencePrice=b.close;
    const z=d===1?input.views['15m'].nearestResistance:input.views['15m'].nearestSupport;
    h.spaceR=goodZone(z)?Math.max(z.lower-b.close,b.close-z.upper,0)/Math.abs(b.close-h.stop):null;
    change(h,'CANDIDATE',at,'LATER_CLOSE_BEYOND_FORMATION_EXTREME');
    change(h,'READY',at,'POSITIVE_FROZEN_REFERENCE_RISK_ONLY');
    change(h,'TRIGGERED',at,'RESEARCH_OBSERVATION_NOT_ORDER');
    triggered.push(copy(h));ended.push(copy(h));
   }
  }
  active=active.filter(h=>!terminal.has(h.status));
  function seed(route,side,zone,key,stop,extra={}){
   if(!goodZone(zone)||!Number.isFinite(stop)||stop<=0||sign(side)*(b.close-stop)<=0)return;
   const id=JSON.stringify([scope,route,side,key,b.close_time_ms]);
   if(seen.has(id)||active.some(h=>h.route===route&&h.side===side)||ended.some(h=>h.route===route&&h.side===side))return;
   seen.add(id);const h={id,route,version:'B7V2_R1',side,scope,bornAt:at,status:'WATCHING',zone:copy(zone),stop,reclaim:boundary(zone,side),seedPattern:tag(side),seedContext:ctx(),trace:[{status:'WATCHING',at,reason:'CAUSAL_ROUTE_SEED'}],...extra};
   active.push(h);born.push(copy(h));bump(counts,'seed_'+route);
  }
  if(p){
   for(const side of allowed?[allowed]:[]){
    const d=sign(side),role=side==='LONG'?'nearestSupport':'nearestResistance';
    const z=p.views['1h'][role],parentSide=sideOf(p.views['4h'].structure),opposite=sideOf(p.views['1h'].structure)!==null&&sideOf(p.views['1h'].structure)!==side;
    // Opposing confirmed 1H structure, not merely a candle of another colour.
    if(parentSide===side&&opposite&&touch(b,z)&&!touch(p.bar,z))seed('PULLBACK',side,z,z.id,d===1?Math.min(z.lower,b.low):Math.max(z.upper,b.high),{relativeDaily:sideOf(p.global)===side?'WITH':'AGAINST_OR_UNKNOWN'});
    const range=p.range;
    if(range&&goodZone(range.support)&&goodZone(range.resistance)){
     const rz=side==='LONG'?range.support:range.resistance,breakZ=side==='LONG'?range.resistance:range.support;
     if(touch(b,rz)&&!touch(p.bar,rz)&&d*(b.close-outer(rz,side))>0)seed('RANGE_REJECTION',side,rz,rz.id,d===1?Math.min(rz.lower,b.low):Math.max(rz.upper,b.high),{rangeSupportId:range.support.id,rangeResistanceId:range.resistance.id});
     if(d*(p.bar.close-boundary(breakZ,side))<=0&&d*(b.close-boundary(breakZ,side))>0)seed('RANGE_BREAK_HOLD',side,breakZ,breakZ.id,outer(breakZ,side),{rangeSupportId:range.support.id,rangeResistanceId:range.resistance.id});
    }
    const rev=fresh(side).find(e=>e.event_type.endsWith('_CHOCH'));
    if(rev&&touch(b,z)&&sideOf(p.views['15m'].structure)!==side&&sideOf(p.views['15m'].structure)!==null)seed('LOCAL_REVERSAL',side,z,rev.event_id,d===1?Math.min(z.lower,b.low):Math.max(z.upper,b.high),{seedEventId:rev.event_id});
   }
  }
  previous=copy(input);bump(counts,'valid');for(const h of triggered)bump(counts,'trigger_'+h.route);
  return {status:'VALID',triggered,born,ended,active:copy(active),conflict:new Set(triggered.map(h=>h.side)).size>1,decision_authority:'NONE'};
 }
 return {observe,summary:()=>({counts:copy(counts),transitions:copy(transitions),active:copy(active),authority:'NONE'})};
}

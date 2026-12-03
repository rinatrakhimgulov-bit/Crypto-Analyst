import {POLICY_VERSION,STEP,LAG,TTL_BARS,FAMILIES,sign,sideOf,candleTag} from './b7-small-core-policy.mjs';
// Session-scoped, bounded diagnostic memory. No trade authority, no storage I/O.
const copy=x=>JSON.parse(JSON.stringify(x));
const progressed=new Set(['FORMING','CANDIDATE','READY']);
const structures=new Set(['UP','DOWN','UNESTABLISHED']);
const frameSteps={'1d':86400000,'4h':14400000,'1h':3600000,'15m':STEP};
const byId=(a,b)=>a.id.localeCompare(b.id);
function valid(x){
 const b=x?.bar;
 return x?.status==='VALID'&&typeof x.scope==='string'&&x.scope.length>0&&Number.isSafeInteger(x.at)&&
  Number.isSafeInteger(b?.open_time_ms)&&Number.isSafeInteger(b?.close_time_ms)&&b.close_time_ms-b.open_time_ms===STEP&&b.open_time_ms%STEP===0&&
  ['CONFIRMED','TIME_DERIVED'].includes(b.closed_state)&&b.close_time_ms+LAG<=x.at&&x.at-b.close_time_ms<STEP&&
  [b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)&&b.high>=Math.max(b.open,b.low,b.close)&&b.low<=Math.min(b.open,b.high,b.close)&&
  structures.has(x.global)&&Object.entries(frameSteps).every(([tf,step])=>{const f=x.views?.[tf];return structures.has(f?.structure)&&Number.isSafeInteger(f.closedAt)&&f.closedAt+LAG<=x.at&&x.at-f.closedAt<step;})&&x.views['1d'].structure===x.global&&x.views['15m'].closedAt===b.close_time_ms&&
  Array.isArray(x.events)&&x.events.every(e=>typeof e.event_id==='string'&&Number.isSafeInteger(e.available_at_ms)&&e.available_at_ms<=x.at&&Number.isSafeInteger(e.breaking_candle_close_time_ms)&&e.breaking_candle_close_time_ms<=b.close_time_ms&&e.available_at_ms>=e.breaking_candle_close_time_ms);
}
const zone=z=>z?{id:z.id,lower:z.lower,upper:z.upper}:null;
function fingerprint(x){const b=x.bar;return JSON.stringify([b.open_time_ms,b.close_time_ms,b.open,b.high,b.low,b.close,x.global,x.phase,Object.entries(frameSteps).map(([tf])=>{const f=x.views[tf];return [tf,f.structure,f.closedAt,zone(f.nearestSupport),zone(f.nearestResistance)];}),zone(x.range?.support),zone(x.range?.resistance),x.events.filter(e=>e.breaking_candle_close_time_ms===b.close_time_ms).map(e=>[e.event_id,e.event_type,e.direction,e.available_at_ms,e.confirmation_method]).sort(),candleTag(x.candleFeatures,'LONG')]);}
function newState(){return {previous:null,at:null,closed:null,fingerprint:null,active:[],archive:[],archiveDropped:0,last:null};}
const MAX_SCOPES=64,MAX_ARCHIVE=128;
export function createB7SmallCore(){
 const scopes=new Map();
 function record(h,status,at,closedAt,reason,evidence={}){
  h.status=status;h.last_update=at;h.trace.push({status,at,closedAt,reason,evidence:copy(evidence)});
 }
 function archive(s,h){s.archive.push(copy(h));if(s.archive.length>MAX_ARCHIVE){s.archive.shift();s.archiveDropped++;}}
 function result(s,scope,at,assessment,reason,extra={}){
  return {version:POLICY_VERSION,status:assessment==='BLOCKED'?'BLOCKED':'VALID',scope,at,assessment,reason,decision:'WAIT',decision_authority:'NONE',active:copy(s?.active??[]),born:[],ended:[],selected:null,newSelection:false,repeated:false,archiveDropped:s?.archiveDropped??0,...extra};
 }
 function block(scope,reason='QUALITY_BLOCKED',at=null){
  const s=scopes.get(scope),ended=[];
  if(s){const stamp=Number.isSafeInteger(at)&&at>=(s.at??0)?at:null;
   for(const h of s.active){record(h,'INVALIDATED',stamp,s.closed,reason,{lastValidCutoff:s.at});ended.push(copy(h));archive(s,h);}
   s.active=[];s.previous=null;s.fingerprint=null;s.last=null;
   if(stamp!==null)s.at=stamp;
  }
  return result(s,scope,at,'BLOCKED',reason,{ended});
 }
 function observe(x){
  const scope=x?.scope,at=x?.at;
  if(typeof scope!=='string'||!scope)return result(null,null,at??null,'BLOCKED','SCOPE_INVALID');
  if(!valid(x))return block(scope,'QUALITY_OR_CAUSALITY',at);
  let s=scopes.get(scope);if(!s){if(scopes.size>=MAX_SCOPES)return result(null,scope,at,'BLOCKED','SESSION_SCOPE_LIMIT');s=newState();scopes.set(scope,s);}
  const b=x.bar,closed=b.close_time_ms,fp=fingerprint(x);
  if(s.at!==null&&at<s.at||s.closed!==null&&closed<s.closed)return block(scope,'OUT_OF_ORDER',at);
  if(closed===s.closed){
   if(!s.previous)return result(s,scope,at,'BLOCKED','AWAIT_NEW_CLOSED_BAR');
   if(fp!==s.fingerprint)return block(scope,'CLOSED_CONTEXT_REVISION',at);
   s.at=at;
   return {...copy(s.last),at,repeated:true,newSelection:false,born:[],ended:[]};
  }
  const born=[],ended=[];
  if(s.closed!==null&&closed!==s.closed+STEP){
   const r=block(scope,'OBSERVATION_GAP',at);ended.push(...r.ended);
  }
  const p=s.previous;
  const fresh=x.events.filter(e=>e.breaking_candle_close_time_ms===closed&&e.available_at_ms>=closed+LAG&&e.confirmation_method==='CLOSED_CANDLE_CLOSE'&&['BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH','INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK'].includes(e.event_type)&&e.direction===(e.event_type.includes('BULLISH')?'BULLISH':'BEARISH'));
  for(const h of s.active.slice().sort(byId)){
   const d=sign(h.side),family=FAMILIES[h.family],tag=candleTag(x.candleFeatures,h.side);
   const evidence={close:b.close,low:b.low,high:b.high,candleTag:tag,global:x.global,phase:x.phase,localStructure:x.views['15m'].structure,eventIds:fresh.map(e=>e.event_id).sort()};
   const kill=(d===1?b.low<=h.invalidation.price:b.high>=h.invalidation.price)?'FROZEN_BOUNDARY_TOUCHED':closed-h.opened_closed_at>=TTL_BARS*STEP?'LIFETIME_EXPIRED':family.invalidates(h,x);
   if(kill){record(h,kill==='LIFETIME_EXPIRED'?'EXPIRED':'INVALIDATED',at,closed,kill,evidence);ended.push(copy(h));archive(s,h);continue;}
   const matching=fresh.filter(e=>e.direction===(d===1?'BULLISH':'BEARISH'));
   // Only events from formation onward are admitted as structural confirmation.
   if(h.status!=='WATCHING'||d*(b.close-h.reclaim)>0){
    for(const e of matching)if(!h.evidence.some(y=>y.id===e.event_id))h.evidence.push({id:e.event_id,source:'B2C_15M',type:e.event_type,available_at:e.available_at_ms,closed_at:closed});
   }
   if(h.status==='WATCHING'&&d*(b.close-h.reclaim)>0){
    h.formed_closed_at=closed;h.trigger_level=d===1?b.high:b.low;
    record(h,'FORMING',at,closed,'LATER_CLOSE_RECLAIMS_LEVEL',evidence);
   }else if(h.status==='FORMING'&&closed>h.formed_closed_at&&d*(b.close-h.trigger_level)>0){
    h.candidate_closed_at=closed;record(h,'CANDIDATE',at,closed,'LATER_CLOSE_BEYOND_FORMATION_EXTREME',evidence);
   }else if(h.status==='CANDIDATE'&&closed>h.candidate_closed_at&&d*(b.close-h.trigger_level)>0&&sideOf(x.views['15m'].structure)===h.side&&h.evidence.some(e=>e.source==='B2C_15M'&&e.closed_at>=h.formed_closed_at)){
    h.ready_closed_at=closed;record(h,'READY',at,closed,'SEPARATE_CLOSE_WITH_CAUSAL_STRUCTURE',evidence);
   }else if(h.status==='READY'&&(d*(b.close-h.trigger_level)<=0||sideOf(x.views['15m'].structure)!==h.side)){
    h.candidate_closed_at=closed;record(h,'CANDIDATE',at,closed,'READINESS_LOST',evidence);
   }else record(h,h.status,at,closed,'OBSERVED_NO_TRANSITION',evidence);
  }
  s.active=s.active.filter(h=>!['INVALIDATED','EXPIRED'].includes(h.status));
  if(p)for(const [family,policy] of Object.entries(FAMILIES))for(const side of ['LONG','SHORT']){
   if(s.active.some(h=>h.family===family&&h.side===side)||ended.some(h=>h.family===family&&h.side===side))continue;
   const seed=policy.seed(p,x,side);if(!seed)continue;
   const id=JSON.stringify([scope,POLICY_VERSION,family,side,seed.zone.id,closed]);
   const h={id,family,version:POLICY_VERSION,scope,side,status:'WATCHING',opened_at:at,opened_closed_at:closed,last_update:at,invalidation:{price:seed.stop,source:'FROZEN_PRIOR_ZONE_AND_TOUCH_EXTREME'},zone:seed.zone,reclaim:seed.reclaim,range:seed.range??null,reported_at:null,evidence:[{id:seed.zone.id,source:'PRIOR_CONTEXT',available_at:p.at,closed_at:p.bar.close_time_ms}],trace:[]};
   record(h,'WATCHING',at,closed,'PRIOR_CONTEXT_TOUCH',{candleTag:candleTag(x.candleFeatures,side),global:x.global,phase:x.phase,zone:seed.zone});s.active.push(h);born.push(copy(h));
  }
  s.active.sort(byId);
  const contenders=s.active.filter(h=>progressed.has(h.status)),ready=contenders.filter(h=>h.status==='READY');
  let assessment='INSUFFICIENT',reason=p?'NO_READY_HYPOTHESIS':'WARMUP_OR_GAP',selected=null,newSelection=false;
  if(new Set(contenders.map(h=>h.side)).size>1){assessment='CONFLICT';reason='OPPOSING_PROGRESSED_HYPOTHESES';}
  else if(ready.length>1){assessment='CONFLICT';reason='MULTIPLE_READY_NO_RANKING';}
  else if(ready.length===1){const h=ready[0];assessment='DOMINANT';reason='SOLE_READY_NO_OPPOSING_PROGRESS';newSelection=h.reported_at===null;if(newSelection){h.reported_at=at;record(h,'READY',at,closed,'FIRST_RESEARCH_SELECTION',{referencePrice:b.close});}selected=copy(h);}
  s.previous=copy(x);s.at=at;s.closed=closed;s.fingerprint=fp;
  s.last=result(s,scope,at,assessment,reason,{selected,newSelection,born,ended});
  return copy(s.last);
 }
 function snapshot(scope){const s=scopes.get(scope);return s?{scope,active:copy(s.active),archive:copy(s.archive),archiveDropped:s.archiveDropped,lastCutoff:s.at}:null;}
 return Object.freeze({observe,block,snapshot});
}

'use strict';
// Research-only structural hypotheses. A state is not a probability or entry permission.
const assert=require('node:assert/strict');
const LIFE_BARS=12;
const TYPES=new Set(['BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
const TERMINAL=new Set(['INVALIDATED','EXPIRED']);
function createLifecycle(step,lag=500,policy='STRICT_BASELINE'){
  assert(['STRICT_BASELINE','ANCHOR_CHALLENGE'].includes(policy),'LIFE_POLICY_VARIANT');
  assert(Number.isSafeInteger(step)&&step>0&&Number.isSafeInteger(lag)&&lag>=0&&lag<step,'LIFE_POLICY');
  return {step,lag,policy,last:null,scope:null,active:[],seen:new Set(),stats:{cutoffs:0,seeds:0,missing_protection:0,inconsistent_seed:0,created:0,invalidated:0,expired:0,parallel_cutoffs:0,active_cutoffs:0},states:{},transitions:{},terminal_reasons:{}};
}
function count(obj,key){obj[key]=(obj[key]||0)+1;}
function observeLifecycle(l,structure,evidence,candle){
  const t=structure?.analysis_as_of_ms;
  assert(structure?.status==='VALID'&&structure.admission?.status==='ADMITTED'&&evidence?.as_of_ms===t,'LIFE_ADMISSION');
  assert(typeof structure.symbol==='string'&&typeof structure.timeframe==='string','LIFE_SCOPE');
  const scope=structure.symbol+'|'+structure.timeframe;
  assert(l.scope===null||l.scope===scope,'LIFE_SCOPE');
  assert(Number.isSafeInteger(t)&&(l.last===null||t===l.last+l.step),'LIFE_GAP_OR_ORDER');
  assert(Number.isFinite(candle?.close)&&candle.close>0&&candle.close_time_ms+l.lag===t,'LIFE_CANDLE');
  assert(Array.isArray(structure.events)&&Array.isArray(evidence.active),'LIFE_INPUT');
  for(const e of structure.events)assert(Number.isSafeInteger(e.available_at_ms)&&e.available_at_ms<=t,'LIFE_FUTURE_EVENT');
  for(const e of evidence.active)assert(Number.isSafeInteger(e.first_at_ms)&&Number.isSafeInteger(e.last_at_ms)&&e.first_at_ms<=e.last_at_ms&&e.last_at_ms<=t,'LIFE_FUTURE_EVIDENCE');
  const fresh=structure.events.filter(e=>TYPES.has(e.event_type)&&e.available_at_ms===t);
  const p=structure.protected_level;
  if(p)assert(Number.isSafeInteger(p.available_at_ms)&&p.available_at_ms<=t,'LIFE_FUTURE_PROTECTION');
  l.stats.cutoffs++;
  const observed=[];
  const update=(h,state,reason)=>{
    if(h.state!==state){count(l.transitions,h.state+' -> '+state);h.state=state;h.state_since_ms=t;}
    if(TERMINAL.has(state)){
      h.terminal_reason=reason;count(l.terminal_reasons,reason);
      l.stats[state==='EXPIRED'?'expired':'invalidated']++;
    }
  };
  for(const h of l.active){
    const age=(t-h.born_at_ms)/l.step;
    const crossed=h.direction==='BULLISH'?candle.close<h.invalidation_level:candle.close>h.invalidation_level;
    const opposite=fresh.some(e=>e.event_type.endsWith('_CHOCH')&&e.direction!==h.direction);
    if(opposite&&l.policy==='ANCHOR_CHALLENGE')h.opposite_choch_seen=true;
    if(crossed||(opposite&&l.policy==='STRICT_BASELINE'))update(h,'INVALIDATED',crossed?'FROZEN_PROTECTED_LEVEL_CLOSE_CROSS':'OPPOSITE_CHOCH');
    else if(age>=LIFE_BARS)update(h,'EXPIRED','FIXED_RESEARCH_LIFETIME');
    else{
      // Exclude episodes whose source window overlaps the seed candle; these may describe the same move.
      const later=evidence.active.filter(e=>e.kind==='IMPULSE_EPISODE'&&e.first_at_ms>h.born_at_ms&&Number.isSafeInteger(e.source_start_open_time_ms)&&e.source_start_open_time_ms>h.born_at_ms-l.lag);
      const usable=l.policy==='ANCHOR_CHALLENGE'?later.filter(e=>(t-e.last_at_ms)/l.step<=3):later;
      const same=usable.filter(e=>e.direction===h.direction);
      const opposing=usable.filter(e=>e.direction!==h.direction);
      if(same.length)h.ever_supported=true;
      h.support_ids=same.map(e=>e.id);
      h.opposition_ids=opposing.map(e=>e.id);
      update(h,opposing.length||h.opposite_choch_seen?'CHALLENGED':same.length?'DEVELOPING':h.ever_supported?'SUPPORT_AGED':'OBSERVED',null);
    }
    observed.push({...h,support_ids:[...h.support_ids],opposition_ids:[...h.opposition_ids],age_bars:age});
  }
  l.active=l.active.filter(h=>!TERMINAL.has(h.state));
  for(const e of fresh){
    if(l.seen.has(e.event_id))continue;
    l.seen.add(e.event_id);l.stats.seeds++;
    if(!p||!Number.isFinite(p.price)||p.price<=0||typeof p.pivot_id!=='string'||!p.pivot_id){l.stats.missing_protection++;continue;}
    if((e.direction==='BULLISH'&&(structure.structure_state!=='UP'||p.price>=candle.close))||
       (e.direction==='BEARISH'&&(structure.structure_state!=='DOWN'||p.price<=candle.close))||
       !['BULLISH','BEARISH'].includes(e.direction)){l.stats.inconsistent_seed++;continue;}
    const h={id:e.event_id,event_type:e.event_type,direction:e.direction,born_at_ms:t,state:'OBSERVED',state_since_ms:t,
      invalidation_level:p.price,invalidation_pivot_id:p.pivot_id,invalidation_available_at_ms:p.available_at_ms,
      ever_supported:false,opposite_choch_seen:false,support_ids:[],opposition_ids:[],terminal_reason:null};
    l.active.push(h);l.stats.created++;
    count(l.transitions,'NEW -> OBSERVED');
    observed.push({...h,support_ids:[],opposition_ids:[],age_bars:0});
  }
  if(l.active.length)l.stats.active_cutoffs++;
  if(l.active.some(h=>h.direction==='BULLISH')&&l.active.some(h=>h.direction==='BEARISH'))l.stats.parallel_cutoffs++;
  for(const h of observed)count(l.states,h.state);
  l.last=t;l.scope=scope;
  return observed;
}
function finishLifecycle(l){
  return {...l.stats,active:l.active.length,states:{...l.states},transitions:{...l.transitions},
    terminal_reasons:{...l.terminal_reasons},lifetime_bars:LIFE_BARS,policy:l.policy};
}
module.exports={createLifecycle,observeLifecycle,finishLifecycle};

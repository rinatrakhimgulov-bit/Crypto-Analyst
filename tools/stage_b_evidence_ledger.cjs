'use strict';
// Research-only observation ledger. No scoring, trading decisions, or retroactive evidence.
const assert=require('node:assert/strict');
const TYPES=new Set(['BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
const IMPULSES=new Set(['BULLISH_IMPULSE','BEARISH_IMPULSE','STRONG_SELL_OFF']);
const STEP={'1h':3600000,'4h':14400000,'1d':86400000};
function createLedger(symbol,timeframe,venue='binance',lag=500){
  assert(typeof symbol==='string'&&symbol&&STEP[timeframe]&&typeof venue==='string'&&venue,'LEDGER_SCOPE');
  assert(Number.isSafeInteger(lag)&&lag>=0&&lag<STEP[timeframe],'LEDGER_LAG');
  return {scope:{symbol,timeframe,venue},step:STEP[timeframe],lag,last:null,structure:new Map(),episodes:[],current:null,active:[],
    stats:{cutoffs:0,structure_events:0,late_unique_structure_events:0,structure_reappearances:0,impulse_observations:0,impulse_episodes:0,continued_observations:0,neutral_observations:0,expired_structure:0,expired_impulse:0,overlap_cutoffs:0}};
}
function observe(l,structure,impulse){
  const t=structure?.analysis_as_of_ms;
  for(const p of [structure,impulse]){
    assert(p&&p.status==='VALID'&&p.admission?.status==='ADMITTED','LEDGER_ADMISSION');
    assert(p.symbol===l.scope.symbol&&p.timeframe===l.scope.timeframe&&p.analysis_as_of_ms===t,'LEDGER_SCOPE');
    assert(typeof p.snapshot_id==='string'&&p.snapshot_id===structure.snapshot_id,'LEDGER_SNAPSHOT');
  }
  assert(Number.isSafeInteger(t)&&(l.last===null||t===l.last+l.step),'LEDGER_GAP_OR_ORDER');
  assert(Array.isArray(structure.events),'LEDGER_EVENTS');
  const im=impulse.event;
  assert(im&&Number.isSafeInteger(im.window_end_close_time_ms)&&im.window_end_close_time_ms+l.lag===t,'LEDGER_IMPULSE_TIME');
  assert(Number.isSafeInteger(im.window_start_open_time_ms)&&im.window_start_open_time_ms<=im.window_end_close_time_ms,'LEDGER_IMPULSE_WINDOW');
  // Validate all structural evidence before modifying state.
  const newEvents=[];
  const ids=new Set();
  for(const e of structure.events){
    assert(Number.isSafeInteger(e.available_at_ms)&&e.available_at_ms<=t,'LEDGER_FUTURE_STRUCTURE');
    if(!TYPES.has(e.event_type))continue;
    assert(typeof e.event_id==='string'&&e.event_id&&!ids.has(e.event_id),'LEDGER_EVENT_ID');
    ids.add(e.event_id);
    assert(e.direction===(e.event_type.startsWith('BULLISH')?'BULLISH':'BEARISH')&&Number.isFinite(e.level_price)&&e.level_price>0,'LEDGER_EVENT_GEOMETRY');
    const signature=JSON.stringify([e.event_type,e.direction,e.available_at_ms,e.level_price]);
    const old=l.structure.get(e.event_id);
    assert(!old||old.signature===signature,'LEDGER_EVENT_REVISION');
    newEvents.push({e,signature,old});
  }
  const direction=IMPULSES.has(im.classification)?im.direction:null;
  assert(direction===null||['BULLISH','BEARISH'].includes(direction),'LEDGER_IMPULSE_DIRECTION');
  l.stats.cutoffs++;
  for(const {e,signature,old} of newEvents){
    if(old){l.stats.structure_reappearances++;continue;}
    const atCutoff=e.available_at_ms===t;
    l.structure.set(e.event_id,{signature,observed_at_ms:t,available_at_ms:e.available_at_ms,admitted_at_observation:atCutoff});
    if(!atCutoff){if(l.last!==null&&e.available_at_ms>l.first)l.stats.late_unique_structure_events++;continue;}
    l.stats.structure_events++;
    l.active.push({kind:'STRUCTURE',id:e.event_id,direction:e.direction,first_at_ms:t,last_at_ms:t,level_price:e.level_price});
  }
  if(direction){
    l.stats.impulse_observations++;
    if(l.current&&l.current.direction===direction){
      l.current.last_at_ms=t;
      l.current.observations++;
      l.stats.continued_observations++;
    }else{
      l.current={kind:'IMPULSE_EPISODE',id:['IMPULSE',direction,t].join(':'),direction,first_at_ms:t,last_at_ms:t,observations:1,source_start_open_time_ms:im.window_start_open_time_ms};
      l.episodes.push(l.current);l.active.push(l.current);l.stats.impulse_episodes++;
    }
  }else{l.current=null;l.stats.neutral_observations++;}
  // Explicit research windows, not calibrated expiry thresholds.
  l.active=l.active.filter(x=>{
    const age=(t-x.last_at_ms)/l.step;
    const alive=age<=(x.kind==='STRUCTURE'?12:8);
    if(!alive)l.stats[x.kind==='STRUCTURE'?'expired_structure':'expired_impulse']++;
    return alive;
  });
  const active=l.active.map(x=>({...x,age_bars:(t-x.first_at_ms)/l.step,since_last_observation_bars:(t-x.last_at_ms)/l.step}));
  if(active.some(x=>x.direction==='BULLISH')&&active.some(x=>x.direction==='BEARISH'))l.stats.overlap_cutoffs++;
  if(l.last===null)l.first=t;
  l.last=t;
  return {as_of_ms:t,active,current_impulse_direction:direction};
}
function finishLedger(l){
  return {...l.stats,episode_max_observations:l.episodes.reduce((m,x)=>Math.max(m,x.observations),0),
    active_count:l.active.length,scope:{...l.scope},structure_retention_bars:12,impulse_retention_bars:8};
}
module.exports={createLedger,observe,finishLedger};

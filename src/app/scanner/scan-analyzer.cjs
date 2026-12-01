'use strict';
// A separate read-only consumer of admitted snapshots; never calls chart rendering or journal.
const SCAN_STEPS=Object.freeze({'60':3600000,'240':14400000,D:86400000});
// Exact engine labels; NO_IMPULSE and unconfirmed displacement are not watch events.
function isImpulseWatch(value){return ['BULLISH_IMPULSE','BEARISH_IMPULSE','STRONG_SELL_OFF','SELL_OFF_PARTIAL_EVIDENCE'].includes(value);}
function scanFeatures(result,squeeze,asOf,step){
 const recent=t=>Number.isSafeInteger(t)&&t<=asOf&&t>=asOf-3*step;
 const zoneContext=result.zoneContext?.status==='VALID'?result.zoneContext.active_zone_selection:null;
 const zones=[];
 for(const [side,key] of [['SUPPORT','nearest_support'],['RESISTANCE','nearest_resistance']]){
  const z=zoneContext?.[key];
  if(z&&Number.isFinite(z.distance_atr)&&z.distance_atr>=0&&z.distance_atr<=0.75&&Number.isFinite(z.lower_bound)&&Number.isFinite(z.upper_bound)&&z.lower_bound<=z.upper_bound)zones.push({side,lower:z.lower_bound,upper:z.upper_bound,distanceAtr:z.distance_atr});
 }
 const events=(result.projection?.structure_events||[]).filter(e=>recent(e.visible_at_ms)).slice(-8).map(e=>({id:e.id,type:e.event_type,direction:e.direction,availableAtMs:e.visible_at_ms}));
 const retests=(result.projection?.retest_lifecycles||[]).filter(e=>typeof e.id==='string'&&recent(e.event_evidence_visible_at_ms)&&['RETEST_SUCCESSFUL','RETEST_FAILED'].includes(e.status)).sort((a,b)=>a.event_evidence_visible_at_ms-b.event_evidence_visible_at_ms).slice(-8).map(e=>({id:e.id,status:e.status,availableAtMs:e.event_evidence_visible_at_ms,reconstructed:true}));
 const i=result.impulse?.status==='VALID'?result.impulse.event:null;
 const impulse=i&&recent(i.window_end_close_time_ms)?{classification:i.classification,direction:i.direction,displacementAtr:i.metrics?.displacement_atr,closeAtMs:i.window_end_close_time_ms}:null;
 const setups=result.setups?.status==='VALID'?(result.setups.setup_candidates||[]).filter(e=>recent(e.available_at_ms)&&['CONFIRMED','PENDING'].includes(e.status)).slice(-8).map(e=>({id:e.setup_id,type:e.setup_type,status:e.status,direction:e.direction,availableAtMs:e.available_at_ms})):null;
 return {structure:result.b2c?.structure_state||null,regime:result.regime?.status==='VALID'?result.regime.regime:null,zones,events,retests,impulse,setups,squeeze:squeeze?.status==='VALID'?{state:squeeze.state,event:squeeze.event,bars:squeeze.duration_bars,availableAtMs:squeeze.available_at}:null};
}
function createScanAnalyzer({fetchDataset,toSnapshot,validate,analyzeB2,analyzeSqueeze,now=Date.now}={}){
 if([fetchDataset,toSnapshot,validate,analyzeB2,analyzeSqueeze,now].some(x=>typeof x!=='function'))throw Error('SCAN_ANALYZER_DEPS');
 return async function analyze(symbol,interval,signal){
  const step=SCAN_STEPS[interval];if(!step||!/^[A-Z0-9]+USDT$/.test(symbol))throw Error('SCAN_SCOPE');
  const aborted=()=>{if(signal?.aborted)throw signal.reason||Error('ABORTED')};
  aborted();const dataset=await fetchDataset(symbol,interval,signal);aborted();
  if(dataset.symbol!==symbol||dataset.interval!==interval||dataset.source!=='OKX')throw Error('SCAN_DATASET_IDENTITY');
  const snapshot=toSnapshot(dataset);
  const timeframe=({'60':'1h','240':'4h',D:'1d'})[interval];
  if(snapshot.canonical_symbol!==symbol.slice(0,-4)+'/USDT'||snapshot.provider_metadata?.venue!=='okx'||Object.keys(snapshot.candles_by_timeframe||{}).length!==1||!Array.isArray(snapshot.candles_by_timeframe[timeframe]))throw Error('SCAN_SNAPSHOT_IDENTITY');
  const quality=validate(snapshot,now()),asOf=snapshot.analysis_as_of_ms;
  const base={symbol,interval,asOfMs:asOf,quality:quality.status,status:'BLOCKED',reason:null,features:null};
  if(quality.status!=='VALID')return {...base,reason:'B1_'+quality.status};
  if(dataset.closedCandles.length!==400)return {...base,reason:'SCAN_HISTORY_COUNT'};
  const result=analyzeB2({...dataset,canonicalSnapshot:snapshot,qualityReport:quality});aborted();
  if(result.status!=='VALID')return {...base,reason:'B2_'+(result.stage||'BLOCKED')};
  if(result.asOf!==asOf||result.timeframe!==timeframe)throw Error('SCAN_RESULT_IDENTITY');
  const squeeze=analyzeSqueeze({symbol:snapshot.canonical_symbol,timeframe,cutoff:asOf,intervalMs:step,qualityStatus:quality.status,candles:dataset.closedCandles.map(c=>({closeTime:c.closeTs,closed:true,open:c.open,high:c.high,low:c.low,close:c.close}))});
  return {...base,status:'VALID',features:scanFeatures(result,squeeze,asOf,step)};
 };
}
if(typeof module==='object'&&module.exports)module.exports={createScanAnalyzer,scanFeatures,isImpulseWatch};

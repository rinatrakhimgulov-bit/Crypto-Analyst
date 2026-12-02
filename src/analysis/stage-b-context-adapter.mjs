import ExpandedContextEngine from './expanded-context-engine.mjs';
import SqueezeEngine from './squeeze-engine.mjs';
import VolumeContextEngine from './volume-context-engine.mjs';
import TechnicalVisionEngine from './technical-vision-engine.mjs';
function createAdapter(E,S,V,T){
 'use strict';
 const VERSION='0.1.0-stage-b-context-adapter',steps={'15m':900000,'1h':3600000,'4h':14400000,'1d':86400000},lag=500;
 const fail=reason=>({status:'BLOCKED',reason,engine_version:VERSION,research_only:true});
 const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);for(const v of Object.values(o))freeze(v);}return o;};
 function packet(input){
  const s=input?.snapshot,q=input?.quality_report,tf=input?.timeframe,t=s?.analysis_as_of_ms,step=steps[tf];
  if(!s||!q||!step||!Number.isSafeInteger(t)||t<=0||s.provider_server_time_ms!==t||s.provider_metadata?.time_source!=='provider'||!s.provider_metadata?.provider_id||!s.provider_metadata?.venue||s.contract_version!=='1.1.0'||!s.snapshot_id||!s.canonical_symbol||!s.market_type)return fail('SNAPSHOT_IDENTITY');
  if(q.status!=='VALID'||q.snapshot_id!==s.snapshot_id||q.symbol!==s.canonical_symbol||q.timeframe!==tf||q.analysis_as_of_ms!==t||q.validator_version!=='1.1.0'||q.policy_version!=='b1-quality-policy-2026-11-27-v1'||!Number.isSafeInteger(q.checked_at_ms)||q.checked_at_ms<t||q.insufficient_history===true)return fail('QUALITY_IDENTITY');
  const a=s.candles_by_timeframe?.[tf];
  if(Object.keys(s.candles_by_timeframe??{}).length!==1||!Array.isArray(a)||a.length!==q.closed_count||q.valid_count<a.length||!a.length)return fail('CANDLE_COUNT');
  const byOpen=new Map(),byClose=new Map();
  for(let i=0;i<a.length;i++){const c=a[i];if(!c||!Number.isSafeInteger(c.open_time_ms)||c.open_time_ms%step||c.close_time_ms!==c.open_time_ms+step||c.close_time_ms+lag>t||!['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||c.canonical_symbol!==s.canonical_symbol||c.timeframe!==tf||c.market_type!==s.market_type||![c.open,c.high,c.low,c.close].every(v=>Number.isFinite(v)&&v>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||![c.volume_base,c.volume_quote].every(v=>Number.isFinite(v)&&v>=0)||(c.volume_base===0)!==(c.volume_quote===0)||(i&&c.open_time_ms-a[i-1].open_time_ms!==step))return fail('CANDLE_PROVENANCE');
   byOpen.set(c.open_time_ms,c);byClose.set(c.close_time_ms,c);
  }
  if(t-a.at(-1).close_time_ms-lag>=step)return fail('STALE');
  return {status:'VALID',s,q,tf,t,step,byOpen,byClose,common:{candles:a.map(c=>({open:c.open,high:c.high,low:c.low,close:c.close,volume_base:c.volume_base,volume_quote:c.volume_quote,closeTime:c.close_time_ms+lag,closed:true})),cutoff:t,intervalMs:step,symbol:s.canonical_symbol,timeframe:tf,snapshotId:s.snapshot_id,qualityStatus:'VALID'}};
 }
 function analyze(input){
  const p=packet(input);if(p.status!=='VALID')return freeze(p);
  const c=input.structure,s=p.s,q=p.q;
  if(c?.status!=='VALID'||c.engine_version!=='2.1.0-b2c'||c.policy_version!=='b2c-state-v2'||c.snapshot_id!==s.snapshot_id||c.symbol!==s.canonical_symbol||c.timeframe!==p.tf||c.analysis_as_of_ms!==p.t||c.admission?.status!=='ADMITTED'||c.admission.snapshot_id!==s.snapshot_id||c.admission.b1_validator_version!==q.validator_version||c.admission.b1_quality_policy_version!==q.policy_version||!Array.isArray(c.pivots)||!Array.isArray(c.sequence_history)||!Array.isArray(c.events))return freeze(fail('STRUCTURE_IDENTITY'));
  const pivotMap=new Map();
  for(const a of c.sequence_history){const source=p.byOpen.get(a.source_time_ms),confirm=p.byClose.get(a.confirmed_at_ms);
   if(!source||!confirm||!['SWING_HIGH','SWING_LOW'].includes(a.type)||a.price!==(a.type==='SWING_HIGH'?source.high:source.low)||a.sequence_status!=='ACCEPTED_AT_AVAILABILITY'||a.confirmation?.finality_safety_lag_ms!==lag||a.source_time_ms>=a.confirmed_at_ms||a.available_at_ms!==a.confirmed_at_ms+lag||a.available_at_ms>p.t||typeof a.pivot_id!=='string'||pivotMap.has(a.pivot_id))return freeze(fail('PIVOT_PROVENANCE'));
   pivotMap.set(a.pivot_id,a);
  }
  const piv=[];
  for(const a of c.pivots){const b=pivotMap.get(a.pivot_id);if(!b||['type','price','source_time_ms','confirmed_at_ms','available_at_ms'].some(k=>a[k]!==b[k]))return freeze(fail('ACTIVE_PIVOT_PROVENANCE'));piv.push(b);}
  piv.sort((a,b)=>a.source_time_ms-b.source_time_ms);
  const latest=piv.at(-1),prev=piv.slice(0,-1).reverse().find(a=>a.type!==latest?.type);
  const anchor=a=>({type:a.type==='SWING_HIGH'?'HIGH':'LOW',price:a.price,sourceAt:a.source_time_ms+p.step+lag,availableAt:a.available_at_ms});
  const events=[],ids=new Set(),allowed=new Set(['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
  for(const e of c.events){if(!allowed.has(e.event_type))continue;const a=pivotMap.get(e.source_pivot_id),b=p.byClose.get(e.breaking_candle_close_time_ms),bull=e.event_type.includes('BULLISH');
   if(!a||!b||e.direction!==(bull?'BULLISH':'BEARISH')||a.type!==(bull?'SWING_HIGH':'SWING_LOW')||e.level_price!==a.price||e.pivot_available_at_ms!==a.available_at_ms||a.available_at_ms>=b.close_time_ms||e.breaking_candle_open_time_ms!==b.open_time_ms||e.breaking_candle_close!==b.close||e.confirmed_at_ms!==b.close_time_ms||e.available_at_ms!==b.close_time_ms+lag||e.available_at_ms>p.t||e.event_id!==['B2C',e.event_type,b.close_time_ms,a.pivot_id].join(':')||ids.has(e.event_id)||e.confirmation_method!=='CLOSED_CANDLE_CLOSE'||(bull?b.close<=a.price:b.close>=a.price))return freeze(fail('EVENT_PROVENANCE'));
   ids.add(e.event_id);
   if(p.t-e.available_at_ms<24*p.step){const result=E.structuralRetest({...p.common,event:e});events.push(result.status==='VALID'?{...result,upstream_provenance:'B2C_SCOPE_AND_CANDLE_VERIFIED'}:{event_id:e.event_id,status:'UNAVAILABLE',reason:result.reason});}
  }
  const modules={squeeze:S.analyze(p.common),volume:V.analyze(p.common),profile:E.volumeProfile(p.common),avwap:latest?E.anchoredVWAP({...p.common,anchorSourceAt:anchor(latest).sourceAt,anchorAvailableAt:latest.available_at_ms}):{status:'UNAVAILABLE',reason:'NO_PIVOT'},fibonacci:latest&&prev?E.fibonacci({...p.common,startPivot:anchor(prev),endPivot:anchor(latest)}):{status:'UNAVAILABLE',reason:'NO_PIVOT_PAIR'},relative_strength:{status:'UNAVAILABLE',reason:'NO_BENCHMARK'}};
  if(input.benchmark){const b=packet(input.benchmark);modules.relative_strength=b.status==='VALID'&&b.s.provider_metadata.provider_id===s.provider_metadata.provider_id&&b.s.provider_metadata.venue===s.provider_metadata.venue&&b.s.market_type===s.market_type?E.relativeStrength(p.common,b.common):{status:'UNAVAILABLE',reason:'BENCHMARK_PROVENANCE'};}
  // Existing Technical Vision is called with original evidence only. New metrics cannot change score or direction.
  const optional={};for(const k of ['regime','impulse','setups','shadow_decision','zone_context','breakout_quality','trendlines','mtf'])if(input[k]!==undefined)optional[k]=input[k];
  const vision=T.analyze({snapshot_id:s.snapshot_id,symbol:s.canonical_symbol,timeframe:p.tf,analysis_as_of_ms:p.t,structure:c,...optional});
  if(vision.status!=='VALID')return freeze(fail('TECHNICAL_VISION_BLOCKED'));
  return freeze({status:'VALID',engine_version:VERSION,research_only:true,snapshot_id:s.snapshot_id,symbol:s.canonical_symbol,timeframe:p.tf,analysis_as_of_ms:p.t,decision_policy:'EXISTING_TECHNICAL_VISION_UNCHANGED',vision,modules,structural_retests:events,limitations:['Approximate OHLC Volume Profile','Caller must supply genuine B1 and B2-C outputs; identity checks are not authentication','Recent 24-bar event projection is not a persistent event journal','Live scanner and Raindrop renderer excluded']});
 }
 return Object.freeze({VERSION,analyze});
}
const StageBContextAdapter = createAdapter(ExpandedContextEngine,SqueezeEngine,VolumeContextEngine,TechnicalVisionEngine);
export { createAdapter };
export default StageBContextAdapter;

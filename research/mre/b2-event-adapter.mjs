import {eventV1,scopeKey,cutoffV1} from './contracts.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const TYPES=Object.freeze({INITIAL_BULLISH_BREAK:'INITIAL_BREAK',INITIAL_BEARISH_BREAK:'INITIAL_BREAK',BULLISH_BOS:'BOS',BEARISH_BOS:'BOS',BULLISH_CHOCH:'CHOCH',BEARISH_CHOCH:'CHOCH'});
const EXCLUDED=new Set(['BULLISH_SWEEP','BEARISH_SWEEP','AMBIGUOUS_BREAK']);
const t=n=>Number.isSafeInteger(n)&&n>0;
function admit(r,scope,asOf){
 need(r&&r.status==='VALID'&&r.symbol===scope.symbol&&r.timeframe===scope.timeframe&&r.analysis_as_of_ms===asOf,'native result scope/cutoff/status');
 need(typeof r.engine_version==='string'&&r.engine_version.length&&typeof r.policy_version==='string'&&r.policy_version.length,'native version missing');
}
export function extractB2Events({scope,asOf,b2a,b2c}){
 scopeKey(scope);cutoffV1(asOf);admit(b2a,scope,asOf);admit(b2c,scope,asOf);
 need(b2a.snapshot_id&&b2a.snapshot_id===b2c.snapshot_id,'snapshot mismatch');
 need(Array.isArray(b2a.pivots)&&Array.isArray(b2c.events),'native arrays');
 const events=[],excluded={},ids=new Set();
 const version=r=>r.engine_version+'@'+r.policy_version+'@adapter-v1';
 const push=e=>{const f=eventV1({schemaVersion:1,scope,parentIds:[],...e});need(!ids.has(f.eventId),'duplicate native identity');ids.add(f.eventId);events.push(f)};
 for(const p of b2a.pivots){
  need(['SWING_HIGH','SWING_LOW'].includes(p.type),'native pivot type');
  need(t(p.source_time_ms)&&t(p.confirmed_at_ms)&&t(p.available_at_ms)&&p.source_time_ms<=p.confirmed_at_ms&&p.confirmed_at_ms<=p.available_at_ms&&p.available_at_ms<=asOf,'native pivot chronology');
  // A pivot's occurrence is the representative candle OPEN timestamp (bar label, not intrabar observation).
  push({type:p.type,sourceModule:'B2A',sourceVersion:version(b2a),subjectRef:p.pivot_id,occurredAt:p.source_time_ms,availableAt:p.available_at_ms,price:p.price,direction:'NONE'});
 }
 for(const e of b2c.events){
  need(t(e.breaking_candle_close_time_ms)&&t(e.confirmed_at_ms)&&t(e.available_at_ms)&&e.breaking_candle_close_time_ms===e.confirmed_at_ms&&e.confirmed_at_ms<=e.available_at_ms&&e.available_at_ms<=asOf,'native break chronology');
  if(EXCLUDED.has(e.event_type)){excluded[e.event_type]=(excluded[e.event_type]||0)+1;continue}
  const type=TYPES[e.event_type];need(typeof type==='string','unknown native structure event type');
  need(['BULLISH','BEARISH'].includes(e.direction)&&e.event_type.includes(e.direction),'native direction');
  need(typeof e.source_pivot_id==='string'&&e.source_pivot_id.length&&t(e.pivot_available_at_ms)&&e.pivot_available_at_ms<e.breaking_candle_close_time_ms,'native break pivot chronology');
  need(Number.isFinite(e.level_price)&&e.level_price>0&&Number.isFinite(e.breaking_candle_close)&&e.breaking_candle_close>0&&(e.direction==='BULLISH'?e.breaking_candle_close>e.level_price:e.breaking_candle_close<e.level_price),'native break close relation');
  // Store breaking close as price. Native subjectRef carries source pivot identity.
  // No parent relationship claimed until all required historical pivots have been admitted.
  push({type,sourceModule:'B2C',sourceVersion:version(b2c),subjectRef:e.event_id,occurredAt:e.breaking_candle_close_time_ms,availableAt:e.available_at_ms,price:e.breaking_candle_close,direction:e.direction==='BULLISH'?'UP':'DOWN'});
 }
 return Object.freeze({events:Object.freeze(events),excluded:Object.freeze(excluded)});
}
// Intentionally no backfill: historical records reconstructed by a rolling snapshot
// are not first-seen observations. Only exact-cutoff events enter the live-like ledger.
export function currentEvents(input){const r=extractB2Events(input);return r.events.filter(e=>e.availableAt===input.asOf)}

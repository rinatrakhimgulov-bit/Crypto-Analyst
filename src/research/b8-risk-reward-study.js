'use strict';
const {evaluateCandidate}=require('./b8-outcome-evaluator.js');
const {summarize,blockBootstrapMeanInterval}=require('./b8-statistics.js');
const {chronologicalSplit}=require('./b8-candidate-collection.js');
const LAG=500, MAX_BARS=20, POLICY='b8-first-observed-2r-v1';
const COSTS=Object.freeze([0,16,30].map(bps=>Object.freeze({bps,entry_fee_bps:bps===0?0:5,exit_fee_bps:bps===0?0:5,entry_slippage_bps:bps===0?0:bps/2-5,exit_slippage_bps:bps===0?0:bps/2-5,funding_status:'UNKNOWN'})));
function freezeCandidates(windows){
 const seen=new Set(),out=[];
 let previous=-Infinity;
 for(const w of windows){
  if(!Number.isSafeInteger(w.analysis_as_of_ms)||w.analysis_as_of_ms!==w.end_time_ms+LAG||w.analysis_as_of_ms<=previous)throw Error('RR_WINDOW_ORDER_OR_CUTOFF');
  previous=w.analysis_as_of_ms;
  if(w.b7_status!=='VALID'||w.b7_admission_status!=='ADMITTED')continue;
  if(!Array.isArray(w.candidates))throw Error('RR_CANDIDATES_MISSING');
  for(const c of w.candidates){
   if(c.status!=='CONFIRMED')continue;
   if(typeof c.setup_id!=='string'||!c.setup_id||typeof c.setup_type!=='string'||!['LONG','SHORT'].includes(c.direction)||!Number.isSafeInteger(c.available_at_ms)||c.available_at_ms>w.analysis_as_of_ms)throw Error('RR_CANDIDATE_PROVENANCE');
   if(seen.has(c.setup_id))continue;
   seen.add(c.setup_id);
   out.push({setup_id:c.setup_id,setup_type:c.setup_type,direction:c.direction,status:'CONFIRMED',event_available_at_ms:c.available_at_ms,available_at_ms:w.analysis_as_of_ms,invalidation_level:Number.isFinite(c.invalidation_level)?c.invalidation_level:null});
  }
 }
 return out.sort((a,b)=>a.available_at_ms-b.available_at_ms||a.setup_id.localeCompare(b.setup_id));
}
function evaluateSeries(windows,rows,step){
 if(!Number.isSafeInteger(step)||step<=0||!Array.isArray(rows)||rows.length<MAX_BARS+2||rows.some((c,i)=>!Number.isSafeInteger(c.open_time_ms)||c.close_time_ms-c.open_time_ms!==step||i>0&&c.open_time_ms!==rows[i-1].close_time_ms||!['open','high','low','close'].every(k=>Number.isFinite(c[k])&&c[k]>0)||c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close,c.high)))throw Error('RR_SERIES_INVALID');
 const frozen=freezeCandidates(windows),records=[],skipped={};
 const start=rows[0].open_time_ms,end=rows.at(-1).close_time_ms;
 const byClose=new Map(rows.map((c,i)=>[c.close_time_ms+LAG,i]));
 let reservedUntil=-Infinity;
 const count=k=>{skipped[k]=(skipped[k]||0)+1;};
 for(const c of frozen){
  const observed=byClose.get(c.available_at_ms);
  if(observed===undefined)throw Error('RR_OBSERVATION_NOT_ON_SERIES');
  const entry=observed+1,finish=entry+MAX_BARS;
  if(finish>=rows.length){count('INCOMPLETE_HORIZON');continue;}
  const split=chronologicalSplit(c,start,end,rows[finish].close_time_ms+LAG);
  if(split.startsWith('PURGED_')){count(split);continue;}
  if(c.direction==='SHORT'&&Number.isFinite(c.invalidation_level)&&c.invalidation_level>rows[entry].close&&rows[entry].close-2*(c.invalidation_level-rows[entry].close)<=0){count('NONPOSITIVE_TARGET');continue;}
  const sample=rows.slice(observed,finish+1);
  const gross=evaluateCandidate({candidate:c,candles:sample,finalitySafetyLagMs:LAG,horizons:[MAX_BARS],targetRMultiples:[2],barrierMaxBars:MAX_BARS,costModel:COSTS[0]});
  const barrier=gross.barriers?.['2R'];
  if(!barrier||barrier.status==='UNAVAILABLE'){count(gross.invalidation?.reason||'NO_BARRIER');continue;}
  if(!Number.isFinite(barrier.gross_r)||barrier.exit_price<=0)throw Error('RR_INVALID_OUTCOME');
  const independentGrid=entry>reservedUntil;
  if(independentGrid)reservedUntil=finish;
  const outcomes={};
  for(const cost of COSTS){
   const b=evaluateCandidate({candidate:c,candles:sample,finalitySafetyLagMs:LAG,horizons:[MAX_BARS],targetRMultiples:[2],barrierMaxBars:MAX_BARS,costModel:cost}).barriers['2R'];
   if(!Number.isFinite(b.net_r)||b.status!==barrier.status)throw Error('RR_COST_OUTCOME_MISMATCH');
   outcomes[cost.bps]={...b,exit_index:observed+b.exit_index};
  }
  records.push({...c,split,entry_index:entry,entry_price:gross.entry.price,entry_available_at_ms:gross.entry.available_at_ms,nonoverlap:independentGrid,outcomes});
 }
 return {policy:POLICY,observed_confirmed:frozen.length,scored:records.length,skipped,records};
}
function summarizeSeries(records,step){
 const groups=new Map();
 for(const r of records){
  for(const [sample,include] of [['ALL',true],['NONOVERLAP',r.nonoverlap]]){
   if(!include)continue;
   for(const family of ['ALL_SETUPS',r.setup_type+':'+r.direction]){
    const key=JSON.stringify([r.split,sample,family]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
   }
  }
 }
 return [...groups].map(([key,rows])=>{
  const [split,sample,family]=JSON.parse(key);
  const costs=COSTS.map(({bps})=>{
   const outcomes=rows.map(r=>r.outcomes[bps]),values=outcomes.map(b=>b.net_r),n=values.length;
   const statuses={};for(const b of outcomes)statuses[b.status]=(statuses[b.status]||0)+1;
   let equity=0,peak=0,maxDD=0;
   for(const value of values){equity+=value;peak=Math.max(peak,equity);maxDD=Math.max(maxDD,peak-equity);}
   return {round_trip_reference_bps:bps,n,status_counts:statuses,target_rate:(statuses.TARGET||0)/n,positive_net_rate:values.filter(x=>x>0).length/n,net_r:summarize(values),total_net_r:equity,nonoverlap_fixed_r_drawdown:sample==='NONOVERLAP'?maxDD:null,net_r_interval:blockBootstrapMeanInterval(rows,r=>r.outcomes[bps].net_r,{blockMs:Math.max(7*86400000,2*(MAX_BARS+1)*step)}),funding:'NOT_MODELED'};
  });
  return {split,sample,family,costs};
 });
}
module.exports={POLICY,MAX_BARS,COSTS,freezeCandidates,evaluateSeries,summarizeSeries};

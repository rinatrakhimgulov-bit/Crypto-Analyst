'use strict';

const fs=require('node:fs');
const { analyze: analyzeShadow }=require('../src/analysis/shadow-decision-engine.js');
const {
  runStructure,runZones,runSetups,runAnalyticalContext
}=require('./shadow_context_replay_base.cjs');

const DATA_PATH='binance_usdm_recent_history.json';
const REPORT_PATH='shadow_context_dense_recent_report.json';
const WINDOW_BARS=260;
const RECENT_DAYS=90;
const STRIDE={ '1h':1,'4h':1,'1d':1 };
const STEP={ '1h':3600000,'4h':14400000,'1d':86400000 };
const HORIZONS=[5,10,20];
const PROVIDER_ID='binance-usdm-public-archive';
const VENUE='binance';
const LAG=500;

function assert(ok,message){if(!ok)throw new Error(message);}
function median(values){
 const a=values.filter(Number.isFinite).sort((x,y)=>x-y);
 if(!a.length)return null;
 const m=Math.floor(a.length/2);
 return a.length%2?a[m]:Number(((a[m-1]+a[m])/2).toFixed(6));
}
function count(target,key){target[key]=(target[key]||0)+1;}
function makeAccumulator(){
 return {
  snapshot_count:0,no_setup_snapshots:0,candidate_count:0,confirmed_count:0,pending_count:0,
  shadow_states:{},zone_states:{},regime_alignments:{},impulse_alignments:{},alignment_pairs:{},
  impulse_classifications:{},setup_types:{},directions:{},reason_codes:{},
  outcome_zone:{},outcome_shadow:{}
 };
}
function addReturn(target,key,horizon,value){
 if(!Number.isFinite(value))return;
 target[key] ||= {};
 target[key][horizon] ||= [];
 target[key][horizon].push(value);
}
function directionalReturn(direction,start,end,atr){
 if(!['LONG','SHORT'].includes(direction)||![start,end,atr].every(Number.isFinite)||atr<=0)return null;
 return Number(((end-start)/atr*(direction==='LONG'?1:-1)).toFixed(6));
}
function finishOutcomes(raw){
 const result={};
 for(const [group,horizons] of Object.entries(raw)){
  result[group]={};
  for(const [h,values] of Object.entries(horizons)){
   result[group][h]={n:values.length,median_directional_return_atr:median(values),
    positive_rate:values.length?Number((values.filter(x=>x>0).length/values.length).toFixed(4)):null};
  }
 }
 return result;
}
function finishAccumulator(a){
 return {
  snapshot_count:a.snapshot_count,no_setup_snapshots:a.no_setup_snapshots,
  candidate_count:a.candidate_count,confirmed_count:a.confirmed_count,pending_count:a.pending_count,
  shadow_states:a.shadow_states,zone_states:a.zone_states,regime_alignments:a.regime_alignments,
  impulse_alignments:a.impulse_alignments,alignment_pairs:a.alignment_pairs,
  impulse_classifications:a.impulse_classifications,setup_types:a.setup_types,directions:a.directions,
  reason_codes:a.reason_codes,forward_outcomes_by_zone_state:finishOutcomes(a.outcome_zone),
  forward_outcomes_by_shadow_state:finishOutcomes(a.outcome_shadow),
  forward_return_samples_by_zone_state:a.outcome_zone,
  forward_return_samples_by_shadow_state:a.outcome_shadow
 };
}
function sampleEndIndices(rows,timeframe){
 const stride=STRIDE[timeframe],step=STEP[timeframe];
 assert(Number.isInteger(stride)&&stride>0,'INVALID_STRIDE:'+timeframe);
 const last=rows[rows.length-1];
 const cutoff=last.close_time_ms-RECENT_DAYS*86400000;
 let first=rows.findIndex(x=>x.open_time_ms>=cutoff);
 if(first<0)first=rows.length-1;
 const start=Math.max(WINDOW_BARS-1,first);
 const out=[];
 for(let i=start;i<rows.length;i+=stride)out.push(i);
 if(out.length&&out[out.length-1]!==rows.length-1)out.push(rows.length-1);
 return out;
}
function validateScope(context,setups,asOf,label){
 assert(context.regime.status==='VALID','REGIME_INVALID:'+label);
 assert(context.zoneContext.status==='VALID','ZONE_CONTEXT_INVALID:'+label);
 assert(context.breakoutQuality.status==='VALID','BREAKOUT_QUALITY_INVALID:'+label);
 assert(context.impulse.status==='VALID','IMPULSE_INVALID:'+label);
 assert(context.zoneContext.zones.every(z=>z.available_at_ms<=asOf),'ZONE_LOOKAHEAD:'+label);
 assert(context.breakoutQuality.breakouts.every(x=>x.breakout_candle_close_time_ms<=asOf-LAG),'BREAKOUT_LOOKAHEAD:'+label);
 assert(context.impulse.event.window_end_close_time_ms<=asOf-LAG,'IMPULSE_LOOKAHEAD:'+label);
 assert(setups.setup_candidates.every(x=>x.available_at_ms<=asOf),'B7_LOOKAHEAD:'+label);
}
function replaySeries(symbol,timeframe,rows,metadata){
 assert(Array.isArray(rows)&&rows.length>=WINDOW_BARS,'SERIES_TOO_SHORT:'+symbol+':'+timeframe);
 const indices=sampleEndIndices(rows,timeframe);
 const acc=makeAccumulator();
 for(const endIndex of indices){
  const slice=rows.slice(endIndex-WINDOW_BARS+1,endIndex+1);
  const end=slice[slice.length-1],asOf=end.close_time_ms+LAG;
  const snapshotId=['binance-dense-shadow',symbol,timeframe,end.open_time_ms].join(':');
  const structure=runStructure(slice,symbol,timeframe,asOf,snapshotId,2,PROVIDER_ID,VENUE);
  const zones=runZones(structure,symbol,timeframe);
  const setups=runSetups(structure,zones);
  const context=runAnalyticalContext(structure,zones,WINDOW_BARS);
  validateScope(context,setups,asOf,snapshotId);
  const input={snapshot_id:snapshotId,symbol,timeframe,analysis_as_of_ms:asOf,
   setups,regime:context.regime,impulse:context.impulse,
   breakout_quality:context.breakoutQuality,zone_context:context.zoneContext};
  const result=analyzeShadow(input);
  assert(result.status==='VALID','SHADOW_INVALID:'+snapshotId);
  assert(JSON.stringify(result)===JSON.stringify(analyzeShadow(input)),'SHADOW_NONDETERMINISTIC:'+snapshotId);
  acc.snapshot_count++;
  if(!setups.setup_candidates.length)acc.no_setup_snapshots++;
  count(acc.impulse_classifications,context.impulse.event.classification);
  const future={};
  for(const h of HORIZONS)future[h]=rows[endIndex+h]?.close??null;
  for(const d of result.decisions){
   acc.candidate_count++;
   count(acc.shadow_states,d.shadow_state);
   count(acc.zone_states,d.zone_context.state);
   count(acc.regime_alignments,d.regime_alignment);
   count(acc.impulse_alignments,d.impulse_alignment);
   count(acc.alignment_pairs,d.regime_alignment+' / '+d.impulse_alignment);
   count(acc.setup_types,d.setup_type);
   count(acc.directions,d.direction);
   for(const reason of d.reason_codes)count(acc.reason_codes,reason);
   if(d.setup_status==='CONFIRMED'){
    acc.confirmed_count++;
    for(const h of HORIZONS){
     const value=directionalReturn(d.direction,end.close,future[h],context.zoneContext.atr);
     addReturn(acc.outcome_zone,d.zone_context.state,h,value);
     addReturn(acc.outcome_shadow,d.shadow_state,h,value);
    }
   }else if(d.setup_status==='PENDING')acc.pending_count++;
  }
 }
 return {
  symbol,timeframe,provider_id:PROVIDER_ID,
  dataset:{rows:rows.length,first_open_time_ms:rows[0].open_time_ms,last_close_time_ms:rows[rows.length-1].close_time_ms,
   archive_metadata:metadata||null},
  method:{lookback_bars:WINDOW_BARS,recent_days:RECENT_DAYS,stride_bars:STRIDE[timeframe],
   sampled_snapshots:acc.snapshot_count,cutoff_rule:'closed candles only; analysis_as_of = close_time + 500ms',
   outcome_rule:'future close returns are calculated after the cutoff, normalized by pre-cutoff ATR'},
  results:finishAccumulator(acc)
 };
}
function mergeMaps(target,source){
 for(const [k,v] of Object.entries(source||{}))target[k]=(target[k]||0)+v;
}
function mergeOutcomeSamples(target,source){
 for(const [group,horizons] of Object.entries(source||{})){
  target[group] ||= {};
  for(const [h,item] of Object.entries(horizons)){
   target[group][h] ||= [];
   target[group][h].push(...item);
  }
 }
}
async function main(){
 assert(fs.existsSync(DATA_PATH),'MISSING_BINANCE_ARCHIVE');
 const data=JSON.parse(fs.readFileSync(DATA_PATH,'utf8'));
 assert(data.provider==='Binance USD-M Futures public archive','UNEXPECTED_DATA_PROVIDER');
 const report={
  report_version:'shadow-context-dense-recent-v1',
  generated_at:new Date().toISOString(),
  dataset:{provider:data.provider,market_type:data.market_type,coverage_start:data.coverage_start,
   coverage_end:data.coverage_end,generated_at:data.generated_at,finality_safety_lag_ms:data.finality_safety_lag_ms},
  scope:'Dense recent causal replay of Shadow Decision Engine on checksum-verified Binance USD-M futures candles. Research only; not a trading strategy backtest.',
  policies:{zone_very_near_atr:0.35,zone_near_atr:0.75},
  horizons_bars:HORIZONS,series:{},summary:{},
  limitations:[
   'Recent sample covers the last 90 calendar days for each timeframe; each snapshot still uses 260 closed candles of lookback.',
   '1h/4h/1d snapshots are sampled at every closed candle in the recent window; this improves coverage of short impulse windows but does not make observations independent.',
   'Overlapping 260-candle windows and repeated setup appearances are highly dependent.',
   'B1 is a synthetic VALID research wrapper after checksum and OHLCV integrity validation; live B1 provider timestamp/finality behavior is not replayed.',
   'Future closes are descriptive outcome labels only; no entries, exits, fees, funding, slippage, leverage, PnL, expectancy or drawdown are simulated.',
   'The 90-day sample is a recent regime slice, not a long-run out-of-sample proof.'
  ]
 };
 const total=makeAccumulator();
 for(const symbol of ['BTCUSDT','ETHUSDT']){
  report.series[symbol]={};
  for(const timeframe of ['1h','4h','1d']){
   const rows=data.series?.[symbol]?.[timeframe];
   const metadata=data.metadata?.[symbol]?.[timeframe];
   const series=replaySeries(symbol,timeframe,rows,metadata);
   report.series[symbol][timeframe]=series;
   const r=series.results;
   for(const key of ['snapshot_count','no_setup_snapshots','candidate_count','confirmed_count','pending_count'])total[key]+=r[key];
   for(const key of ['shadow_states','zone_states','regime_alignments','impulse_alignments','alignment_pairs','impulse_classifications','setup_types','directions','reason_codes'])mergeMaps(total[key],r[key]);
   mergeOutcomeSamples(total.outcome_zone,r.forward_return_samples_by_zone_state);
   mergeOutcomeSamples(total.outcome_shadow,r.forward_return_samples_by_shadow_state);
   delete r.forward_return_samples_by_zone_state;
   delete r.forward_return_samples_by_shadow_state;
  }
 }
 report.summary={
  snapshot_count:total.snapshot_count,no_setup_snapshots:total.no_setup_snapshots,
  candidate_count:total.candidate_count,confirmed_count:total.confirmed_count,pending_count:total.pending_count,
  shadow_states:total.shadow_states,zone_states:total.zone_states,
  regime_alignments:total.regime_alignments,impulse_alignments:total.impulse_alignments,
  alignment_pairs:total.alignment_pairs,impulse_classifications:total.impulse_classifications,
  setup_types:total.setup_types,directions:total.directions,reason_codes:total.reason_codes,
  forward_outcomes_by_zone_state:finishOutcomes(total.outcome_zone),
  forward_outcomes_by_shadow_state:finishOutcomes(total.outcome_shadow)
 };
 fs.writeFileSync(REPORT_PATH,JSON.stringify(report,null,2)+'\n');
 process.stdout.write(JSON.stringify(report.summary,null,2)+'\n');
}
if(require.main===module){main().catch(error=>{process.stderr.write((error&&error.stack)||String(error));process.exitCode=1;});}
module.exports={sampleEndIndices,directionalReturn,RECENT_DAYS,WINDOW_BARS,STRIDE,HORIZONS};

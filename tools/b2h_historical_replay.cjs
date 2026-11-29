'use strict';

const fs = require('node:fs');
const { analyze: analyzeH } = require('../src/analysis/b2h-trendline-engine.js');
const { loadRows, runStructure, FILES, STEP, LAG, QUALITY } = require('./shadow_context_replay_base.cjs');

const REPORT = 'b2h_historical_replay_report.json';
const PREFIX_FRACTIONS = [0.25, 0.50, 0.75];
const STRENGTHS = [2, 3, 5];
const POLICIES = [
  { id:'conservative', max_slope_atr_per_bar:0.05, touch_tolerance_atr:0.25, break_buffer_atr:0.20,
    min_anchor_separation_bars:5, max_anchor_age_bars:120, max_line_lifetime_bars:160 },
  { id:'balanced', max_slope_atr_per_bar:0.10, touch_tolerance_atr:0.35, break_buffer_atr:0.25,
    min_anchor_separation_bars:5, max_anchor_age_bars:160, max_line_lifetime_bars:200 },
  { id:'permissive', max_slope_atr_per_bar:0.20, touch_tolerance_atr:0.50, break_buffer_atr:0.30,
    min_anchor_separation_bars:3, max_anchor_age_bars:240, max_line_lifetime_bars:280 }
];
const BASE = {
  version:'b2h-historical-replay-v1',
  b1_contract_version:'1.1.0', b1_validator_version:'1.1.0',
  b2a_engine_version:'2.0.0-b2a', b2a_policy_version:'b2a-causal-swing-v1',
  b1_quality_policy_version:QUALITY,
  b2b_engine_version:'2.2.0-b2b', b2b_policy_version:'b2b-swing-sequence-v3',
  atr_period:14, max_pivots_per_side:16, max_active_lines_per_side:8,
  min_touch_episode_bars:3, finality_safety_lag_ms:LAG, near_line_atr:0.75
};

function assert(ok,msg){ if(!ok) throw new Error(msg); }
function countBy(items,key){const out={};for(const x of items){const k=x[key]||'UNKNOWN';out[k]=(out[k]||0)+1;}return out;}
function median(values){const a=values.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return null;const m=Math.floor(a.length/2);return Number((a.length%2?a[m]:(a[m-1]+a[m])/2).toFixed(6));}
function makePolicy(p){return {...BASE,...p};}
function runH(rows,symbol,tf,strength,policy,id){
  const end=rows[rows.length-1];
  const asOf=end.close_time_ms+LAG;
  const s=runStructure(rows,symbol,tf,asOf,id,strength);
  const h=analyzeH({policy:makePolicy(policy),snapshot:s.snapshot,quality_report:s.quality,
    b2b_result:s.b,b2b_result_unused:undefined,timeframe:tf,analysis_as_of_ms:asOf});
  return {structure:s,result:h,asOf};
}
function runHCorrect(rows,symbol,tf,strength,policy,id){
  const end=rows[rows.length-1],asOf=end.close_time_ms+LAG;
  const s=runStructure(rows,symbol,tf,asOf,id,strength);
  const h=analyzeH({policy:makePolicy(policy),snapshot:s.snapshot,quality_report:s.quality,
    b2a_result:s.a,b2b_result:s.b,timeframe:tf,analysis_as_of_ms:asOf});
  return {structure:s,result:h,asOf};
}
function summarize(result,rows){
  const lines=result.lines;
  const events=lines.flatMap(x=>x.events);
  const states=countBy(lines,'state');
  const types=countBy(lines,'type');
  const touches=events.filter(x=>x.type==='WICK_TOUCH').length;
  const holds=events.filter(x=>x.type==='CLOSE_HOLD').length;
  const breaks=events.filter(x=>x.type==='CLOSE_THROUGH').length;
  const expires=events.filter(x=>x.type==='EXPIRED').length;
  const lineAges=lines.map(x=>{
    const endEvent=x.events.length?x.events[x.events.length-1]:null;
    return endEvent && Number.isFinite(endEvent.available_at_ms)
      ? (endEvent.available_at_ms-x.available_at_ms)/STEP[x.timeframe] : null;
  }).filter(Number.isFinite);
  return {
    candle_count:rows.length,pivot_count:result.diagnostics.pivot_count,
    candidate_count:result.diagnostics.candidate_count,selected_line_count:lines.length,
    line_types:types,line_states:states,
    lines_per_1000_candles:Number((lines.length/rows.length*1000).toFixed(4)),
    wick_touch_events:touches,close_hold_events:holds,close_through_events:breaks,expiry_events:expires,
    touch_events_per_line:lines.length?Number((touches/lines.length).toFixed(4)):null,
    break_share_of_selected_lines:lines.length?Number((breaks/lines.length).toFixed(4)):null,
    median_observed_line_lifetime_bars:median(lineAges),
    rejection_reasons:result.diagnostics.rejections
  };
}
function lineGeometry(result){
  return result.lines.map(x=>({
    line_id:x.line_id,type:x.type,anchors:x.anchor_pivot_ids,
    source_times:x.anchor_source_times_ms,available_at_ms:x.available_at_ms,
    slope_per_bar:x.slope_per_bar
  })).sort((a,b)=>a.line_id.localeCompare(b.line_id));
}
function compareGeometry(a,b){
  const x=lineGeometry(a),y=lineGeometry(b);
  return JSON.stringify(x)===JSON.stringify(y);
}
async function replaySeries(symbol,tf,file){
  const loaded=await loadRows(file,tf),rows=loaded.rows;
  const fullByStrength={};
  let fullStrengthTwo=null;
  for(const strength of STRENGTHS){
    const s=runHCorrect(rows,symbol,tf,strength,POLICIES[1],'b2h:'+symbol+':'+tf+':s'+strength);
    assert(s.result.status==='VALID', 'B2H blocked '+symbol+' '+tf+' strength '+strength+': '+JSON.stringify(s.result.admission));
    fullByStrength[strength]={summary:summarize(s.result,rows),result:s.result};
    if(strength===2) fullStrengthTwo=s.structure;
  }
  const prefixChecks=[];
  for(const fraction of PREFIX_FRACTIONS){
    const endIndex=Math.max(300,Math.floor(rows.length*fraction)-1);
    const prefix=rows.slice(0,endIndex+1);
    const cutoff=prefix[prefix.length-1].close_time_ms+LAG;
    const prefixStructure=runStructure(prefix,symbol,tf,cutoff,
      'b2h-prefix:'+symbol+':'+tf+':'+fraction,2);
    const standalone=analyzeH({policy:makePolicy(POLICIES[1]),snapshot:prefixStructure.snapshot,
      quality_report:prefixStructure.quality,b2a_result:prefixStructure.a,b2b_result:prefixStructure.b,
      timeframe:tf,analysis_as_of_ms:cutoff});
    assert(standalone.status==='VALID','B2H prefix blocked '+symbol+' '+tf+' '+fraction);
    // Keep future pivots in sequence_history, but constrain B2B raw pivots to the exact B2A prefix.
    const prefixPivotIds=new Set(prefixStructure.a.pivots.map(x=>x.pivot_id));
    const futureBearingB2B={...fullStrengthTwo.b,snapshot_id:prefixStructure.snapshot.snapshot_id,
      raw_pivots:fullStrengthTwo.b.raw_pivots.filter(x=>prefixPivotIds.has(x.pivot_id)),
      analysis_as_of_ms:cutoff,admission:{...fullStrengthTwo.b.admission,snapshot_id:prefixStructure.snapshot.snapshot_id}};
    const withFutureRecords=analyzeH({policy:makePolicy(POLICIES[1]),snapshot:prefixStructure.snapshot,
      quality_report:prefixStructure.quality,b2a_result:prefixStructure.a,b2b_result:futureBearingB2B,
      timeframe:tf,analysis_as_of_ms:cutoff});
    assert(withFutureRecords.status==='VALID','B2H future-bearing prefix invalid');
    const stable=compareGeometry(standalone,withFutureRecords);
    prefixChecks.push({fraction,candles:prefix.length,lines:standalone.lines.length,
      future_pivots_injected:fullStrengthTwo.b.sequence_history.filter(x=>x.available_at_ms>cutoff).length,
      identical_line_geometry:stable});
    assert(stable,'B2H future-data leakage in prefix replay '+symbol+' '+tf+' '+fraction);
  }
  const sensitivity={};
  for(const policy of POLICIES){
    const s=runHCorrect(rows,symbol,tf,2,policy,'b2h-policy:'+symbol+':'+tf+':'+policy.id);
    assert(s.result.status==='VALID','B2H policy blocked '+policy.id);
    sensitivity[policy.id]=summarize(s.result,rows);
  }
  return {
    integrity:loaded.integrity,
    full_history:Object.fromEntries(STRENGTHS.map(k=>[k,fullByStrength[k].summary])),
    policy_sensitivity:sensitivity,
    prefix_invariance:{checks:prefixChecks.length,passed:prefixChecks.filter(x=>x.identical_line_geometry).length,results:prefixChecks}
  };
}
async function main(){
  const output={
    generated_at:new Date().toISOString(),
    method:{
      dataset_repository:'mestoness/btc-eth-candles-history',
      dataset_commit:'9ca04178df06ce649f00779a49e11094fe5b1c70',
      note:'Third-party archived Bybit perpetual OHLCV, not a live Bybit capture. B1 quality wrapper is synthetic as in the existing B2 replay harness.',
      prefix_fractions:PREFIX_FRACTIONS,pivot_strengths:STRENGTHS,
      policy_grid:POLICIES.map(p=>({id:p.id,...p})),
      outcomes:'Descriptive line geometry/lifecycle statistics only. No trading edge, profitability, win rate, expectancy, or optimal parameters are inferred.'
    },
    series:{}
  };
  for(const symbol of Object.keys(FILES)){
    output.series[symbol]={};
    for(const tf of ['1h','4h','1d']){
      const file=FILES[symbol][tf];
      output.series[symbol][tf]=await replaySeries(symbol,tf,file);
    }
  }
  output.totals={
    series_count:6,
    prefix_checks:Object.values(output.series).flatMap(x=>Object.values(x)).reduce((n,x)=>n+x.prefix_invariance.checks,0),
    prefix_passed:Object.values(output.series).flatMap(x=>Object.values(x)).reduce((n,x)=>n+x.prefix_invariance.passed,0)
  };
  fs.writeFileSync(REPORT,JSON.stringify(output,null,2)+'\n');
  console.log(JSON.stringify(output,null,2));
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1;});

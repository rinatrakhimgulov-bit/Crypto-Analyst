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
  min_touch_episode_bars:3, min_inter_anchor_touch_episodes:1, finality_safety_lag_ms:LAG, near_line_atr:0.75
};

function assert(ok,msg){ if(!ok) throw new Error(msg); }
function countBy(items,key){const out={};for(const x of items){const k=x[key]||'UNKNOWN';out[k]=(out[k]||0)+1;}return out;}
function median(values){const a=values.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return null;const m=Math.floor(a.length/2);return Number((a.length%2?a[m]:(a[m-1]+a[m])/2).toFixed(6));}
function makePolicy(p){return {...BASE,...p};}
function runHCorrect(rows,symbol,tf,strength,policy,id){
  const end=rows[rows.length-1],asOf=end.close_time_ms+LAG;
  const s=runStructure(rows,symbol,tf,asOf,id,strength);
  const h=analyzeH({policy:makePolicy(policy),snapshot:s.snapshot,quality_report:s.quality,
    b2a_result:s.a,b2b_result:s.b,timeframe:tf,analysis_as_of_ms:asOf});
  return {structure:s,result:h,asOf};
}
function summarize(result,rows){
  const selected=result.lines;
  const candidates=result.candidate_lines;
  const events=candidates.flatMap(x=>x.events||[]);
  const states=countBy(candidates,'state');
  const types=countBy(selected,'type');
  const candidateTypes=countBy(candidates,'type');
  const wickTouches=events.filter(x=>x.type==='WICK_TOUCH').length;
  const contacts=events.filter(x=>x.type==='LINE_CONTACT').length;
  const near=events.filter(x=>x.type==='NEAR_LINE').length;
  const holds=events.filter(x=>x.type==='CLOSE_HOLD').length;
  const breaks=events.filter(x=>x.type==='CLOSE_THROUGH').length;
  const invalidations=events.filter(x=>x.type==='INVALIDATED').length;
  const reclaims=events.filter(x=>x.type==='RECLAIM').length;
  const third=events.filter(x=>x.type==='THIRD_TOUCH_CONFIRMED').length;
  const expires=events.filter(x=>x.type==='EXPIRED').length;
  const linesWithBreak=candidates.filter(x=>(x.events||[]).some(e=>e.type==='CLOSE_THROUGH')).length;
  const lineAges=candidates.map(x=>{
    const endEvent=(x.events||[]).filter(e=>['CLOSE_THROUGH','EXPIRED'].includes(e.type)).slice(-1)[0];
    return endEvent && Number.isFinite(endEvent.available_at_ms)
      ? (endEvent.available_at_ms-x.available_at_ms)/STEP[x.timeframe] : null;
  }).filter(Number.isFinite);
  return {
    candle_count:rows.length,pivot_count:result.diagnostics.pivot_count,
    candidate_count:result.diagnostics.candidate_count,selected_line_count:selected.length,
    selected_line_types:types,candidate_line_types:candidateTypes,candidate_line_states:states,
    wick_touch_events:wickTouches,line_contact_events:contacts,near_line_events:near,
    close_hold_events:holds,close_through_events:breaks,candidate_lines_with_close_through:linesWithBreak,
    invalidation_events:invalidations,reclaim_events:reclaims,third_touch_confirmed_events:third,
    expiry_events:expires,
    selected_lines_per_1000_candles:Number((selected.length/rows.length*1000).toFixed(4)),
    contact_events_per_candidate:candidates.length?Number(((wickTouches+contacts)/candidates.length).toFixed(4)):null,
    close_through_share_of_candidates:Number((linesWithBreak/Math.max(1,candidates.length)).toFixed(4)),
    median_terminal_lifetime_bars:median(lineAges),
    rejection_reasons:result.diagnostics.rejections
  };
}
function compareGeometry(a,b){
  const projection=x=>({
    lines:x.lines,
    candidate_lines:x.candidate_lines,
    diagnostics:x.diagnostics
  });
  return JSON.stringify(projection(a))===JSON.stringify(projection(b));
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
      identical_prefix_output:stable});
    assert(stable,'B2H future-data leakage in full prefix output replay '+symbol+' '+tf+' '+fraction);
  }
  const sensitivity={};
  for(const policy of POLICIES){
    const s=runHCorrect(rows,symbol,tf,2,policy,'b2h-policy:'+symbol+':'+tf+':'+policy.id);
    assert(s.result.status==='VALID','B2H policy blocked '+policy.id);
    sensitivity[policy.id]=summarize(s.result,rows);
  }
  return {
    integrity:loaded.integrity,
    rolling_replay:runRollingReplay(rows,symbol,tf),
    full_history:Object.fromEntries(STRENGTHS.map(k=>[k,fullByStrength[k].summary])),
    policy_sensitivity:sensitivity,
    prefix_invariance:{checks:prefixChecks.length,passed:prefixChecks.filter(x=>x.identical_prefix_output).length,results:prefixChecks}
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
      rolling_window_bars:260,rolling_stride_bars:1,base_min_inter_anchor_touch_episodes:BASE.min_inter_anchor_touch_episodes,
      lifecycle_evaluated_for_all_candidates:true,
      prefix_invariance_scope:'Full selected lines, all candidate lines, lifecycle events, and diagnostics with future sequence pivots injected.',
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

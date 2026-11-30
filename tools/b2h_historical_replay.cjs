'use strict';

const fs = require('node:fs');
const { analyze: analyzeH, ENGINE_VERSION: B2H_ENGINE_VERSION } = require('../src/analysis/b2h-trendline-engine.js');
const { analyze: analyzeI } = require('../src/analysis/b2i-chart-pattern-engine.js');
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
  atr_period:14, max_pivots_per_side:16, max_active_lines_per_side:4,
  min_touch_episode_bars:3, min_inter_anchor_touch_episodes:1, finality_safety_lag_ms:LAG, near_line_atr:0.75
};

function assert(ok,msg){ if(!ok) throw new Error(msg); }
function countBy(items,key){const out={};for(const x of items){const k=x[key]||'UNKNOWN';out[k]=(out[k]||0)+1;}return out;}
function median(values){const a=values.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return null;const m=Math.floor(a.length/2);return Number((a.length%2?a[m]:(a[m-1]+a[m])/2).toFixed(6));}
function makePolicy(p){return {...BASE,...p};}
function makeIPolicy(policyH){
  return {
    version:'b2i-geometric-patterns-v1',
    b1_quality_policy_version:QUALITY,
    b2h_engine_version:B2H_ENGINE_VERSION,
    b2h_policy_version:policyH.version,
    finality_safety_lag_ms:LAG,
    parallel_slope_tolerance_atr_per_bar:0.02,
    flat_slope_threshold_atr_per_bar:0.015,
    min_channel_width_atr:2,
    max_channel_width_atr:20,
    max_channel_width_drift_ratio:0.25,
    max_formation_width_ratio:0.70,
    min_common_observation_bars:5,
    min_apex_bars:5,
    max_apex_bars:80,
    break_buffer_atr:0.25
  };
}
function runHCorrect(rows,symbol,tf,strength,policy,id){
  const end=rows[rows.length-1],asOf=end.close_time_ms+LAG;
  const s=runStructure(rows,symbol,tf,asOf,id,strength);
  const hp=makePolicy(policy);
  const h=analyzeH({policy:hp,snapshot:s.snapshot,quality_report:s.quality,
    b2a_result:s.a,b2b_result:s.b,timeframe:tf,analysis_as_of_ms:asOf});
  const patterns=analyzeI({policy:makeIPolicy(hp),snapshot:s.snapshot,quality_report:s.quality,
    b2h_result:h,analysis_as_of_ms:asOf,timeframe:tf});
  return {structure:s,result:h,patterns,asOf};
}
function summarize(result,rows,patterns=null){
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
    rejection_reasons:result.diagnostics.rejections,
    b2i: patterns && patterns.status === 'VALID' ? {
      channel_count:patterns.channels.length,formation_count:patterns.formations.length,
      pattern_types:countBy(patterns.patterns,'pattern_type'),
      current_states:countBy(patterns.patterns,'current_state'),
      rejected_pairs:patterns.diagnostics.rejected_pairs
    } : { status:patterns && patterns.status || 'NOT_RUN' }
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
function runRollingReplay(rows,symbol,tf){
  const windowBars=260, strideBars=1, step=STEP[tf];
  const seen=new Map(),eventSeen=new Set(),candidateIds=new Set(),candidateSeen=new Map();
  const candidateLifecycleSeen=new Map(),candidateEventSeen=new Set();
  const sensitivity={
    conservative:{ids:new Set(),breaks:new Set()},
    permissive:{ids:new Set(),breaks:new Set()},
    strength3:new Set(),strength5:new Set(),touch0:new Set(),touch1:new Set(),touch2:new Set(),
    cap2:{ids:new Set(),totalSelected:0},cap4:{ids:new Set(),totalSelected:0},cap8:{ids:new Set(),totalSelected:0},
    life40:{ids:new Set(),expired:new Set()},life80:{ids:new Set(),expired:new Set()},
    life120:{ids:new Set(),expired:new Set()},life200:{ids:new Set(),expired:new Set()}
  };
  let samples=0,totalSelected=0,totalCandidates=0;
  const patternIds=new Set(),patternTypeCounts={},patternStateCounts={};
  let totalPatternAppearances=0,totalChannels=0,totalFormations=0,patternVisibilityViolations=0;
  for(let end=windowBars-1;end<rows.length;end+=strideBars){
    const slice=rows.slice(end-windowBars+1,end+1);
    const run=runHCorrect(slice,symbol,tf,2,POLICIES[1],
      'b2h-roll:'+symbol+':'+tf+':'+rows[end].open_time_ms);
    assert(run.result.status==='VALID','B2H rolling replay blocked '+symbol+' '+tf+' '+end);
    assert(run.patterns && run.patterns.status==='VALID','B2I rolling replay blocked '+symbol+' '+tf+' '+end+': '+JSON.stringify(run.patterns && run.patterns.admission));
    totalChannels+=run.patterns.channels.length;
    totalFormations+=run.patterns.formations.length;
    for(const pattern of run.patterns.patterns){
      totalPatternAppearances++;
      patternIds.add(pattern.pattern_id);
      patternTypeCounts[pattern.pattern_type]=(patternTypeCounts[pattern.pattern_type]||0)+1;
      patternStateCounts[pattern.current_state]=(patternStateCounts[pattern.current_state]||0)+1;
      if(pattern.visible_at_ms>run.asOf||pattern.evidence_available_at_ms>run.asOf)patternVisibilityViolations++;
    }
    samples++;
    totalSelected+=run.result.lines.length;
    totalCandidates+=run.result.diagnostics.candidate_count;
    for(const c of run.result.candidate_lines){
      candidateIds.add(c.line_id);
      let rec=candidateSeen.get(c.line_id);
      if(!rec){
        rec={available_at_ms:c.available_at_ms,second_anchor_source_time_ms:c.anchor_source_times_ms[1],
          first_candidate_as_of_ms:run.asOf,first_selected_as_of_ms:c.selection_status==='SELECTED'?run.asOf:null};
        candidateSeen.set(c.line_id,rec);
      }else if(c.selection_status==='SELECTED' && rec.first_selected_as_of_ms===null){
        rec.first_selected_as_of_ms=run.asOf;
      }
      let life=candidateLifecycleSeen.get(c.line_id);
      if(!life){
        life={line_id:c.line_id,type:c.type,available_at_ms:c.available_at_ms,
          first_observed_as_of_ms:run.asOf,last_observed_as_of_ms:run.asOf,
          last_state:c.state,events:new Set()};
        candidateLifecycleSeen.set(c.line_id,life);
      }
      life.last_observed_as_of_ms=run.asOf;
      life.last_state=c.state;
      for(const event of c.events||[]){
        const eventKey=[c.line_id,event.type,event.candle_time_ms||event.available_at_ms].join('|');
        if(!candidateEventSeen.has(eventKey)){candidateEventSeen.add(eventKey);life.events.add(event.type);}
      }
    }
    for(const line of run.result.lines){
      let rec=seen.get(line.line_id);
      if(!rec){
        rec={line_id:line.line_id,type:line.type,available_at_ms:line.available_at_ms,
          first_observed_as_of_ms:run.asOf,last_observed_as_of_ms:run.asOf,
          last_state:line.state,events:new Set()};
        seen.set(line.line_id,rec);
      }
      rec.last_observed_as_of_ms=run.asOf;
      rec.last_state=line.state;
      for(const event of line.events||[]){
        const key=[line.line_id,event.type,event.candle_time_ms||event.available_at_ms].join('|');
        if(!eventSeen.has(key)){eventSeen.add(key);rec.events.add(event.type);}
      }
    }
    if(samples%16===1){
      for(const p of [POLICIES[0],POLICIES[2]]){
        const variant=analyzeH({policy:makePolicy(p),snapshot:run.structure.snapshot,
          quality_report:run.structure.quality,b2a_result:run.structure.a,b2b_result:run.structure.b,
          timeframe:tf,analysis_as_of_ms:run.asOf});
        assert(variant.status==='VALID','B2H policy sensitivity blocked '+p.id);
        const bucket=sensitivity[p.id];
        for(const line of variant.lines)bucket.ids.add(line.line_id);
        for(const line of variant.lines)if(line.events.some(e=>e.type==='CLOSE_THROUGH'))bucket.breaks.add(line.line_id);
      }
      for(const touch of [0,1,2]){
        const variant=analyzeH({policy:makePolicy({...POLICIES[1],min_inter_anchor_touch_episodes:touch}),
          snapshot:run.structure.snapshot,quality_report:run.structure.quality,
          b2a_result:run.structure.a,b2b_result:run.structure.b,timeframe:tf,analysis_as_of_ms:run.asOf});
        assert(variant.status==='VALID','B2H touch sensitivity blocked '+touch);
        for(const line of variant.lines)sensitivity['touch'+touch].add(line.line_id);
      }
      for(const cap of [2,4,8]){
        const variant=analyzeH({policy:makePolicy({...POLICIES[1],max_active_lines_per_side:cap}),
          snapshot:run.structure.snapshot,quality_report:run.structure.quality,
          b2a_result:run.structure.a,b2b_result:run.structure.b,timeframe:tf,analysis_as_of_ms:run.asOf});
        assert(variant.status==='VALID','B2H line-cap sensitivity blocked '+cap);
        const bucket=sensitivity['cap'+cap];bucket.totalSelected+=variant.lines.length;
        for(const line of variant.lines)bucket.ids.add(line.line_id);
      }
      for(const lifetime of [40,80,120,200]){
        const variant=analyzeH({policy:makePolicy({...POLICIES[1],max_line_lifetime_bars:lifetime}),
          snapshot:run.structure.snapshot,quality_report:run.structure.quality,
          b2a_result:run.structure.a,b2b_result:run.structure.b,timeframe:tf,analysis_as_of_ms:run.asOf});
        assert(variant.status==='VALID','B2H lifetime sensitivity blocked '+lifetime);
        const bucket=sensitivity['life'+lifetime];
        for(const line of variant.candidate_lines){
          bucket.ids.add(line.line_id);
          if(line.state==='EXPIRED')bucket.expired.add(line.line_id);
        }
      }
      for(const strength of [3,5]){
        const variant=runHCorrect(slice,symbol,tf,strength,POLICIES[1],
          'b2h-roll-sensitivity:'+symbol+':'+tf+':s'+strength+':'+rows[end].open_time_ms);
        assert(variant.result.status==='VALID','B2H pivot-strength sensitivity blocked '+strength);
        for(const line of variant.result.lines)sensitivity['strength'+strength].add(line.line_id);
      }
    }
  }
  const selectedLines=[...seen.values()];
  const lines=[...candidateLifecycleSeen.values()],stateCounts={},typeCounts={};
  for(const line of lines){stateCounts[line.last_state]=(stateCounts[line.last_state]||0)+1;typeCounts[line.type]=(typeCounts[line.type]||0)+1;}
  const touchCount=lines.filter(x=>x.events.has('WICK_TOUCH')||x.events.has('LINE_CONTACT')).length;
  const thirdCount=lines.filter(x=>x.events.has('THIRD_TOUCH_CONFIRMED')).length;
  const breakCount=lines.filter(x=>x.events.has('CLOSE_THROUGH')).length;
  const reclaimCount=lines.filter(x=>x.events.has('RECLAIM')).length;
  const expiryCount=lines.filter(x=>x.events.has('EXPIRED')).length;
  const anchorConfirmationLag=[...candidateSeen.values()].map(x=>(x.available_at_ms-x.second_anchor_source_time_ms)/step);
  const candidateDetectionLag=[...candidateSeen.values()].map(x=>(x.first_candidate_as_of_ms-x.available_at_ms)/step);
  const selectedDetectionLag=selectedLines.map(x=>(x.first_observed_as_of_ms-x.available_at_ms)/step);
  const selectionDelay=[...candidateSeen.values()].filter(x=>x.first_selected_as_of_ms!==null)
    .map(x=>(x.first_selected_as_of_ms-x.first_candidate_as_of_ms)/step);
  const selectedVisibilitySpan=selectedLines.map(x=>(x.last_observed_as_of_ms-x.first_observed_as_of_ms)/step);
  const candidateVisibilitySpan=lines.map(x=>(x.last_observed_as_of_ms-x.first_observed_as_of_ms)/step);
  const sampleCount=Math.ceil(samples/16);
  assert(anchorConfirmationLag.every(x=>x>=0),'Negative second-anchor confirmation lag');
  assert(candidateDetectionLag.every(x=>x>=0),'Candidate appeared before its availability timestamp');
  assert(selectedDetectionLag.every(x=>x>=0),'Selected line appeared before its availability timestamp');
  assert(selectionDelay.every(x=>x>=0),'Line selected before candidate detection');
  return {
    window_bars:windowBars,stride_bars:strideBars,snapshot_count:samples,
    average_selected_lines_per_snapshot:samples?Number((totalSelected/samples).toFixed(4)):0,
    average_candidate_pairs_per_snapshot:samples?Number((totalCandidates/samples).toFixed(4)):0,
    unique_candidate_pairs:candidateIds.size,unique_selected_lines:selectedLines.length,
    unique_candidate_lines_with_lifecycle:lines.length,
    candidate_selection_rate:Number((selectedLines.length/Math.max(1,candidateIds.size)).toFixed(4)),
    unique_candidate_lines_per_1000_historical_candles:Number((lines.length/rows.length*1000).toFixed(4)),
    unique_line_types:typeCounts,last_observed_states:stateCounts,
    b2i:{total_pattern_appearances:totalPatternAppearances,unique_pattern_ids:patternIds.size,
      total_channel_appearances:totalChannels,total_formation_appearances:totalFormations,
      pattern_types:patternTypeCounts,current_states:patternStateCounts,
      visibility_violations:patternVisibilityViolations},
    lines_with_any_contact:touchCount,lines_with_third_contact:thirdCount,
    lines_with_close_through:breakCount,lines_with_reclaim:reclaimCount,lines_expired:expiryCount,
    close_through_share:Number((breakCount/Math.max(1,lines.length)).toFixed(4)),
    median_second_anchor_confirmation_lag_bars:median(anchorConfirmationLag),
    median_closed_candle_candidate_detection_sampling_lag_bars:median(candidateDetectionLag),
    median_closed_candle_selected_detection_sampling_lag_bars:median(selectedDetectionLag),
    median_candidate_to_selection_delay_bars:median(selectionDelay),
    median_selected_visibility_span_bars:median(selectedVisibilitySpan),
    median_candidate_visibility_span_bars:median(candidateVisibilitySpan),
    sensitivity:{
      conservative:{unique_lines:sensitivity.conservative.ids.size,lines_with_close_through:sensitivity.conservative.breaks.size},
      permissive:{unique_lines:sensitivity.permissive.ids.size,lines_with_close_through:sensitivity.permissive.breaks.size},
      pivot_strength_3_unique_lines:sensitivity.strength3.size,
      pivot_strength_5_unique_lines:sensitivity.strength5.size,
      min_inter_anchor_touch_episodes_0_unique_lines:sensitivity.touch0.size,
      min_inter_anchor_touch_episodes_1_unique_lines:sensitivity.touch1.size,
      min_inter_anchor_touch_episodes_2_unique_lines:sensitivity.touch2.size,
      max_active_lines_per_side_2:{unique_lines:sensitivity.cap2.ids.size,average_selected_lines_per_snapshot:Number((sensitivity.cap2.totalSelected/Math.max(1,sampleCount)).toFixed(4))},
      max_active_lines_per_side_4:{unique_lines:sensitivity.cap4.ids.size,average_selected_lines_per_snapshot:Number((sensitivity.cap4.totalSelected/Math.max(1,sampleCount)).toFixed(4))},
      max_active_lines_per_side_8:{unique_lines:sensitivity.cap8.ids.size,average_selected_lines_per_snapshot:Number((sensitivity.cap8.totalSelected/Math.max(1,sampleCount)).toFixed(4))},
      max_line_lifetime_bars_40:{unique_candidates:sensitivity.life40.ids.size,lines_expired:sensitivity.life40.expired.size},
      max_line_lifetime_bars_80:{unique_candidates:sensitivity.life80.ids.size,lines_expired:sensitivity.life80.expired.size},
      max_line_lifetime_bars_120:{unique_candidates:sensitivity.life120.ids.size,lines_expired:sensitivity.life120.expired.size},
      max_line_lifetime_bars_200:{unique_candidates:sensitivity.life200.ids.size,lines_expired:sensitivity.life200.expired.size},
      sensitivity_sample_count:sampleCount
    },
    caveat:'Every closed candle is replayed with a rolling window. Second-anchor confirmation lag is measured from the anchor source candle to causal availability. Detection lag includes closed-candle snapshot sampling. Selection visibility is not true line lifetime. Candidate retention is also bounded by the latest-pivot cap; disappearance from that bounded candidate set is censored, not a terminal event. Counts are descriptive, not false-positive or profitability measures.'
  };
}
async function replaySeries(symbol,tf,file){
  const loaded=await loadRows(file,tf),rows=loaded.rows;
  const fullByStrength={};
  let fullStrengthTwo=null;
  for(const strength of STRENGTHS){
    const s=runHCorrect(rows,symbol,tf,strength,POLICIES[1],'b2h:'+symbol+':'+tf+':s'+strength);
    assert(s.result.status==='VALID', 'B2H blocked '+symbol+' '+tf+' strength '+strength+': '+JSON.stringify(s.result.admission));
    fullByStrength[strength]={summary:summarize(s.result,rows,s.patterns),result:s.result,patterns:s.patterns};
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
    const standaloneI=analyzeI({policy:makeIPolicy(makePolicy(POLICIES[1])),snapshot:prefixStructure.snapshot,
      quality_report:prefixStructure.quality,b2h_result:standalone,analysis_as_of_ms:cutoff,timeframe:tf});
    assert(standaloneI.status==='VALID','B2I prefix blocked '+symbol+' '+tf+' '+fraction);
    // Keep future pivots in sequence_history, but constrain B2B raw pivots to the exact B2A prefix.
    // Assert the injection is non-vacuous: otherwise a passing comparison could test no future data at all.
    const prefixPivotIds=new Set(prefixStructure.a.pivots.map(x=>x.pivot_id));
    const futureSequenceRecords=fullStrengthTwo.b.sequence_history.filter(x=>x.available_at_ms>cutoff);
    assert(futureSequenceRecords.length>0 && futureSequenceRecords.some(x=>!prefixPivotIds.has(x.pivot_id)),
      'B2H prefix future-pivot injection is empty '+symbol+' '+tf+' '+fraction);
    const futureBearingB2B={...fullStrengthTwo.b,snapshot_id:prefixStructure.snapshot.snapshot_id,
      raw_pivots:fullStrengthTwo.b.raw_pivots.filter(x=>prefixPivotIds.has(x.pivot_id)),
      analysis_as_of_ms:cutoff,admission:{...fullStrengthTwo.b.admission,snapshot_id:prefixStructure.snapshot.snapshot_id}};
    const withFutureRecords=analyzeH({policy:makePolicy(POLICIES[1]),snapshot:prefixStructure.snapshot,
      quality_report:prefixStructure.quality,b2a_result:prefixStructure.a,b2b_result:futureBearingB2B,
      timeframe:tf,analysis_as_of_ms:cutoff});
    assert(withFutureRecords.status==='VALID','B2H future-bearing prefix invalid');
    const futureI=analyzeI({policy:makeIPolicy(makePolicy(POLICIES[1])),snapshot:prefixStructure.snapshot,
      quality_report:prefixStructure.quality,b2h_result:withFutureRecords,analysis_as_of_ms:cutoff,timeframe:tf});
    assert(futureI.status==='VALID','B2I future-bearing prefix invalid');
    const patternProjection=x=>({channels:x.channels,formations:x.formations,diagnostics:x.diagnostics});
    const patternStable=JSON.stringify(patternProjection(standaloneI))===JSON.stringify(patternProjection(futureI));
    const stable=compareGeometry(standalone,withFutureRecords);
    prefixChecks.push({fraction,candles:prefix.length,lines:standalone.lines.length,
      future_pivots_injected:futureSequenceRecords.length,
      identical_prefix_output:stable,b2i_pattern_prefix_invariance:patternStable});
    assert(stable,'B2H future-data leakage in full prefix output replay '+symbol+' '+tf+' '+fraction);
    assert(patternStable,'B2I future-data leakage in geometric pattern replay '+symbol+' '+tf+' '+fraction);
  }
  const sensitivity={};
  for(const policy of POLICIES){
    const s=runHCorrect(rows,symbol,tf,2,policy,'b2h-policy:'+symbol+':'+tf+':'+policy.id);
    assert(s.result.status==='VALID','B2H policy blocked '+policy.id);
    sensitivity[policy.id]=summarize(s.result,rows,s.patterns);
  }
  return {
    integrity:loaded.integrity,
    rolling_replay:runRollingReplay(rows,symbol,tf),
    full_history:Object.fromEntries(STRENGTHS.map(k=>[k,fullByStrength[k].summary])),
    policy_sensitivity:sensitivity,
    prefix_invariance:{checks:prefixChecks.length,passed:prefixChecks.filter(x=>x.identical_prefix_output).length,
      b2i_passed:prefixChecks.filter(x=>x.b2i_pattern_prefix_invariance).length,results:prefixChecks}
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
      prefix_invariance_scope:'Full selected lines, all candidate lines, lifecycle events, B2-I channels/formations, and diagnostics with future sequence pivots injected.',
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

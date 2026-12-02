'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {analyze:analyzeShadow}=require('../src/analysis/shadow-decision-engine.mjs').default;
const {analyze:analyzeVision,ENGINE_VERSION:VISION_VERSION}=require('../src/analysis/technical-vision-engine.mjs').default;
const {
  loadRows,runStructure,runZones,runSetups,runAnalyticalContext,runImpulseWithPolicy,
  FILES,STEP,LAG,IMPULSE_POLICY
}=require('./shadow_context_replay_base.cjs');

const WINDOW_BARS=260;
const HORIZONS=[5,10,20];
const REPORT_PATH='shadow_impulse_policy_sensitivity_report.json';
const POLICIES=[
  {id:'baseline_3bar',overrides:{}},
  {id:'strict_3bar',overrides:{
    version:'market-impulse-sensitivity-strict-3bar',
    impulse_displacement_atr:1.5, selloff_displacement_atr:2.4,
    range_expansion_min_atr:1.4, volume_expansion_min_ratio:1.8,
    directional_pressure_min:0.75, close_location_max:0.30
  }},
  {id:'balanced_3bar',overrides:{
    version:'market-impulse-sensitivity-balanced-3bar',
    impulse_displacement_atr:0.9, selloff_displacement_atr:1.8,
    range_expansion_min_atr:1.0, volume_expansion_min_ratio:1.3,
    directional_pressure_min:0.60, close_location_max:0.38
  }},
  {id:'lenient_3bar',overrides:{
    version:'market-impulse-sensitivity-lenient-3bar',
    impulse_displacement_atr:0.7, selloff_displacement_atr:1.5,
    range_expansion_min_atr:0.9, volume_expansion_min_ratio:1.1,
    directional_pressure_min:0.55, close_location_max:0.42
  }},
  {id:'baseline_5bar',overrides:{
    version:'market-impulse-sensitivity-baseline-5bar',window_bars:5
  }},
  {id:'balanced_5bar',overrides:{
    version:'market-impulse-sensitivity-balanced-5bar',window_bars:5,
    impulse_displacement_atr:1.0,selloff_displacement_atr:1.8,
    range_expansion_min_atr:1.0,volume_expansion_min_ratio:1.3,
    directional_pressure_min:0.60,close_location_max:0.38
  }},
  {id:'lenient_5bar',overrides:{
    version:'market-impulse-sensitivity-lenient-5bar',window_bars:5,
    impulse_displacement_atr:0.8,selloff_displacement_atr:1.5,
    range_expansion_min_atr:0.9,volume_expansion_min_ratio:1.1,
    directional_pressure_min:0.55,close_location_max:0.42
  }}
];

function assert(condition,message){if(!condition)throw new Error(message);}
function sampleEndIndices(length){
  const out=[];
  for(let i=WINDOW_BARS-1;i<length;i++)out.push(i);
  return out;
}
function median(values){
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if(!sorted.length)return null;
  const m=Math.floor(sorted.length/2);
  return sorted.length%2?Number(sorted[m].toFixed(5)):Number(((sorted[m-1]+sorted[m])/2).toFixed(5));
}
function directionalForwardReturn(direction,startClose,futureClose,atr){
  if(!['LONG','SHORT'].includes(direction)||![startClose,futureClose,atr].every(Number.isFinite)||atr<=0)return null;
  const sign=direction==='LONG'?1:-1;
  return Number((((futureClose-startClose)/atr)*sign).toFixed(6));
}
function addOutcome(groups,key,horizon,value){
  if(!Number.isFinite(value))return;
  groups[key] ||= {};
  groups[key][horizon] ||= [];
  groups[key][horizon].push(value);
}
function summarizeOutcomeGroups(groups){
  const out={};
  for(const [key,horizons] of Object.entries(groups)){
    out[key]={};
    for(const [horizon,values] of Object.entries(horizons)){
      out[key][horizon]={
        n:values.length,
        median_directional_return_atr:median(values),
        positive_rate:values.length?Number((values.filter(x=>x>0).length/values.length).toFixed(4)):null
      };
    }
  }
  return out;
}
// Same frozen cutoffs, no future-dependent selection, no changes to decision authority.
// Fixed causal landmarks: observe evidence as it arrives, never assign later impulse to an earlier decision.
const SEQUENCE_AGES=[0,1,3,5,8,12];
const STRUCTURE_EVENTS=new Set(['BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
const IMPULSE_EVENTS=new Set(['BULLISH_IMPULSE','BEARISH_IMPULSE','STRONG_SELL_OFF']);
const {createLedger,observe:observeLedger,finishLedger}=require('./stage_b_evidence_ledger.cjs');
const {createLifecycle,observeLifecycle,finishLifecycle}=require('./stage_b_scenario_lifecycle.cjs');
const {VARIANTS:ABLATION_VARIANTS,ablate}=require('./stage_b_filter_ablation.cjs');
const {directionsAt,createComparison,recordComparison,finishComparison}=require('./stage_b_sequential_comparison.cjs');
function createSequenceAudit(){
  return {lastIndex:null,recent:[],active:[],seen:new Set(),events:0,landmarks:{},outcomes:{}};
}
function observeSequence(a,index,asOf,events,impulse,close,atr){
  assert(Number.isSafeInteger(index)&&Number.isSafeInteger(asOf),'SEQUENCE_CUTOFF_INVALID');
  assert(a.lastIndex===null||index===a.lastIndex+1,'SEQUENCE_GAP');
  a.lastIndex=index;
  assert(impulse&&Number.isSafeInteger(impulse.window_end_close_time_ms)&&impulse.window_end_close_time_ms<=asOf,'SEQUENCE_FUTURE_IMPULSE');
  const direction=IMPULSE_EVENTS.has(impulse.classification)&&['BULLISH','BEARISH'].includes(impulse.direction)?impulse.direction:null;
  const fresh=[];
  for(const e of events){
    assert(Number.isSafeInteger(e.available_at_ms)&&e.available_at_ms<=asOf,'SEQUENCE_FUTURE_STRUCTURE');
    if(!STRUCTURE_EVENTS.has(e.event_type)||!['BULLISH','BEARISH'].includes(e.direction)||e.available_at_ms!==asOf||a.seen.has(e.event_id))continue;
    assert(typeof e.event_id==='string'&&e.event_id.length>0,'SEQUENCE_EVENT_ID');
    a.seen.add(e.event_id);a.events++;fresh.push(e);
  }
  for(const x of a.active){
    if(fresh.some(e=>e.direction!==x.direction))x.opposite=true;
    if(direction===x.direction&&x.firstAfter===null)x.firstAfter=index-x.index;
  }
  for(const e of fresh){
    a.active.push({id:e.event_id,type:e.event_type.endsWith('_CHOCH')?'CHOCH':'BOS',direction:e.direction,index,
      prior:a.recent.some(x=>x.direction===e.direction),same:direction===e.direction,firstAfter:null,opposite:false});
  }
  const landmarks=[];
  for(const x of a.active){
    const age=index-x.index;
    if(!SEQUENCE_AGES.includes(age))continue;
    const sequence=x.same?'AT_EVENT':x.firstAfter!==null?'AFTER_EVENT':x.prior?'BEFORE_ONLY':'NOT_YET_OBSERVED';
    const key=[x.type,'AGE_'+age,sequence,x.opposite?'OPPOSITE_BREAK_SEEN':'NO_OPPOSITE_BREAK'].join('|');
    updateCount(a.landmarks,key);
    landmarks.push({key,direction:x.direction==='BULLISH'?'LONG':'SHORT',close,atr});
  }
  a.active=a.active.filter(x=>index-x.index<12);
  a.recent.push({index,direction});a.recent=a.recent.filter(x=>index-x.index<8);
  return landmarks;
}
function recordSequenceOutcomes(a,landmarks,rows,index){
  for(const x of landmarks)for(const h of HORIZONS){
    addOutcome(a.outcomes,x.key,h,directionalForwardReturn(x.direction,x.close,rows[index+h]?.close,x.atr));
  }
}
function finishSequenceAudit(a){
  return {events:a.events,landmarks:a.landmarks,outcomes:summarizeOutcomeGroups(a.outcomes)};
}
function createVisionAudit(){
  return {decisions:{},wait_reasons:{},wait_gate:{},baseline_transitions:{},
    unique_keys:new Set(),first_new_vs_baseline_wait:0,unique_outcomes:{},new_vs_baseline_wait_outcomes:{},
    by_period:{},missing_invalidation:0};
}
function recordVision(a,vision,shadow,baseline,rows,endIndex,atr){
  assert(vision.status==='VALID','VISION_ADMISSION_BLOCKED:'+vision.snapshot_id);
  updateCount(a.decisions,vision.vision_decision);
  updateCount(a.baseline_transitions,baseline.vision_decision+' -> '+vision.vision_decision);
  const period=rows[endIndex].close_time_ms<Date.UTC(2025,0,1)?'before_2025':'from_2025';
  const p=a.by_period[period] ||= {decisions:{},unique_setups:0,first_new_vs_baseline_wait:0,unique_outcomes:{},new_vs_baseline_wait_outcomes:{}};
  updateCount(p.decisions,vision.vision_decision);
  if(vision.vision_decision==='WAIT'){
    updateCount(a.wait_reasons,vision.decision_reason);
    const aligned=shadow.decisions.filter(d=>d.shadow_state==='ALIGNED'&&d.setup_status==='CONFIRMED'&&Number.isFinite(d.invalidation_level)&&d.invalidation_level>0);
    const gate=!aligned.length?'NO_ELIGIBLE_ALIGNED_PAIR':vision.decision_reason==='CONFLICTING_EVIDENCE'?'ALIGNED_BUT_CONFLICT_VETO':'ALIGNED_BUT_OTHER_VISION_GATE';
    updateCount(a.wait_gate,gate);
    return;
  }
  const id=vision.selected_setup_id;
  if(!id||!Number.isFinite(vision.invalidation?.level)||vision.invalidation.level<=0||vision.invalidation.setup_id!==id)a.missing_invalidation++;
  assert(id,'MISSING_SELECTED_SETUP');
  const key=[vision.symbol,vision.timeframe,id].join('|');
  if(a.unique_keys.has(key))return;
  a.unique_keys.add(key);p.unique_setups++;
  const added=baseline.vision_decision==='WAIT';
  if(added){a.first_new_vs_baseline_wait++;p.first_new_vs_baseline_wait++;}
  // Future closes are read only after the actual decision and first-appearance key have been fixed.
  for(const h of HORIZONS){
    const value=directionalForwardReturn(vision.vision_decision,rows[endIndex].close,rows[endIndex+h]?.close,atr);
    addOutcome(a.unique_outcomes,'ALL',h,value);addOutcome(p.unique_outcomes,'ALL',h,value);
    if(added){addOutcome(a.new_vs_baseline_wait_outcomes,'ADDED',h,value);addOutcome(p.new_vs_baseline_wait_outcomes,'ADDED',h,value);}
  }
}
function finishVisionAudit(a){
  const period=Object.fromEntries(Object.entries(a.by_period).map(([k,p])=>[k,{...p,unique_outcomes:summarizeOutcomeGroups(p.unique_outcomes),new_vs_baseline_wait_outcomes:summarizeOutcomeGroups(p.new_vs_baseline_wait_outcomes)}]));
  return {decisions:a.decisions,wait_reasons:a.wait_reasons,wait_gate:a.wait_gate,baseline_transitions:a.baseline_transitions,
    unique_setups:a.unique_keys.size,first_new_vs_baseline_wait:a.first_new_vs_baseline_wait,missing_invalidation:a.missing_invalidation,
    unique_outcomes:summarizeOutcomeGroups(a.unique_outcomes),new_vs_baseline_wait_outcomes:summarizeOutcomeGroups(a.new_vs_baseline_wait_outcomes),by_period:period};
}
function createAccumulator(policy){
  return {
    policy:{id:policy.id,overrides:policy.overrides},vision:createVisionAudit(),
    snapshot_count:0,candidate_count:0,confirmed_count:0,pending_count:0,
    impulse_classifications:{},impulse_directions:{},shadow_states:{},
    impulse_alignments:{},regime_alignments:{},alignment_pairs:{},
    retest_assessments:{},zone_states:{},setup_types:{},directions:{},reason_codes:{},
    state_transitions_from_baseline:{},
    by_shadow_state:{},by_impulse_alignment:{},by_alignment_pair:{},
    by_retest_assessment:{},by_zone_state:{},by_impulse_classification:{}
  };
}
function updateCount(obj,key){const k=key||'UNKNOWN';obj[k]=(obj[k]||0)+1;}
function recordDecision(acc,decision,eventClass,returns){
  acc.candidate_count++;
  updateCount(acc.shadow_states,decision.shadow_state);
  updateCount(acc.impulse_alignments,decision.impulse_alignment);
  updateCount(acc.regime_alignments,decision.regime_alignment);
  const pair=decision.regime_alignment+' / '+decision.impulse_alignment;
  updateCount(acc.alignment_pairs,pair);
  updateCount(acc.retest_assessments,decision.breakout_context.retest_assessment);
  updateCount(acc.zone_states,decision.zone_context.state);
  updateCount(acc.setup_types,decision.setup_type);
  updateCount(acc.directions,decision.direction);
  for(const reason of decision.reason_codes||[])updateCount(acc.reason_codes,reason);
  if(decision.setup_status==='CONFIRMED'){
    acc.confirmed_count++;
    for(const horizon of HORIZONS){
      const value=returns[horizon];
      addOutcome(acc.by_shadow_state,decision.shadow_state,horizon,value);
      addOutcome(acc.by_impulse_alignment,decision.impulse_alignment,horizon,value);
      addOutcome(acc.by_alignment_pair,pair,horizon,value);
      addOutcome(acc.by_retest_assessment,decision.breakout_context.retest_assessment||'UNKNOWN',horizon,value);
      addOutcome(acc.by_zone_state,decision.zone_context.state,horizon,value);
      addOutcome(acc.by_impulse_classification,eventClass,horizon,value);
    }
  }else if(decision.setup_status==='PENDING')acc.pending_count++;
}
function finishAccumulator(acc){
  return {
    policy:acc.policy,snapshot_count:acc.snapshot_count,technical_vision:finishVisionAudit(acc.vision),
    candidate_count:acc.candidate_count,confirmed_count:acc.confirmed_count,pending_count:acc.pending_count,
    impulse_classifications:acc.impulse_classifications,impulse_directions:acc.impulse_directions,
    shadow_states:acc.shadow_states,impulse_alignments:acc.impulse_alignments,
    regime_alignments:acc.regime_alignments,alignment_pairs:acc.alignment_pairs,
    retest_assessments:acc.retest_assessments,zone_states:acc.zone_states,
    setup_types:acc.setup_types,directions:acc.directions,reason_codes:acc.reason_codes,
    state_transitions_from_baseline:acc.state_transitions_from_baseline,
    forward_outcomes:{
      shadow_state:summarizeOutcomeGroups(acc.by_shadow_state),
      impulse_alignment:summarizeOutcomeGroups(acc.by_impulse_alignment),
      alignment_pair:summarizeOutcomeGroups(acc.by_alignment_pair),
      retest_assessment:summarizeOutcomeGroups(acc.by_retest_assessment),
      zone_state:summarizeOutcomeGroups(acc.by_zone_state),
      impulse_classification:summarizeOutcomeGroups(acc.by_impulse_classification)
    }
  };
}
function validatePolicies(){
  for(const policy of POLICIES){
    const p={...IMPULSE_POLICY,...policy.overrides};
    assert(Number.isSafeInteger(p.window_bars)&&p.window_bars>=2&&p.window_bars<=20,'INVALID_WINDOW:'+policy.id);
    assert(p.impulse_displacement_atr>0&&p.selloff_displacement_atr>=p.impulse_displacement_atr,'INVALID_DISPLACEMENT:'+policy.id);
    assert(p.range_expansion_min_atr>0&&p.volume_expansion_min_ratio>0,'INVALID_EXPANSION:'+policy.id);
    assert(p.directional_pressure_min>=0.5&&p.directional_pressure_min<=1,'INVALID_PRESSURE:'+policy.id);
    assert(p.close_location_max>0&&p.close_location_max<0.5,'INVALID_CLOSE_LOCATION:'+policy.id);
  }
  assert(POLICIES[0].id==='baseline_3bar'&&Object.keys(POLICIES[0].overrides).length===0,'BASELINE_POLICY_MUST_BE_UNCHANGED');
}
async function replaySeries(symbol,timeframe,file,globalAcc){
  const loaded=await loadRows(file,timeframe),rows=loaded.rows;
  const indices=sampleEndIndices(rows.length);
  const local=Object.fromEntries(POLICIES.map(p=>[p.id,createAccumulator(p)]));
  const sequence=createSequenceAudit();
  const ledger=createLedger(symbol,timeframe,'binance',LAG);
  const lifecycle=createLifecycle(ledger.step,LAG);
  const anchorLifecycle=createLifecycle(ledger.step,LAG,'ANCHOR_CHALLENGE');
  const sequentialComparison=createComparison(ledger.step);
  const lifecycleOutcomes={}, lifecycleLandmarks=new Set();
  const ablations=Object.fromEntries(ABLATION_VARIANTS.map(id=>[id,{vision:createVisionAudit(),promoted:0}]));
  for(const endIndex of indices){
    const slice=rows.slice(endIndex-WINDOW_BARS+1,endIndex+1);
    const end=slice[slice.length-1],asOf=end.close_time_ms+LAG;
    const snapshotId=['impulse-sensitivity',symbol,timeframe,end.open_time_ms].join(':');
    const structure=runStructure(slice,symbol,timeframe,asOf,snapshotId,2);
    const zones=runZones(structure,symbol,timeframe);
    const setups=runSetups(structure,zones);
    const context=runAnalyticalContext(structure,zones,WINDOW_BARS);
    assert(context.regime.status==='VALID','REGIME_INVALID:'+snapshotId);
    assert(context.zoneContext.status==='VALID','ZONE_CONTEXT_INVALID:'+snapshotId);
    assert(context.breakoutQuality.status==='VALID','BREAKOUT_QUALITY_INVALID:'+snapshotId);
    assert(context.impulse.status==='VALID','BASELINE_IMPULSE_INVALID:'+snapshotId);
    assert(context.impulse.event.window_end_close_time_ms<=asOf-LAG,'BASELINE_IMPULSE_LOOKAHEAD:'+snapshotId);
    assert(context.zoneContext.zones.every(z=>z.available_at_ms<=asOf),'ZONE_LOOKAHEAD:'+snapshotId);
    assert(context.breakoutQuality.breakouts.every(x=>x.breakout_candle_close_time_ms<=asOf-LAG),'BREAKOUT_LOOKAHEAD:'+snapshotId);
    assert(setups.setup_candidates.every(x=>x.available_at_ms<=asOf),'B7_LOOKAHEAD:'+snapshotId);
    const inputBase={
      snapshot_id:snapshotId,symbol,timeframe,analysis_as_of_ms:asOf,
      setups,regime:context.regime,breakout_quality:context.breakoutQuality,
      zone_context:context.zoneContext
    };
    // The tracker receives only admitted current/past packets; outcome labels are computed separately.
    const evidence=observeLedger(ledger,structure.c,context.impulse);
    const hypotheses=observeLifecycle(lifecycle,structure.c,evidence,end);
    const anchorHypotheses=observeLifecycle(anchorLifecycle,structure.c,evidence,end);
    for(const h of hypotheses){
      if(['INVALIDATED','EXPIRED'].includes(h.state))continue;
      const key=h.id+'|'+h.state;
      if(lifecycleLandmarks.has(key))continue;
      lifecycleLandmarks.add(key);
      for(const horizon of HORIZONS)addOutcome(lifecycleOutcomes,h.event_type.endsWith('_CHOCH')?'CHOCH|'+h.state:'BOS|'+h.state,horizon,
        directionalForwardReturn(h.direction==='BULLISH'?'LONG':'SHORT',end.close,rows[endIndex+horizon]?.close,context.zoneContext.atr));
    }
    const landmarks=observeSequence(sequence,endIndex,asOf,structure.c.events,context.impulse.event,end.close,context.zoneContext.atr);
    recordSequenceOutcomes(sequence,landmarks,rows,endIndex);
    const future={};
    for(const horizon of HORIZONS)future[horizon]=rows[endIndex+horizon]?.close??null;
    recordComparison(sequentialComparison,end.close_time_ms,end.close,context.zoneContext.atr,directionsAt(structure.c,hypotheses,anchorHypotheses),future);
    const byPolicy={},baselineStates=new Map();
    for(const policy of POLICIES){
      const impulse=policy.id==='baseline_3bar'?context.impulse:
        runImpulseWithPolicy(structure,zones,context.zoneContext,policy.overrides);
      assert(impulse.status==='VALID','IMPULSE_POLICY_BLOCKED:'+policy.id+':'+snapshotId);
      assert(impulse.event.window_end_close_time_ms<=asOf-LAG,'IMPULSE_LOOKAHEAD:'+policy.id+':'+snapshotId);
      const result=analyzeShadow({...inputBase,impulse});
      assert(result.status==='VALID','SHADOW_BLOCKED:'+policy.id+':'+snapshotId);
      const vision=analyzeVision({...inputBase,structure:structure.c,impulse,shadow_decision:result});
      assert(vision.status==='VALID','VISION_INVALID:'+policy.id+':'+snapshotId);
      byPolicy[policy.id]={result,impulse,vision};
      if(policy.id==='baseline_3bar')for(const d of result.decisions)baselineStates.set(d.setup_id,d.shadow_state);
    }
    const control=byPolicy.baseline_3bar;
    const ablationInput={...inputBase,structure:structure.c,impulse:control.impulse,shadow_decision:control.result};
    for(const id of ABLATION_VARIANTS){
      const a=ablations[id],probe=ablate(ablationInput,control.vision,id,analyzeVision);
      a.promoted+=probe.promoted;
      recordVision(a.vision,probe.vision,probe.shadow,control.vision,rows,endIndex,context.zoneContext.atr);
    }
    for(const policy of POLICIES){
      const {result,impulse,vision}=byPolicy[policy.id];
      const targets=[local[policy.id],globalAcc[policy.id]];
      for(const acc of targets){
        acc.snapshot_count++;
        recordVision(acc.vision,vision,result,byPolicy.baseline_3bar.vision,rows,endIndex,context.zoneContext.atr);
        updateCount(acc.impulse_classifications,impulse.event.classification);
        updateCount(acc.impulse_directions,impulse.event.direction);
      }
      for(const decision of result.decisions){
        const returns={};
        for(const horizon of HORIZONS){
          returns[horizon]=directionalForwardReturn(decision.direction,end.close,future[horizon],context.zoneContext.atr);
        }
        for(const acc of targets)recordDecision(acc,decision,impulse.event.classification,returns);
        if(policy.id!=='baseline_3bar'){
          const from=baselineStates.get(decision.setup_id)||'NOT_PRESENT';
          updateCount(local[policy.id].state_transitions_from_baseline,from+' -> '+decision.shadow_state);
          updateCount(globalAcc[policy.id].state_transitions_from_baseline,from+' -> '+decision.shadow_state);
        }
      }
    }
  }
  return {
    symbol,timeframe,dataset_integrity:loaded.integrity,
    method:{lookback_bars:WINDOW_BARS,breakout_context_window_bars:WINDOW_BARS,stride_bars:1,sampling_mode:'every_closed_candle',
      sampled_snapshots:indices.length,cutoff_rule:'same closed-candle cutoff across all impulse policy variants',
      outcome_rule:'future close at 5/10/20 bars only labels direction-adjusted return in pre-cutoff ATR units'},
    sequence:finishSequenceAudit(sequence),
    evidence_ledger:finishLedger(ledger),
    scenario_lifecycle:{...finishLifecycle(lifecycle),unique_state_landmarks:lifecycleLandmarks.size,outcomes:summarizeOutcomeGroups(lifecycleOutcomes)},
    anchor_lifecycle:finishLifecycle(anchorLifecycle),
    sequential_comparison:finishComparison(sequentialComparison),
    filter_ablation:Object.fromEntries(Object.entries(ablations).map(([id,a])=>[id,{promoted_appearances:a.promoted,...finishVisionAudit(a.vision)}])),
    policies:Object.fromEntries(POLICIES.map(p=>[p.id,finishAccumulator(local[p.id])]))
  };
}
async function main(){
  validatePolicies();
  const dataDir=process.env.SHADOW_REPLAY_DATA_DIR||'shadow_recent_data';
  const metadataPath=path.join(dataDir,'metadata.json');
  assert(fs.existsSync(metadataPath),'RECENT_DATA_METADATA_MISSING');
  const metadata=JSON.parse(fs.readFileSync(metadataPath,'utf8'));
  const globalAcc=Object.fromEntries(POLICIES.map(p=>[p.id,createAccumulator(p)]));
  const output={
    report_version:'shadow-impulse-policy-sensitivity-v1',
    generated_at:new Date().toISOString(),
    dataset:{source:metadata.source,base_url:metadata.base_url,market_type:metadata.market_type,
      captured_at:metadata.captured_at,checksum:metadata.checksum,metadata_file:metadataPath},
    scope:'Research-only sensitivity analysis of Market Impulse Event policy. No production parameter changes.',
    method:{lookback_bars:WINDOW_BARS,breakout_context_window_bars:WINDOW_BARS,sampling:'every closed candle',policies:POLICIES,
      horizons_bars:HORIZONS,production_baseline:IMPULSE_POLICY,technical_vision_version:VISION_VERSION,technical_vision_scope:'Same causal input for each existing impulse policy; B2-H and MTF are contextual and omitted; no decision rule changes',period_split_utc:'2025-01-01T00:00:00Z'},
    series:{},
    sequence_protocol:{ages_bars:SEQUENCE_AGES,prior_window_bars:8,event_types:[...STRUCTURE_EVENTS],impulse_types:[...IMPULSE_EVENTS],observation:'Only structure events available on the current cutoff; no retrospective seeds. Impulse evidence uses baseline policy. AT_EVENT takes precedence, AFTER_EVENT means later impulse already observed at this landmark, BEFORE_ONLY uses preceding eight observed cutoffs, NOT_YET_OBSERVED is not a forecast of future absence. Opposite structural event is a diagnostic flag, not a full lifecycle invalidation. Forward outcomes begin at each landmark; compare within same age and series.'},
    lifecycle_protocol:'Research-only: freeze admitted B2-C protected pivot at observed BOS/CHoCH, expiry at 12 bars, invalidate on closed-price cross or opposite observed CHoCH. Distinct later impulse requires its source window to start after seed candle. No retest persistence, calibrated probability or entry permission. First occurrence of each nonterminal state has descriptive forward returns; cohorts overlap and start at different ages, not controlled performance comparisons.',
    filter_ablation_protocol:{variants:ABLATION_VARIANTS,control:'baseline_3bar',note:'Single gate at a time; missing impulse distinct from opposing, neutral regime distinct from opposing, near distinct from very near, waiting distinct from failed retest. Global veto removed without changing scores or matched setup eligibility. Synthetic research overlays only, no production authority. Not a sequential hypothesis model and not held-out validation.'},
    sequential_comparison_protocol:'Fixed 2025 H1/H2 chronological windows, no tuning, future labels crossing boundary excluded. Same closed cutoffs versus raw B2-C structure context, not trading signals. Strict lifecycle versus anchored alternative (opposite CHoCH challenges without invalidating frozen level, evidence freshness 3 bars); overlapping outcomes, known historical period, not pristine holdout. WAIT retained as abstention; paired common-cutoff returns and skipped cohorts reported separately.',
    limitations:[
      'The replay uses Binance USD-M futures archives, not the live provider currently configured in the app.',
      'B1 is a synthetic VALID wrapper after CSV integrity checks; live provider timestamp quality is not replayed.',
      'Fixed 500ms research finality lag is applied to archived closed candles.',
      'Snapshots are dense but overlapping; candidate appearances are not independent observations.',
      'Forward close returns are descriptive labels, not trade PnL. No entries, exits, fees, funding, slippage, leverage or drawdown are modeled.',
      'Policy variants are sensitivity probes, not optimized or production-approved parameters.',
      'A higher impulse confirmation rate is not itself evidence of better decisions.',
      'Sequence landmarks can overlap; descriptive event cohorts only. No causal effect, calibrated probability or independent held-out performance is claimed.',
      'Technical Vision first unique setup is deduplicated separately per policy and series; added means baseline WAIT at that exact first qualifying cutoff, not necessarily absent from baseline at all other times. Period split is descriptive, not an untouched holdout. Unique setups can still overlap in time.'
    ]
  };
  for(const symbol of Object.keys(FILES)){
    output.series[symbol]={};
    for(const timeframe of ['1h','4h','1d']){
      output.series[symbol][timeframe]=await replaySeries(symbol,timeframe,FILES[symbol][timeframe],globalAcc);
    }
  }
  output.summary={
    series_count:Object.values(output.series).reduce((n,x)=>n+Object.keys(x).length,0),
    sampled_snapshots:globalAcc.baseline_3bar.snapshot_count,
    policy_comparison:Object.fromEntries(POLICIES.map(p=>[p.id,finishAccumulator(globalAcc[p.id])])),
    sequence_by_series:Object.fromEntries(Object.entries(output.series).flatMap(([s,t])=>Object.entries(t).map(([tf,v])=>[s+'|'+tf,v.sequence])))
  };
  fs.writeFileSync(REPORT_PATH,JSON.stringify(output,null,2)+'\n');
  process.stdout.write('EVIDENCE_LEDGER_SUMMARY '+JSON.stringify(Object.fromEntries(Object.entries(output.series).flatMap(([s,t])=>Object.entries(t).map(([tf,v])=>[s+'|'+tf,v.evidence_ledger]))))+'\n');
  process.stdout.write('SCENARIO_LIFECYCLE_SUMMARY '+JSON.stringify(Object.fromEntries(Object.entries(output.series).flatMap(([s,t])=>Object.entries(t).map(([tf,v])=>[s+'|'+tf,v.scenario_lifecycle]))))+'\n');
  process.stdout.write('FILTER_ABLATION_SUMMARY '+JSON.stringify(Object.fromEntries(Object.entries(output.series).flatMap(([s,t])=>Object.entries(t).map(([tf,v])=>[s+'|'+tf,v.filter_ablation]))))+'\n');
  process.stdout.write('SEQUENTIAL_COMPARISON_SUMMARY '+JSON.stringify(Object.fromEntries(Object.entries(output.series).flatMap(([s,t])=>Object.entries(t).map(([tf,v])=>[s+'|'+tf,{anchor_lifecycle:v.anchor_lifecycle,comparison:v.sequential_comparison}]))))+'\n');
  process.stdout.write('SEQUENCE_SUMMARY '+JSON.stringify(output.summary.sequence_by_series)+'\n');
  process.stdout.write(JSON.stringify(Object.fromEntries(POLICIES.map(p=>{
    const x=output.summary.policy_comparison[p.id];
    return [p.id,{snapshots:x.snapshot_count,candidates:x.candidate_count,shadow_states:x.shadow_states,
      impulse_classifications:x.impulse_classifications,impulse_alignments:x.impulse_alignments,
      transitions:x.state_transitions_from_baseline,technical_vision:x.technical_vision}];
  })),null,2)+'\n');
}
if(require.main===module){main().catch(error=>{process.stderr.write((error&&error.stack)||String(error));process.exitCode=1;});}
module.exports={POLICIES,HORIZONS,WINDOW_BARS,sampleEndIndices,directionalForwardReturn,validatePolicies,summarizeOutcomeGroups,createVisionAudit,recordVision,finishVisionAudit,SEQUENCE_AGES,createSequenceAudit,observeSequence,recordSequenceOutcomes,finishSequenceAudit};

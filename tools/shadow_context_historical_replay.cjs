'use strict';

const fs = require('node:fs');
const ShadowDecisionEngine = require('../src/analysis/shadow-decision-engine.js');
const { analyze: analyzeShadow } = ShadowDecisionEngine;
const {
  loadRows, runStructure, runZones, runSetups, runAnalyticalContext,
  FILES, STEP, LAG
} = require('./shadow_context_replay_base.cjs');

const WINDOW_BARS = 260;
const DENSE_MODE = process.env.SHADOW_DENSE_REPLAY === '1';
const STRIDE_BARS = DENSE_MODE ? { '1h': 1, '4h': 1, '1d': 1 } : { '1h': 336, '4h': 84, '1d': 14 };
const REPORT_PATH = 'shadow_context_historical_replay_report.json';
const POLICIES = [
  { id: 'tight_020_050', zone_very_near_atr: 0.20, zone_near_atr: 0.50 },
  { id: 'tight_020_075', zone_very_near_atr: 0.20, zone_near_atr: 0.75 },
  { id: 'tight_020_100', zone_very_near_atr: 0.20, zone_near_atr: 1.00 },
  { id: 'base_035_050', zone_very_near_atr: 0.35, zone_near_atr: 0.50 },
  { id: 'baseline_035_075', zone_very_near_atr: 0.35, zone_near_atr: 0.75 },
  { id: 'broad_035_100', zone_very_near_atr: 0.35, zone_near_atr: 1.00 },
  { id: 'broad_050_075', zone_very_near_atr: 0.50, zone_near_atr: 0.75 },
  { id: 'broad_050_100', zone_very_near_atr: 0.50, zone_near_atr: 1.00 }
];
const HORIZONS = [5, 10, 20];

function assert(condition, message) { if (!condition) throw new Error(message); }
function sampleEndIndices(length, timeframe) {
  const stride = STRIDE_BARS[timeframe];
  assert(Number.isInteger(stride) && stride > 0, 'INVALID_STRIDE:' + timeframe);
  const indices = [];
  for (let i = WINDOW_BARS - 1; i < length; i += stride) indices.push(i);
  if (indices.length && indices[indices.length - 1] !== length - 1) indices.push(length - 1);
  return indices;
}
function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a,b)=>a-b);
  if (!sorted.length) return null;
  const m = Math.floor(sorted.length/2);
  return sorted.length%2 ? Number(sorted[m].toFixed(5)) :
    Number(((sorted[m-1]+sorted[m])/2).toFixed(5));
}
function countBy(items, key) {
  const out = {};
  for (const item of items) {
    const value = item && item[key] ? item[key] : 'UNKNOWN';
    out[value] = (out[value] || 0) + 1;
  }
  return out;
}
function directionalForwardReturn(direction, startClose, futureClose, atr) {
  if (!['LONG','SHORT'].includes(direction) || ![startClose,futureClose,atr].every(Number.isFinite) || atr <= 0) return null;
  const sign = direction === 'LONG' ? 1 : -1;
  return Number((((futureClose-startClose)/atr)*sign).toFixed(6));
}
function buildEventRecord(decision, candidate, endIndex, end, asOf, atr, futureByHorizon) {
  if (!decision || decision.setup_status !== 'CONFIRMED' || !candidate ||
      typeof decision.setup_id !== 'string' || !decision.setup_id) return null;
  assert(candidate.setup_id === decision.setup_id, 'EVENT_SETUP_ID_MISMATCH');
  assert(Number.isSafeInteger(decision.available_at_ms) && decision.available_at_ms <= asOf,
    'EVENT_LOOKAHEAD:' + decision.setup_id);
  const evidence = candidate.evidence && typeof candidate.evidence === 'object' ? candidate.evidence : {};
  const lifecycleId = typeof evidence.lifecycle_id === 'string' && evidence.lifecycle_id
    ? evidence.lifecycle_id : decision.setup_id;
  const outcomes = {};
  for (const horizon of HORIZONS) {
    outcomes[horizon] = directionalForwardReturn(
      decision.direction, end.close, futureByHorizon[horizon], atr
    );
  }
  return {
    setup_id: decision.setup_id,
    lifecycle_id: lifecycleId,
    identity_source: lifecycleId === decision.setup_id ? 'SETUP_ID_FALLBACK' : 'B7_LIFECYCLE_ID',
    breakout_event_id: evidence.breakout_event_id || null,
    setup_type: decision.setup_type || candidate.setup_type || 'UNKNOWN',
    direction: decision.direction,
    shadow_state: decision.shadow_state,
    regime_alignment: decision.regime_alignment,
    impulse_alignment: decision.impulse_alignment,
    zone_state: decision.zone_context && decision.zone_context.state || 'UNKNOWN',
    retest_assessment: decision.breakout_context && decision.breakout_context.retest_assessment || 'UNKNOWN',
    reason_signature: Array.isArray(decision.reason_codes) && decision.reason_codes.length
      ? decision.reason_codes.slice().sort().join('|') : 'NO_REASON',
    reason_codes: Array.isArray(decision.reason_codes) ? decision.reason_codes.slice() : [],
    available_at_ms: decision.available_at_ms,
    signal_bar_index: endIndex,
    signal_open_time_ms: end.open_time_ms,
    signal_analysis_as_of_ms: asOf,
    signal_close: end.close,
    atr,
    outcomes
  };
}
function selectNonOverlappingEvents(events, horizon) {
  const sorted = events.filter(event => Number.isSafeInteger(event.signal_bar_index) &&
    Number.isFinite(event.outcomes && event.outcomes[horizon]))
    .slice().sort((a,b) => a.signal_bar_index-b.signal_bar_index ||
      String(a.lifecycle_id).localeCompare(String(b.lifecycle_id)));
  const selected = [];
  let lastSelectedIndex = -Infinity;
  for (const event of sorted) {
    if (event.signal_bar_index <= lastSelectedIndex + horizon) continue;
    selected.push(event);
    lastSelectedIndex = event.signal_bar_index;
  }
  return selected;
}
function summarizeEventRecords(events) {
  const groups = {
    shadow_state: {}, regime_alignment: {}, impulse_alignment: {},
    setup_type: {}, direction: {}, reason_signature: {}
  };
  for (const event of events) {
    for (const horizon of HORIZONS) {
      addOutcome(groups, 'shadow_state', event.shadow_state, horizon, event.outcomes[horizon]);
      addOutcome(groups, 'regime_alignment', event.regime_alignment, horizon, event.outcomes[horizon]);
      addOutcome(groups, 'impulse_alignment', event.impulse_alignment, horizon, event.outcomes[horizon]);
      addOutcome(groups, 'setup_type', event.setup_type, horizon, event.outcomes[horizon]);
      addOutcome(groups, 'direction', event.direction, horizon, event.outcomes[horizon]);
      addOutcome(groups, 'reason_signature', event.reason_signature, horizon, event.outcomes[horizon]);
    }
  }
  const nonOverlapping = {};
  for (const horizon of HORIZONS) nonOverlapping[horizon] = selectNonOverlappingEvents(events, horizon).length;
  return {
    event_count: events.length,
    shadow_states: countBy(events, 'shadow_state'),
    setup_types: countBy(events, 'setup_type'),
    directions: countBy(events, 'direction'),
    forward_outcomes_by_shadow_state: summarizeOutcomeGroups(groups.shadow_state),
    forward_outcomes_by_regime_alignment: summarizeOutcomeGroups(groups.regime_alignment),
    forward_outcomes_by_impulse_alignment: summarizeOutcomeGroups(groups.impulse_alignment),
    forward_outcomes_by_setup_type: summarizeOutcomeGroups(groups.setup_type),
    forward_outcomes_by_direction: summarizeOutcomeGroups(groups.direction),
    forward_outcomes_by_reason_signature: summarizeOutcomeGroups(groups.reason_signature),
    non_overlapping_event_count_by_horizon: nonOverlapping,
    forward_return_samples: groups
  };
}
function createAccumulator(policy) {
  return {
    policy: { ...policy }, candidate_count: 0, confirmed_count: 0, pending_count: 0,
    shadow_states: {}, zone_states: {}, retest_assessments: {},
    regime_alignments: {}, impulse_alignments: {}, alignment_pairs: {}, setup_types: {}, directions: {}, reason_codes: {},
    by_zone_state: {}, by_shadow_state: {}, by_regime_alignment: {},
    by_impulse_alignment: {}, by_alignment_pair: {}, by_retest_assessment: {},
    candidate_states: {},
    first_confirmed_by_setup_id: new Map(),
    first_confirmed_by_lifecycle_id: new Map(),
    ambiguous_lifecycle_ids: new Set()
  };
}
function addOutcome(acc, group, key, horizon, value) {
  if (!Number.isFinite(value)) return;
  acc[group][key] ||= {};
  acc[group][key][horizon] ||= [];
  acc[group][key][horizon].push(value);
}
function summarizeOutcomeGroups(groups) {
  const out = {};
  for (const [key, horizons] of Object.entries(groups)) {
    out[key] = {};
    for (const [horizon, values] of Object.entries(horizons)) {
      out[key][horizon] = {
        n: values.length, median_directional_return_atr: median(values),
        positive_rate: values.length ? Number((values.filter(x=>x>0).length/values.length).toFixed(4)) : null
      };
    }
  }
  return out;
}
function finishAccumulator(acc) {
  return {
    policy: acc.policy, candidate_count: acc.candidate_count,
    confirmed_count: acc.confirmed_count, pending_count: acc.pending_count,
    shadow_states: acc.shadow_states, zone_states: acc.zone_states,
    retest_assessments: acc.retest_assessments,
    regime_alignments: acc.regime_alignments, impulse_alignments: acc.impulse_alignments,
    alignment_pairs: acc.alignment_pairs, setup_types: acc.setup_types, directions: acc.directions,
    reason_codes: acc.reason_codes,
    forward_outcomes_by_zone_state: summarizeOutcomeGroups(acc.by_zone_state),
    forward_outcomes_by_shadow_state: summarizeOutcomeGroups(acc.by_shadow_state),
    forward_outcomes_by_regime_alignment: summarizeOutcomeGroups(acc.by_regime_alignment),
    forward_outcomes_by_impulse_alignment: summarizeOutcomeGroups(acc.by_impulse_alignment),
    forward_outcomes_by_alignment_pair: summarizeOutcomeGroups(acc.by_alignment_pair),
    forward_outcomes_by_retest_assessment: summarizeOutcomeGroups(acc.by_retest_assessment),
    forward_return_samples: {
      zone_state: acc.by_zone_state, shadow_state: acc.by_shadow_state,
      regime_alignment: acc.by_regime_alignment, impulse_alignment: acc.by_impulse_alignment,
      alignment_pair: acc.by_alignment_pair, retest_assessment: acc.by_retest_assessment
    },
    candidate_states: acc.candidate_states,
    event_level: {
      unique_setup_event_count: acc.first_confirmed_by_setup_id.size,
      unique_lifecycle_episode_count: acc.first_confirmed_by_lifecycle_id.size,
      ambiguous_lifecycle_episode_count: acc.ambiguous_lifecycle_ids.size,
      by_setup_id: summarizeEventRecords(Array.from(acc.first_confirmed_by_setup_id.values())),
      by_lifecycle_episode: summarizeEventRecords(Array.from(acc.first_confirmed_by_lifecycle_id.values()))
    }
  };
}
function updateCount(target,key) { target[key]=(target[key]||0)+1; }

async function replaySeries(symbol,timeframe,file) {
  const loaded=await loadRows(file,timeframe);
  const rows=loaded.rows;
  const indices=sampleEndIndices(rows.length,timeframe);
  const accumulators=Object.fromEntries(POLICIES.map(p=>[p.id,createAccumulator(p)]));
  const baselineTransitions={};
  let validSnapshots=0, confirmedSetups=0, pendingSetups=0;
  for (const endIndex of indices) {
    const slice=rows.slice(endIndex-WINDOW_BARS+1,endIndex+1);
    const end=slice[slice.length-1];
    const asOf=end.close_time_ms+LAG;
    const snapshotId=['shadow-replay',symbol,timeframe,end.open_time_ms].join(':');
    const structure=runStructure(slice,symbol,timeframe,asOf,snapshotId,2,
      DENSE_MODE?'binance-um-archive':'bybit-v5-rest-archive',
      DENSE_MODE?'binance':'bybit');
    const zones=runZones(structure,symbol,timeframe);
    const setups=runSetups(structure,zones);
    const context=runAnalyticalContext(structure,zones,WINDOW_BARS);
    assert(context.regime.status==='VALID','REGIME_INVALID:'+snapshotId);
    assert(context.zoneContext.status==='VALID','ZONE_CONTEXT_INVALID:'+snapshotId);
    assert(context.breakoutQuality.status==='VALID','BREAKOUT_QUALITY_INVALID:'+snapshotId);
    assert(context.impulse.status==='VALID','IMPULSE_INVALID:'+snapshotId);
    assert(context.zoneContext.zones.every(z=>z.available_at_ms<=asOf),'ZONE_LOOKAHEAD:'+snapshotId);
    assert(context.breakoutQuality.breakouts.every(x=>x.breakout_candle_close_time_ms<=asOf-LAG),'BREAKOUT_LOOKAHEAD:'+snapshotId);
    assert(context.impulse.event.window_end_close_time_ms<=asOf-LAG,'IMPULSE_LOOKAHEAD:'+snapshotId);
    assert(setups.setup_candidates.every(x=>x.available_at_ms<=asOf),'B7_LOOKAHEAD:'+snapshotId);
    const input={
      snapshot_id:snapshotId,symbol,timeframe,analysis_as_of_ms:asOf,
      setups,regime:context.regime,impulse:context.impulse,
      breakout_quality:context.breakoutQuality,zone_context:context.zoneContext
    };
    const baseline=analyzeShadow(input);
    assert(baseline.status==='VALID','SHADOW_INVALID:'+snapshotId);
    assert(JSON.stringify(baseline)===JSON.stringify(analyzeShadow(input)),'SHADOW_NONDETERMINISTIC:'+snapshotId);
    validSnapshots++;
    const futureByHorizon={};
    for(const horizon of HORIZONS){
      const future=rows[endIndex+horizon];
      futureByHorizon[horizon]=future ? future.close : null;
    }
    const byPolicy={};
    for(const policy of POLICIES){
      const result=policy.id==='baseline_035_075'?baseline:analyzeShadow(input,policy);
      assert(result.status==='VALID','SHADOW_POLICY_BLOCKED:'+policy.id+':'+snapshotId);
      const acc=accumulators[policy.id];
      const candidatesById = new Map(setups.setup_candidates.map(candidate => [candidate.setup_id, candidate]));
      const confirmedByLifecycleAtSnapshot = new Map();
      for (const decision of result.decisions) {
        if (decision.setup_status !== 'CONFIRMED') continue;
        const candidate = candidatesById.get(decision.setup_id);
        assert(candidate, 'SHADOW_SETUP_CANDIDATE_MISSING:' + snapshotId + ':' + decision.setup_id);
        const event = buildEventRecord(decision, candidate, endIndex, end, asOf,
          context.zoneContext.atr, futureByHorizon);
        if (!acc.first_confirmed_by_setup_id.has(event.setup_id)) {
          acc.first_confirmed_by_setup_id.set(event.setup_id, event);
        }
        const lifecycleId = event.lifecycle_id;
        if (!confirmedByLifecycleAtSnapshot.has(lifecycleId)) confirmedByLifecycleAtSnapshot.set(lifecycleId, []);
        confirmedByLifecycleAtSnapshot.get(lifecycleId).push(event);
      }
      for (const [lifecycleId, events] of confirmedByLifecycleAtSnapshot.entries()) {
        if (acc.first_confirmed_by_lifecycle_id.has(lifecycleId) || acc.ambiguous_lifecycle_ids.has(lifecycleId)) continue;
        const directions = new Set(events.map(event => event.direction));
        if (directions.size > 1) {
          acc.ambiguous_lifecycle_ids.add(lifecycleId);
          continue;
        }
        const first = events.slice().sort((a,b) =>
          a.available_at_ms-b.available_at_ms || a.setup_id.localeCompare(b.setup_id))[0];
        first.setup_ids = events.map(event => event.setup_id).sort();
        first.setup_types = Array.from(new Set(events.map(event => event.setup_type))).sort();
        first.hypothesis_count = events.length;
        acc.first_confirmed_by_lifecycle_id.set(lifecycleId, first);
      }
      for(const decision of result.decisions){
        acc.candidate_count++;
        updateCount(acc.shadow_states,decision.shadow_state);
        updateCount(acc.zone_states,decision.zone_context.state);
        updateCount(acc.retest_assessments,decision.breakout_context.retest_assessment);
        updateCount(acc.regime_alignments,decision.regime_alignment);
        updateCount(acc.impulse_alignments,decision.impulse_alignment);
        updateCount(acc.alignment_pairs,decision.regime_alignment+' / '+decision.impulse_alignment);
        updateCount(acc.setup_types,decision.setup_type);
        updateCount(acc.directions,decision.direction);
        for(const reason of decision.reason_codes) updateCount(acc.reason_codes,reason);
        const key=decision.setup_id;
        const fullKey=snapshotId+'|'+key;
        acc.candidate_states[fullKey]=decision.shadow_state;
        if(decision.setup_status==='CONFIRMED'){
          acc.confirmed_count++;
          if(policy.id==='baseline_035_075') confirmedSetups++;
          for(const horizon of HORIZONS){
            const ret=directionalForwardReturn(decision.direction,end.close,futureByHorizon[horizon],context.zoneContext.atr);
            const pair=decision.regime_alignment+' / '+decision.impulse_alignment;
            addOutcome(acc,'by_zone_state',decision.zone_context.state,horizon,ret);
            addOutcome(acc,'by_shadow_state',decision.shadow_state,horizon,ret);
            addOutcome(acc,'by_regime_alignment',decision.regime_alignment,horizon,ret);
            addOutcome(acc,'by_impulse_alignment',decision.impulse_alignment,horizon,ret);
            addOutcome(acc,'by_alignment_pair',pair,horizon,ret);
            addOutcome(acc,'by_retest_assessment',decision.breakout_context.retest_assessment||'UNKNOWN',horizon,ret);
          }
        } else if(decision.setup_status==='PENDING'){
          acc.pending_count++;
          if(policy.id==='baseline_035_075') pendingSetups++;
        }
      }
      byPolicy[policy.id]=result;
    }
    const baseDecisions=new Map(baseline.decisions.map(d=>[d.setup_id,d.shadow_state]));
    for(const policy of POLICIES){
      if(policy.id==='baseline_035_075')continue;
      for(const d of byPolicy[policy.id].decisions){
        const from=baseDecisions.get(d.setup_id)||'NOT_PRESENT';
        const to=d.shadow_state;
        const key=from+' -> '+to;
        updateCount(baselineTransitions[policy.id] ||= {},key);
      }
    }
  }
  const summaries=Object.fromEntries(POLICIES.map(p=>[p.id,finishAccumulator(accumulators[p.id])]));
  for(const policy of POLICIES){
    const states=summaries[policy.id].candidate_states;
    delete summaries[policy.id].candidate_states;
    summaries[policy.id].baseline_state_transitions=baselineTransitions[policy.id]||{};
    summaries[policy.id].candidate_state_keys=Object.keys(states).length;
  }
  return {
    symbol,timeframe,dataset_integrity:loaded.integrity,
    method:{provider_id:DENSE_MODE?'binance-um-archive':'bybit-v5-rest-archive',
      venue:DENSE_MODE?'binance':'bybit',
      lookback_bars:WINDOW_BARS,stride_bars:STRIDE_BARS[timeframe],sampling_mode:DENSE_MODE?'every_closed_candle':'approximately_14_calendar_days',approximate_calendar_stride_days:DENSE_MODE?null:14,
      sampled_snapshots:validSnapshots,cutoff_rule:'only closed candles at or before analysis_as_of; fixed 500ms research lag',
      outcome_rule:'future close returns are measured only after cutoff, normalized by pre-cutoff ATR; no trade simulation',
      shadow_engine_version:ShadowDecisionEngine.ENGINE_VERSION,
      shadow_policy_version:ShadowDecisionEngine.POLICY_VERSION,
      event_identity_rule:'first confirmed observation per stable B7 setup_id and per B7 lifecycle_id; later appearances are not recounted',
      event_identity_scope:'deduplicated within each symbol/timeframe series; not asserted globally across symbols or timeframes',
      episode_rule:'lifecycle episodes with conflicting simultaneous directions are excluded from lifecycle-first outcome metrics',
      non_overlap_rule:'greedy chronological selection with no shared horizon window; descriptive only, no bootstrap confidence interval'},
    confirmed_setup_appearances:confirmedSetups,pending_setup_appearances:pendingSetups,
    policies:summaries
  };
}

async function main(){
  const output={
    report_version:DENSE_MODE?'shadow-context-dense-event-replay-v3':'shadow-context-historical-replay-v1',
    generated_at:new Date().toISOString(),
    dataset:DENSE_MODE?{source:'Binance official public USD-M futures archive',base_url:'https://data.binance.vision/data/futures/um',checksum:'SHA-256 per ZIP archive',venue:'Binance USDⓈ-M perpetual futures',metadata_file:require('node:path').join(process.env.SHADOW_REPLAY_DATA_DIR||'shadow_recent_data','metadata.json')}:{repository:'mestoness/btc-eth-candles-history',commit:'9ca04178df06ce649f00779a49e11094fe5b1c70',
      venue:'Bybit USDT-M perpetual archive',coverage_end:'2025-12-05'},
    scope:DENSE_MODE?'Research-only dense causal replay of recent Binance USD-M perpetual futures candles, with per-appearance and first-confirmed lifecycle-deduplicated outcomes. Not a strategy backtest.':'Research-only causal prefix replay of Shadow Decision Engine with zone-distance threshold sensitivity. Not a strategy backtest.',
    policies:POLICIES, horizons_bars:HORIZONS, series:{},
    limitations:[
      ...(DENSE_MODE?['Recent data is fetched from the official Binance USD-M public archive at workflow runtime; each ZIP is SHA-256 verified and exact retrieval windows are recorded in the metadata artifact.']:['Historical archive ends 2025-12-05 and contains no 2026 data.']),
      'B1 quality is a synthetic VALID wrapper after structural CSV integrity checks; the live B1 validator and historical provider timestamps are not replayed.',
      'Candle finality uses a fixed 500ms time-derived research lag.',
      DENSE_MODE?'Every available closed candle in the recent replay window is sampled after a 260-bar warmup; the finite recent window is not a multi-year regime study.':'Snapshots are sampled approximately every 14 calendar days; short-lived setups between snapshots may be missed.',
      'Per-snapshot setup appearances overlap and are not independent observations; lifecycle-first event deduplication reduces repeated appearances but does not make all remaining events statistically independent.',
      'Event identity is deduplicated within each symbol/timeframe series using B7 lifecycle_id with setup_id fallback; no cross-symbol or cross-timeframe identity guarantee is claimed.',
      'The greedy non-overlap horizon counts are descriptive only; no block bootstrap, confidence interval or statistical significance test is computed.',
      'Future candles are used only for retrospective outcome labels and never for setup or context construction.',
      'Directional close returns are descriptive, not trade PnL. No entries, exits, fees, funding, slippage, expectancy, drawdown or position sizing are modeled.',
      'Thresholds are sensitivity variants, not optimized or approved production parameters.',
      'B7 setup candidate generation and upstream policy versions are frozen to this replay helper; no live-provider quality behavior is tested.'
    ]
  };
  for(const symbol of Object.keys(FILES)){
    output.series[symbol]={};
    for(const timeframe of ['1h','4h','1d']){
      output.series[symbol][timeframe]=await replaySeries(symbol,timeframe,FILES[symbol][timeframe]);
    }
  }
  const all=Object.values(output.series).flatMap(x=>Object.values(x));
  const aggregateOutcomes={};
  for(const policy of POLICIES){
    const merged={};
    for(const series of all){
      const samples=series.policies[policy.id].forward_return_samples;
      for(const [dimension,groups] of Object.entries(samples)){
        merged[dimension] ||= {};
        for(const [groupKey,horizons] of Object.entries(groups)){
          merged[dimension][groupKey] ||= {};
          for(const [horizon,values] of Object.entries(horizons)){
            merged[dimension][groupKey][horizon] ||= [];
            merged[dimension][groupKey][horizon].push(...values);
          }
        }
      }
    }
    aggregateOutcomes[policy.id]={};
    for(const [dimension,groups] of Object.entries(merged)){
      aggregateOutcomes[policy.id][dimension]=summarizeOutcomeGroups(groups);
    }
  }
  const eventLevelByPolicy = {};
  for (const policy of POLICIES) {
    const merged = {
      by_setup_id: { event_count: 0, shadow_states: {}, setup_types: {}, directions: {}, non_overlapping_event_count_by_horizon: { 5: 0, 10: 0, 20: 0 }, forward_return_samples: { shadow_state: {}, regime_alignment: {}, impulse_alignment: {}, setup_type: {}, direction: {}, reason_signature: {} } },
      by_lifecycle_episode: { event_count: 0, shadow_states: {}, setup_types: {}, directions: {}, non_overlapping_event_count_by_horizon: { 5: 0, 10: 0, 20: 0 }, forward_return_samples: { shadow_state: {}, regime_alignment: {}, impulse_alignment: {}, setup_type: {}, direction: {}, reason_signature: {} } },
      unique_setup_event_count: 0,
      unique_lifecycle_episode_count: 0,
      ambiguous_lifecycle_episode_count: 0
    };
    for (const series of all) {
      const eventLevel = series.policies[policy.id].event_level;
      merged.unique_setup_event_count += eventLevel.unique_setup_event_count;
      merged.unique_lifecycle_episode_count += eventLevel.unique_lifecycle_episode_count;
      merged.ambiguous_lifecycle_episode_count += eventLevel.ambiguous_lifecycle_episode_count;
      for (const type of ['by_setup_id', 'by_lifecycle_episode']) {
        const source = eventLevel[type];
        const target = merged[type];
        target.event_count += source.event_count;
        for (const field of ['shadow_states', 'setup_types', 'directions']) {
          for (const [key, value] of Object.entries(source[field])) target[field][key] = (target[field][key] || 0) + value;
        }
        for (const horizon of HORIZONS) {
          target.non_overlapping_event_count_by_horizon[horizon] += source.non_overlapping_event_count_by_horizon[horizon];
        }
        for (const [dimension, groups] of Object.entries(source.forward_return_samples)) {
          for (const [groupKey, horizons] of Object.entries(groups)) {
            target.forward_return_samples[dimension][groupKey] ||= {};
            for (const [horizon, values] of Object.entries(horizons)) {
              target.forward_return_samples[dimension][groupKey][horizon] ||= [];
              target.forward_return_samples[dimension][groupKey][horizon].push(...values);
            }
          }
        }
      }
    }
    for (const type of ['by_setup_id', 'by_lifecycle_episode']) {
      const target = merged[type];
      const samples = target.forward_return_samples;
      target.forward_outcomes_by_shadow_state = summarizeOutcomeGroups(samples.shadow_state);
      target.forward_outcomes_by_regime_alignment = summarizeOutcomeGroups(samples.regime_alignment);
      target.forward_outcomes_by_impulse_alignment = summarizeOutcomeGroups(samples.impulse_alignment);
      target.forward_outcomes_by_setup_type = summarizeOutcomeGroups(samples.setup_type);
      target.forward_outcomes_by_direction = summarizeOutcomeGroups(samples.direction);
      target.forward_outcomes_by_reason_signature = summarizeOutcomeGroups(samples.reason_signature);
      delete target.forward_return_samples;
    }
    eventLevelByPolicy[policy.id] = merged;
  }
  for(const series of all){
    for(const policy of POLICIES) {
      delete series.policies[policy.id].forward_return_samples;
      delete series.policies[policy.id].event_level.by_setup_id.forward_return_samples;
      delete series.policies[policy.id].event_level.by_lifecycle_episode.forward_return_samples;
    }
  }
  output.summary={
    series_count:all.length,
    sampled_snapshots:all.reduce((n,x)=>n+x.method.sampled_snapshots,0),
    baseline:all.reduce((acc,x)=>{
      const p=x.policies.baseline_035_075;
      acc.candidate_count+=p.candidate_count;acc.confirmed_count+=p.confirmed_count;acc.pending_count+=p.pending_count;
      for(const [k,v] of Object.entries(p.shadow_states))acc.shadow_states[k]=(acc.shadow_states[k]||0)+v;
      for(const [k,v] of Object.entries(p.zone_states))acc.zone_states[k]=(acc.zone_states[k]||0)+v;
      return acc;
    },{candidate_count:0,confirmed_count:0,pending_count:0,shadow_states:{},zone_states:{}}),
    threshold_variants:POLICIES.map(p=>({
      id:p.id,very_near_atr:p.zone_very_near_atr,near_atr:p.zone_near_atr,
      candidate_count:all.reduce((n,x)=>n+x.policies[p.id].candidate_count,0),
      shadow_states:all.reduce((acc,x)=>{for(const [k,v] of Object.entries(x.policies[p.id].shadow_states))acc[k]=(acc[k]||0)+v;return acc;},{})
    })),
    baseline_diagnostics:all.reduce((acc,x)=>{
      const p=x.policies.baseline_035_075;
      for(const key of ['regime_alignments','impulse_alignments','alignment_pairs','setup_types','directions','reason_codes']){
        for(const [k,v] of Object.entries(p[key])) acc[key][k]=(acc[key][k]||0)+v;
      }
      return acc;
    },{regime_alignments:{},impulse_alignments:{},alignment_pairs:{},setup_types:{},directions:{},reason_codes:{}}),
    forward_outcomes_by_policy:aggregateOutcomes,
    event_level_by_policy:eventLevelByPolicy
  };
  fs.writeFileSync(REPORT_PATH,JSON.stringify(output,null,2)+'\n');
  process.stdout.write(JSON.stringify(output.summary,null,2)+'\n');
}
if(require.main===module){main().catch(error=>{process.stderr.write((error&&error.stack)||String(error));process.exitCode=1;});}
module.exports={sampleEndIndices,median,directionalForwardReturn,buildEventRecord,selectNonOverlappingEvents,summarizeEventRecords,POLICIES,HORIZONS};

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { analyze: analyzeShadow } = require('../src/analysis/shadow-decision-engine.mjs').default;
const { analyze: analyzeEntry } = require('../src/analysis/entry-readiness-engine.mjs').default;
const { analyze: analyzeTechnicalVision } = require('../src/analysis/technical-vision-engine.mjs').default;
const { analyze: analyzeTrendlines } = require('../src/analysis/b2h-trendline-engine.mjs').default;
const {
  loadRows, runStructure, runZones, runSetups, runZoneContextWithPolicy, runAnalyticalContext,
  FILES, LAG
} = require('./shadow_context_replay_base.cjs');

const WINDOW_BARS = 260;
const HORIZONS = [5, 10, 20];
const ROLLING_LOOKBACKS = [20, 50, 100];
const FRESHNESS_THRESHOLDS = [20, 40, 60, 100, 150, 180];
const STEP_MS = { '1h': 3600000, '4h': 14400000, '1d': 86400000 };
const B2H_POLICY = {
  version: 'b2h-causal-lines-v1',
  b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0',
  b1_quality_policy_version: 'b1-quality-policy-2026-11-27-v1',
  b2a_engine_version: '2.0.0-b2a',
  b2a_policy_version: 'b2a-causal-swing-v1',
  b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  atr_period: 14,
  max_pivots_per_side: 16,
  min_anchor_separation_bars: 5,
  max_anchor_age_bars: 160,
  max_active_lines_per_side: 4,
  min_touch_episode_bars: 3,
  min_inter_anchor_touch_episodes: 1,
  max_line_lifetime_bars: 200,
  finality_safety_lag_ms: 500,
  max_slope_atr_per_bar: 0.1,
  touch_tolerance_atr: 0.35,
  break_buffer_atr: 0.25,
  near_line_atr: 0.75
};
const DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const REPORT_PATH = 'entry_readiness_historical_replay_report.json';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(5));
}
function directionalReturn(direction, start, future, atr) {
  if (!['LONG', 'SHORT'].includes(direction) ||
      ![start, future, atr].every(Number.isFinite) || atr <= 0) return null;
  return Number((((future - start) / atr) * (direction === 'LONG' ? 1 : -1)).toFixed(6));
}
function firstTouch(candles, startIndex, horizon, direction, invalidation, opposingBoundary, targetLabel = 'OPPOSING_ZONE_FIRST') {
  for (let offset = 1; offset <= horizon; offset++) {
    const candle = candles[startIndex + offset];
    if (!candle) return 'DATA_UNAVAILABLE';
    const invalidationTouched = direction === 'LONG'
      ? candle.low <= invalidation
      : candle.high >= invalidation;
    const opposingZoneTouched = direction === 'LONG'
      ? candle.high >= opposingBoundary
      : candle.low <= opposingBoundary;
    if (invalidationTouched && opposingZoneTouched) return 'AMBIGUOUS_SAME_CANDLE';
    if (invalidationTouched) return 'STRUCTURAL_INVALIDATION_FIRST';
    if (opposingZoneTouched) return targetLabel;
  }
  return 'NEITHER_WITHIN_HORIZON';
}
function findRollingExtreme(rows, endIndex, lookback, direction) {
  if (!['LONG', 'SHORT'].includes(direction) || endIndex - lookback < 0) return null;
  let selected = null;
  for (let i = endIndex - lookback; i < endIndex; i++) {
    const price = direction === 'LONG' ? rows[i].high : rows[i].low;
    if (!Number.isFinite(price)) continue;
    if (!selected || (direction === 'LONG' ? price > selected.price : price < selected.price)) {
      selected = { price, index: i, age_bars: endIndex - i };
    }
  }
  return selected;
}
function latestClosedIndex(rows, analysisAsOfMs) {
  let low = 0, high = rows.length - 1, best = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (rows[mid].close_time_ms + LAG <= analysisAsOfMs) { best = mid; low = mid + 1; }
    else high = mid - 1;
  }
  return best;
}
function nearestOpposingZone(zoneContext, direction, currentPrice) {
  if (!zoneContext || !Array.isArray(zoneContext.zones)) return null;
  const role = direction === 'LONG' ? 'RESISTANCE' : 'SUPPORT';
  const zones = zoneContext.zones.filter(zone => zone.role === role &&
    ['FRESH', 'AGING'].includes(zone.freshness_status) &&
    Number.isFinite(zone.lower_bound) && Number.isFinite(zone.upper_bound) &&
    (direction === 'LONG' ? zone.lower_bound > currentPrice : zone.upper_bound < currentPrice));
  zones.sort((a, b) => (direction === 'LONG'
    ? a.lower_bound - currentPrice - (b.lower_bound - currentPrice)
    : currentPrice - a.upper_bound - (currentPrice - b.upper_bound)));
  return zones[0] || null;
}
function increment(target, key) {
  const value = key || 'UNKNOWN';
  target[value] = (target[value] || 0) + 1;
}
function mergeCounts(target, source) {
  for (const [key, value] of Object.entries(source || {})) {
    target[key] = (target[key] || 0) + value;
  }
}
function summarizeValues(values) {
  return {
    n: values.length,
    median: median(values),
    min: values.length ? Number(Math.min(...values).toFixed(5)) : null,
    max: values.length ? Number(Math.max(...values).toFixed(5)) : null
  };
}
function summarizeOutcomes(groups) {
  const out = {};
  for (const [key, values] of Object.entries(groups)) {
    out[key] = summarizeValues(values);
  }
  return out;
}
function createFreshnessSensitivity() {
  return Object.fromEntries(FRESHNESS_THRESHOLDS.map(threshold => [String(threshold), {
    candidate_count: 0,
    selected_zone_count: 0,
    valid_target_count: 0,
    no_eligible_zone_count: 0,
    target_age_bars: [],
    target_distance_atr: [],
    structural_reward_risk: [],
    first_touch_outcomes: Object.fromEntries(HORIZONS.map(h => [h, {}]))
  }]));
}
function createTechnicalVisionAccumulator() {
  return {
    status_counts: {},
    decisions: {},
    decision_reasons: {},
    selected_setup_appearances: 0,
    missing_invalidation_count: 0,
    unique_setup_keys: new Set(),
    entry_readiness_status_counts: {},
    signal_examples: [],
    returns_by_horizon: Object.fromEntries(HORIZONS.map(h => [h, []])),
    positive_by_horizon: Object.fromEntries(HORIZONS.map(h => [h, 0])),
    unique_returns_by_horizon: Object.fromEntries(HORIZONS.map(h => [h, []])),
    unique_positive_by_horizon: Object.fromEntries(HORIZONS.map(h => [h, 0]))
  };
}
const GLOBAL_TECHNICAL_VISION = createTechnicalVisionAccumulator();

function recordTechnicalVision(acc, result, rows, endIndex, atr, entryAssessments) {
  increment(acc.status_counts, result && result.status);
  if (!result || result.status !== 'VALID') {
    const reasons = result && result.admission && Array.isArray(result.admission.reasons)
      ? result.admission.reasons.map(x => x.code).join('|') : 'TECHNICAL_VISION_BLOCKED';
    increment(acc.decision_reasons, reasons);
    return;
  }
  increment(acc.decisions, result.vision_decision);
  increment(acc.decision_reasons, result.decision_reason);
  if (!['LONG', 'SHORT'].includes(result.vision_decision)) return;
  acc.selected_setup_appearances++;
  if (!result.selected_setup_id || !result.invalidation ||
      !Number.isFinite(result.invalidation.level)) acc.missing_invalidation_count++;
  const setupScopeKey = result.selected_setup_id
    ? [result.symbol, result.timeframe, result.selected_setup_id].join('|') : null;
  const isFirstSetupAppearance = !!setupScopeKey && !acc.unique_setup_keys.has(setupScopeKey);
  if (setupScopeKey) acc.unique_setup_keys.add(setupScopeKey);
  const assessment = (entryAssessments || []).find(x => x.setup_id === result.selected_setup_id);
  increment(acc.entry_readiness_status_counts, assessment ? assessment.status : 'NO_MATCHING_ENTRY_ASSESSMENT');
  const example = {
    snapshot_id: result.snapshot_id, symbol: result.symbol, timeframe: result.timeframe,
    analysis_as_of_ms: result.analysis_as_of_ms, direction: result.vision_decision,
    setup_id: result.selected_setup_id,
    invalidation: result.invalidation ? result.invalidation.level : null,
    scores: result.scores, entry_readiness_status: assessment ? assessment.status : 'NO_MATCH',
    is_first_setup_appearance: isFirstSetupAppearance,
    forward_returns_atr: {}
  };
  for (const horizon of HORIZONS) {
    const future = rows[endIndex + horizon];
    if (!future) continue;
    const value = directionalReturn(result.vision_decision, rows[endIndex].close, future.close, atr);
    if (!Number.isFinite(value)) continue;
    acc.returns_by_horizon[horizon].push(value);
    if (value > 0) acc.positive_by_horizon[horizon]++;
    if (isFirstSetupAppearance) {
      acc.unique_returns_by_horizon[horizon].push(value);
      if (value > 0) acc.unique_positive_by_horizon[horizon]++;
    }
    example.forward_returns_atr[horizon] = value;
  }
  if (acc.signal_examples.length < 50) acc.signal_examples.push(example);
}

function summarizeTechnicalVision(acc) {
  return {
    status_counts: acc.status_counts,
    decisions: acc.decisions,
    decision_reasons: acc.decision_reasons,
    selected_setup_appearances: acc.selected_setup_appearances,
    missing_invalidation_count: acc.missing_invalidation_count,
    unique_setup_keys_count: acc.unique_setup_keys.size,
    unique_setup_keys: Array.from(acc.unique_setup_keys).slice(0, 50),
    entry_readiness_status_counts: acc.entry_readiness_status_counts,
    signal_examples: acc.signal_examples,
    outcomes_by_horizon: Object.fromEntries(HORIZONS.map(h => {
      const values = acc.returns_by_horizon[h];
      return [h, {
        n: values.length,
        median_directional_return_atr: median(values),
        positive_rate: values.length ? Number((acc.positive_by_horizon[h] / values.length).toFixed(4)) : null
      }];
    })),
    unique_setup_outcomes_by_horizon: Object.fromEntries(HORIZONS.map(h => {
      const values = acc.unique_returns_by_horizon[h];
      return [h, {
        n: values.length,
        median_directional_return_atr: median(values),
        positive_rate: values.length ? Number((acc.unique_positive_by_horizon[h] / values.length).toFixed(4)) : null
      }];
    }))
  };
}

function createSummary() {
  return {
    technical_vision: createTechnicalVisionAccumulator(),
    b2h_evaluated_snapshots: 0,
    b2h_selected_line_count: 0,
    snapshots: 0,
    candidate_appearances: 0,
    statuses: {},
    shadow_states: {},
    reason_codes: {},
    aligned_wait_reasons: {},
    aligned_zone_availability: {},
    aligned_zone_diagnostics: {},
    aligned_zone_pipeline: {},
    freshness_sensitivity: createFreshnessSensitivity(),
    freshness_sensitivity_exclusions: {},
    aligned_nearest_stale_opposing_zone_age_bars: [],
    aligned_nearest_stale_opposing_zone_distance_atr: [],
    aligned_directions: {},
    aligned_selected_zone_availability: {},
    aligned_nearest_opposing_distance_atr: [],
    aligned_pivot_availability: {},
    aligned_nearest_pivot_distance_atr: [],
    aligned_nearest_pivot_age_bars: [],
    aligned_pivot_forward_eligibility: {},
    aligned_pivot_reference_count: 0,
    aligned_pivot_reference_structural_rr: [],
    higher_timeframe_zone_diagnostics: {},
    rolling_extreme_diagnostics: Object.fromEntries(ROLLING_LOOKBACKS.map(n => [n, {
      aligned_candidate_appearances: 0, no_history: 0, no_positive_room: 0,
      already_touched_signal_candle: 0, no_structural_risk: 0, eligible_count: 0,
      age_bars: [], room_distance_atr: [], structural_reward_risk: [],
      forward_returns_atr: Object.fromEntries(HORIZONS.map(h => [h, []])),
      first_touch_outcomes: Object.fromEntries(HORIZONS.map(h => [h, {}]))
    }])) ,
    aligned_pivot_reference_forward_returns: Object.fromEntries(HORIZONS.map(h => [h, []])),
    aligned_pivot_first_touch_outcomes: Object.fromEntries(HORIZONS.map(h => [h, {}])),
    setup_types: {},
    directions: {},
    structural_reward_risk_samples: [],
    confirmation_age_bars: [],
    confirmation_extension_atr: [],
    forward_close_returns_atr: Object.fromEntries(HORIZONS.map(h => [h, []])),
    first_touch_outcomes: Object.fromEntries(HORIZONS.map(h => [h, {}])),
    manual_review_count: 0,
    manual_review_by_direction: {},
    manual_review_by_setup_type: {},
    manual_review_by_reward_risk_band: {},
    manual_review_forward_returns: Object.fromEntries(HORIZONS.map(h => [h, []]))
  };
}
function recordHigherTimeframeZone(summary, timeframe, assessment, zoneContext, atr, meta, rows, endIndex) {
  if (!summary.higher_timeframe_zone_diagnostics[timeframe]) {
    summary.higher_timeframe_zone_diagnostics[timeframe] = {
      aligned_candidate_appearances: 0,
      opposing_zone_available: 0,
      no_non_stale_opposing_zone: 0,
      freshness_counts: {},
      inactive_due_to_distance_count: 0,
      room_distance_atr: [],
      structural_reward_risk: [],
      first_touch_outcomes: Object.fromEntries(HORIZONS.map(h => [h, {}])),
      examples: []
    };
  }
  const diag = summary.higher_timeframe_zone_diagnostics[timeframe];
  diag.aligned_candidate_appearances++;
  const zone = nearestOpposingZone(zoneContext, assessment.direction, assessment.current_close);
  if (!zone) {
    diag.no_non_stale_opposing_zone++;
    return;
  }
  diag.opposing_zone_available++;
  increment(diag.freshness_counts, zone.freshness_status);
  if (zone.is_active === false) diag.inactive_due_to_distance_count++;
  const roomDistance = assessment.direction === 'LONG'
    ? zone.lower_bound - assessment.current_close
    : assessment.current_close - zone.upper_bound;
  if (Number.isFinite(atr) && atr > 0 && roomDistance > 0) {
    diag.room_distance_atr.push(roomDistance / atr);
  }
  if (Number.isFinite(assessment.risk_distance_price) && assessment.risk_distance_price > 0 &&
      roomDistance > 0) {
    const ratio = roomDistance / assessment.risk_distance_price;
    diag.structural_reward_risk.push(ratio);
    const firstTouchResults = {};
    for (const horizon of HORIZONS) {
      const outcome = firstTouch(rows, endIndex, horizon, assessment.direction,
        assessment.structural_invalidation_level,
        assessment.direction === 'LONG' ? zone.lower_bound : zone.upper_bound);
      increment(diag.first_touch_outcomes[horizon], outcome);
      firstTouchResults[horizon] = outcome;
    }
    diag.examples.push({
      snapshot_id: meta.snapshot_id,
      analysis_as_of_ms: meta.analysis_as_of_ms,
      setup_id: assessment.setup_id,
      direction: assessment.direction,
      current_close: assessment.current_close,
      source_timeframe: timeframe,
      zone_id: zone.zone_id,
      zone_role: zone.role,
      zone_freshness: zone.freshness_status,
      zone_age_bars: zone.age_bars,
      zone_is_active_on_source_timeframe: zone.is_active,
      zone_bounds: { lower: zone.lower_bound, upper: zone.upper_bound },
      room_distance_price: Number(roomDistance.toFixed(8)),
      room_distance_atr: Number((roomDistance / atr).toFixed(5)),
      structural_invalidation_level: assessment.structural_invalidation_level,
      risk_distance_price: assessment.risk_distance_price,
      structural_reward_risk: Number(ratio.toFixed(5)),
      first_touch_outcomes: firstTouchResults
    });
  }
}
function recordRollingExtreme(summary, assessment, rows, endIndex, atr) {
  for (const lookback of ROLLING_LOOKBACKS) {
    const diag = summary.rolling_extreme_diagnostics[lookback];
    diag.aligned_candidate_appearances++;
    const extreme = findRollingExtreme(rows, endIndex, lookback, assessment.direction);
    if (!extreme) { diag.no_history++; continue; }
    const current = rows[endIndex];
    const roomDistance = assessment.direction === 'LONG'
      ? extreme.price - current.close : current.close - extreme.price;
    if (!(roomDistance > 0)) { diag.no_positive_room++; continue; }
    const alreadyTouched = assessment.direction === 'LONG'
      ? current.high >= extreme.price : current.low <= extreme.price;
    if (alreadyTouched) { diag.already_touched_signal_candle++; continue; }
    const riskDistance = assessment.risk_distance_price;
    if (!(Number.isFinite(riskDistance) && riskDistance > 0)) {
      diag.no_structural_risk++;
      continue;
    }
    diag.eligible_count++;
    diag.age_bars.push(extreme.age_bars);
    diag.room_distance_atr.push(roomDistance / atr);
    diag.structural_reward_risk.push(roomDistance / riskDistance);
    for (const horizon of HORIZONS) {
      const future = rows[endIndex + horizon];
      const ret = directionalReturn(assessment.direction, current.close, future && future.close, atr);
      if (Number.isFinite(ret)) diag.forward_returns_atr[horizon].push(ret);
      increment(diag.first_touch_outcomes[horizon],
        firstTouch(rows, endIndex, horizon, assessment.direction,
          assessment.structural_invalidation_level, extreme.price, 'ROLLING_EXTREME_FIRST'));
    }
  }
}
function recordAssessment(summary, assessment, rows, endIndex, atr, zoneContext, b2a, step) {
  summary.candidate_appearances++;
  increment(summary.statuses, assessment.status);
  increment(summary.shadow_states, assessment.shadow_state);
  increment(summary.setup_types, assessment.setup_type);
  increment(summary.directions, assessment.direction);
  for (const reason of assessment.reason_codes || []) {
    increment(summary.reason_codes, reason);
    if (assessment.shadow_state === 'ALIGNED' && assessment.status === 'WAIT') {
      increment(summary.aligned_wait_reasons, reason);
    }
  }
  if (assessment.shadow_state === 'ALIGNED') {
    recordRollingExtreme(summary, assessment, rows, endIndex, atr);
    const role = assessment.direction === 'LONG' ? 'RESISTANCE' : 'SUPPORT';
    const price = assessment.current_close;
    increment(summary.aligned_directions, assessment.direction);
    const selected = zoneContext.active_zone_selection &&
      (assessment.direction === 'LONG' ? zoneContext.active_zone_selection.nearest_resistance
        : zoneContext.active_zone_selection.nearest_support);
    increment(summary.aligned_selected_zone_availability, selected ? 'SELECTED_OPPOSING_ZONE_PRESENT' : 'SELECTED_OPPOSING_ZONE_MISSING');
    const roleZones = (zoneContext.zones || []).filter(zone => zone.role === role);
    const sideZones = roleZones.filter(zone => role === 'RESISTANCE'
      ? zone.lower_bound >= price : zone.upper_bound <= price);
    const nonStaleZones = sideZones.filter(zone => zone.freshness_status !== 'STALE');
    const activeZones = nonStaleZones.filter(zone => zone.is_active === true);
    if (sideZones.length && !nonStaleZones.length) {
      const nearestStale = [...sideZones].sort((a, b) => a.distance_atr - b.distance_atr)[0];
      if (Number.isSafeInteger(nearestStale.age_bars)) summary.aligned_nearest_stale_opposing_zone_age_bars.push(nearestStale.age_bars);
      if (Number.isFinite(nearestStale.distance_atr)) summary.aligned_nearest_stale_opposing_zone_distance_atr.push(nearestStale.distance_atr);
    }
    const pipelineState = !roleZones.length ? 'NO_ZONE_FOR_OPPOSING_ROLE'
      : !sideZones.length ? 'NO_ZONE_ON_OPPOSING_SIDE'
      : !nonStaleZones.length ? 'OPPOSING_ZONES_ALL_STALE'
      : !activeZones.length ? 'OPPOSING_ZONES_OUTSIDE_ACTIVE_DISTANCE'
      : !selected ? 'ACTIVE_OPPOSING_ZONE_NOT_SELECTED'
      : 'ACTIVE_OPPOSING_ZONE_SELECTED';
    increment(summary.aligned_zone_pipeline, pipelineState);
    if (assessment.status === 'INVALIDATED') {
      increment(summary.freshness_sensitivity_exclusions, 'ALIGNED_INVALIDATED');
    } else if (assessment.status === 'WAIT' &&
        (assessment.reason_codes || []).includes('OPPOSING_ZONE_CONTEXT_UNAVAILABLE')) {
      const maxActiveDistance = zoneContext.active_zone_selection &&
        Number.isFinite(zoneContext.active_zone_selection.max_active_distance_atr)
        ? zoneContext.active_zone_selection.max_active_distance_atr : 5;
      for (const threshold of FRESHNESS_THRESHOLDS) {
        const sensitivity = summary.freshness_sensitivity[String(threshold)];
        sensitivity.candidate_count++;
        const eligible = sideZones.filter(zone =>
          Number.isFinite(zone.age_bars) && zone.age_bars <= threshold &&
          Number.isFinite(zone.distance_atr) && zone.distance_atr <= maxActiveDistance
        ).sort((a, b) => a.distance_atr - b.distance_atr ||
          (b.evidence && b.evidence.touch_count || 0) - (a.evidence && a.evidence.touch_count || 0));
        if (!eligible.length) {
          sensitivity.no_eligible_zone_count++;
          continue;
        }
        const targetZone = eligible[0];
        sensitivity.selected_zone_count++;
        const roomDistance = assessment.direction === 'LONG'
          ? targetZone.lower_bound - price : price - targetZone.upper_bound;
        if (Number.isSafeInteger(targetZone.age_bars)) sensitivity.target_age_bars.push(targetZone.age_bars);
        if (Number.isFinite(targetZone.distance_atr)) sensitivity.target_distance_atr.push(targetZone.distance_atr);
        if (!(roomDistance > 0) || !Number.isFinite(assessment.risk_distance_price) ||
            !(assessment.risk_distance_price > 0)) continue;
        sensitivity.valid_target_count++;
        sensitivity.structural_reward_risk.push(roomDistance / assessment.risk_distance_price);
        for (const horizon of HORIZONS) {
          const outcome = firstTouch(rows, endIndex, horizon, assessment.direction,
            assessment.structural_invalidation_level,
            assessment.direction === 'LONG' ? targetZone.lower_bound : targetZone.upper_bound);
          increment(sensitivity.first_touch_outcomes[horizon], outcome);
        }
      }
    } else {
      increment(summary.freshness_sensitivity_exclusions,
        'ALIGNED_NOT_ZONE_WAIT|' + (assessment.reason_codes || []).join('+'));
    }
    if (activeZones.length && !selected) {
      for (const zone of activeZones) {
        increment(summary.aligned_zone_pipeline, 'UNSELECTED_ACTIVE_ZONE|' +
          (Number.isFinite(zone.distance_atr) ? (zone.distance_atr <= 1 ? 'LE_1_ATR'
            : zone.distance_atr <= 3 ? '1_TO_3_ATR' : zone.distance_atr <= 5 ? '3_TO_5_ATR' : 'GT_5_ATR') : 'DISTANCE_UNKNOWN'));
      }
    }
    for (const zone of zoneContext.zones || []) {
      const key = [zone.role, zone.relative_position, zone.freshness_status,
        zone.is_active ? 'ACTIVE' : 'INACTIVE'].join('|');
      increment(summary.aligned_zone_diagnostics, key);
    }
    const candidates = (zoneContext.zones || []).filter(zone => zone.role === role &&
      zone.freshness_status !== 'STALE' && Number.isFinite(zone.distance_atr) &&
      (role === 'RESISTANCE' ? zone.lower_bound >= price : zone.upper_bound <= price));
    candidates.sort((a, b) => a.distance_atr - b.distance_atr);
    if (!candidates.length) increment(summary.aligned_zone_availability, 'NO_NON_STALE_OPPOSING_ZONE');
    else {
      const distance = candidates[0].distance_atr;
      summary.aligned_nearest_opposing_distance_atr.push(distance);
      increment(summary.aligned_zone_availability, distance <= 5 ? 'NON_STALE_ZONE_WITHIN_5_ATR'
        : distance <= 10 ? 'NON_STALE_ZONE_5_TO_10_ATR' : 'NON_STALE_ZONE_OVER_10_ATR');
    }
    const pivotType = assessment.direction === 'LONG' ? 'SWING_HIGH' : 'SWING_LOW';
    const current = rows[endIndex].close;
    const pivots = (b2a && Array.isArray(b2a.pivots) ? b2a.pivots : []).filter(p =>
      p.type === pivotType && Number.isFinite(p.price) && Number.isSafeInteger(p.available_at_ms) &&
      p.available_at_ms <= rows[endIndex].close_time_ms + LAG &&
      (pivotType === 'SWING_HIGH' ? p.price > current : p.price < current));
    pivots.sort((a, b) => Math.abs(a.price - current) - Math.abs(b.price - current));
    if (!pivots.length) increment(summary.aligned_pivot_availability, 'NO_CONFIRMED_OPPOSING_SWING');
    else {
      const pivot = pivots[0];
      const distanceAtr = Math.abs(pivot.price - current) / atr;
      const ageBars = Math.max(0, Math.floor((rows[endIndex].open_time_ms - pivot.source_time_ms) / step));
      summary.aligned_nearest_pivot_distance_atr.push(distanceAtr);
      summary.aligned_nearest_pivot_age_bars.push(ageBars);
      increment(summary.aligned_pivot_availability, 'CONFIRMED_OPPOSING_SWING_AVAILABLE');
      const currentCandle = rows[endIndex];
      const alreadyTouched = assessment.direction === 'LONG'
        ? currentCandle.high >= pivot.price : currentCandle.low <= pivot.price;
      increment(summary.aligned_pivot_forward_eligibility,
        alreadyTouched ? 'ALREADY_TOUCHED_IN_SIGNAL_CANDLE' : 'UNTOUCHED_AHEAD_OF_SIGNAL_CANDLE');
      const riskDistance = assessment.risk_distance_price;
      const roomDistance = assessment.direction === 'LONG' ? pivot.price - current : current - pivot.price;
      if (!alreadyTouched && Number.isFinite(riskDistance) && riskDistance > 0 && roomDistance > 0) {
        summary.aligned_pivot_reference_count++;
        summary.aligned_pivot_reference_structural_rr.push(roomDistance / riskDistance);
        for (const horizon of HORIZONS) {
          const future = rows[endIndex + horizon];
          const ret = directionalReturn(assessment.direction, current, future && future.close, atr);
          if (Number.isFinite(ret)) summary.aligned_pivot_reference_forward_returns[horizon].push(ret);
          increment(summary.aligned_pivot_first_touch_outcomes[horizon],
            firstTouch(rows, endIndex, horizon, assessment.direction,
              assessment.structural_invalidation_level, pivot.price, 'SWING_PIVOT_FIRST'));
        }
      }
    }
  }
  if (assessment.status !== 'MANUAL_REVIEW') return;
  summary.manual_review_count++;
  increment(summary.manual_review_by_direction, assessment.direction);
  increment(summary.manual_review_by_setup_type, assessment.setup_type);
  if (Number.isFinite(assessment.structural_reward_risk)) {
    const band = assessment.structural_reward_risk < 1 ? 'RR_LT_1'
      : assessment.structural_reward_risk < 2 ? 'RR_1_TO_2' : 'RR_GTE_2';
    increment(summary.manual_review_by_reward_risk_band, band);
    summary.structural_reward_risk_samples.push(assessment.structural_reward_risk);
  }
  if (Number.isFinite(assessment.confirmation_age_bars)) {
    summary.confirmation_age_bars.push(assessment.confirmation_age_bars);
  }
  if (Number.isFinite(assessment.confirmation_extension_atr)) {
    summary.confirmation_extension_atr.push(assessment.confirmation_extension_atr);
  }
  const zone = assessment.direction === 'LONG'
    ? assessment.opposing_zone_bounds.lower
    : assessment.opposing_zone_bounds.upper;
  for (const horizon of HORIZONS) {
    const future = rows[endIndex + horizon];
    const ret = directionalReturn(assessment.direction, rows[endIndex].close, future && future.close, atr);
    if (Number.isFinite(ret)) {
      summary.forward_close_returns_atr[horizon].push(ret);
      summary.manual_review_forward_returns[horizon].push(ret);
    }
    const outcome = firstTouch(rows, endIndex, horizon, assessment.direction,
      assessment.structural_invalidation_level, zone);
    increment(summary.first_touch_outcomes[horizon], outcome);
  }
}
async function replaySeries(symbol, timeframe, file, metadata) {
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const seriesMeta = metadata.series.find(x => x.symbol === symbol && x.timeframe === timeframe);
  assert(seriesMeta, 'BINANCE_SOURCE_METADATA_SERIES_MISSING:' + symbol + ':' + timeframe);
  const summary = createSummary();
  const higherTimeframes = timeframe === '1h' ? ['4h', '1d'] : timeframe === '4h' ? ['1d'] : [];
  const higherRows = {};
  for (const higherTf of higherTimeframes) {
    higherRows[higherTf] = (await loadRows(FILES[symbol][higherTf], higherTf)).rows;
  }
  const firstIndex = WINDOW_BARS - 1;
  const lastIndex = rows.length - 1 - Math.max(...HORIZONS);
  assert(lastIndex >= firstIndex, 'INSUFFICIENT_ROWS_FOR_FORWARD_OUTCOMES:' + symbol + ':' + timeframe);
  for (let endIndex = firstIndex; endIndex <= lastIndex; endIndex++) {
    const slice = rows.slice(endIndex - WINDOW_BARS + 1, endIndex + 1);
    const end = slice[slice.length - 1];
    const asOf = end.close_time_ms + LAG;
    const snapshotId = ['entry-readiness', symbol, timeframe, end.open_time_ms].join(':');
    const structure = runStructure(slice, symbol, timeframe, asOf, snapshotId, 2,
      'binance-um-archive', 'binance');
    const zones = runZones(structure, symbol, timeframe);
    const setups = runSetups(structure, zones);
    const context = runAnalyticalContext(structure, zones, WINDOW_BARS);
    assert(context.regime.status === 'VALID', 'REGIME_INVALID:' + snapshotId);
    assert(context.zoneContext.status === 'VALID', 'ZONE_CONTEXT_INVALID:' + snapshotId);
    assert(context.breakoutQuality.status === 'VALID', 'BREAKOUT_QUALITY_INVALID:' + snapshotId);
    assert(context.impulse.status === 'VALID', 'IMPULSE_INVALID:' + snapshotId);
    assert(context.zoneContext.zones.every(z => z.available_at_ms <= asOf), 'ZONE_LOOKAHEAD:' + snapshotId);
    assert(context.breakoutQuality.breakouts.every(x => x.breakout_candle_close_time_ms <= asOf - LAG),
      'BREAKOUT_LOOKAHEAD:' + snapshotId);
    assert(context.impulse.event.window_end_close_time_ms <= asOf - LAG, 'IMPULSE_LOOKAHEAD:' + snapshotId);
    assert(setups.setup_candidates.every(x => x.available_at_ms <= asOf), 'B7_LOOKAHEAD:' + snapshotId);
    const shadow = analyzeShadow({
      snapshot_id: snapshotId, symbol, timeframe, analysis_as_of_ms: asOf,
      setups, regime: context.regime, impulse: context.impulse,
      breakout_quality: context.breakoutQuality, zone_context: context.zoneContext
    });
    assert(shadow.status === 'VALID', 'SHADOW_INVALID:' + snapshotId);
    let trendlines = null;
    if (shadow.decisions.some(decision => decision.shadow_state === 'ALIGNED')) {
      trendlines = analyzeTrendlines({
        policy: B2H_POLICY, snapshot: structure.snapshot, quality_report: structure.quality,
        b2a_result: structure.a, b2b_result: structure.b,
        timeframe, analysis_as_of_ms: asOf
      });
      assert(trendlines.status === 'VALID', 'B2H_INVALID:' + snapshotId);
      assert(trendlines.lines.every(line => line.available_at_ms <= asOf &&
        (line.events || []).every(event => event.available_at_ms <= asOf)), 'B2H_LOOKAHEAD:' + snapshotId);
      summary.b2h_evaluated_snapshots++;
      summary.b2h_selected_line_count += trendlines.lines.length;
    }
    const technicalVision = analyzeTechnicalVision({
      snapshot_id: snapshotId, symbol, timeframe, analysis_as_of_ms: asOf,
      structure: structure.c, regime: context.regime, impulse: context.impulse,
      setups, shadow_decision: shadow, zone_context: context.zoneContext,
      breakout_quality: context.breakoutQuality, trendlines
    });
    const entry = analyzeEntry({
      snapshot: structure.snapshot, setups, shadow_decision: shadow,
      zone_context: context.zoneContext, analysis_as_of_ms: asOf, timeframe
    });
    assert(entry.status === 'VALID', 'ENTRY_READINESS_INVALID:' + snapshotId + ':' +
      JSON.stringify(entry.admission && entry.admission.reasons));
    assert(entry.assessments.every(x => x.available_at_ms <= asOf), 'ENTRY_LOOKAHEAD:' + snapshotId);
    recordTechnicalVision(summary.technical_vision, technicalVision, rows, endIndex,
      context.zoneContext.atr, entry.assessments);
    recordTechnicalVision(GLOBAL_TECHNICAL_VISION, technicalVision, rows, endIndex,
      context.zoneContext.atr, entry.assessments);
    summary.snapshots++;
    for (const assessment of entry.assessments) {
      recordAssessment(summary, assessment, rows, endIndex, context.zoneContext.atr, context.zoneContext,
        structure.a, STEP_MS[timeframe]);
    }
    const alignedAssessments = entry.assessments.filter(x => x.shadow_state === 'ALIGNED');
    if (alignedAssessments.length && higherTimeframes.length) {
      const htfContexts = new Map();
      for (const higherTf of higherTimeframes) {
        const htfRows = higherRows[higherTf];
        const htfIndex = latestClosedIndex(htfRows, asOf);
        if (htfIndex < WINDOW_BARS - 1) {
          htfContexts.set(higherTf, null);
          continue;
        }
        const htfSlice = htfRows.slice(htfIndex - WINDOW_BARS + 1, htfIndex + 1);
        const htfSnapshotId = [snapshotId, 'higher', higherTf].join(':');
        const htfStructure = runStructure(htfSlice, symbol, higherTf, asOf, htfSnapshotId, 2,
          'binance-um-archive', 'binance');
        const htfZones = runZones(htfStructure, symbol, higherTf);
        const htfZoneContext = runZoneContextWithPolicy(htfStructure, htfZones);
        assert(htfZoneContext.status === 'VALID', 'HTF_ZONE_CONTEXT_INVALID:' + htfSnapshotId);
        assert(htfZoneContext.zones.every(z => z.available_at_ms <= asOf), 'HTF_ZONE_LOOKAHEAD:' + htfSnapshotId);
        htfContexts.set(higherTf, htfZoneContext);
      }
      for (const assessment of alignedAssessments) {
        for (const higherTf of higherTimeframes) {
          const htfContext = htfContexts.get(higherTf);
          if (!htfContext) {
            recordHigherTimeframeZone(summary, higherTf, assessment, null, context.zoneContext.atr,
              { snapshot_id: snapshotId, analysis_as_of_ms: asOf }, rows, endIndex);
          } else {
            recordHigherTimeframeZone(summary, higherTf, assessment, htfContext, context.zoneContext.atr,
              { snapshot_id: snapshotId, analysis_as_of_ms: asOf }, rows, endIndex);
          }
        }
      }
    }
  }
  return {
    symbol, timeframe,
    dataset_integrity: loaded.integrity,
    source_metadata: {
      rows: seriesMeta.rows, start: seriesMeta.start, end: seriesMeta.end,
      archive_count: seriesMeta.archive_count
    },
    method: {
      lookback_bars: WINDOW_BARS,
      stride_bars: 1,
      sampling_mode: 'every_closed_candle',
      sampled_snapshots: summary.snapshots,
      forward_horizons_bars: HORIZONS,
      cutoff_rule: 'only closed candles at or before the snapshot cutoff; fixed 500ms finality lag',
      outcome_rule: 'future OHLC is used only after each snapshot to label close returns and first-touch ordering; never enters B2/B7/Shadow/Technical Vision construction'
    },
    summary: {
      technical_vision: summarizeTechnicalVision(summary.technical_vision),
      b2h_evaluated_snapshots: summary.b2h_evaluated_snapshots,
      b2h_selected_line_count: summary.b2h_selected_line_count,
      snapshots: summary.snapshots,
      candidate_appearances: summary.candidate_appearances,
      statuses: summary.statuses,
      shadow_states: summary.shadow_states,
      reason_codes: summary.reason_codes,
      aligned_wait_reasons: summary.aligned_wait_reasons,
      aligned_zone_availability: summary.aligned_zone_availability,
      aligned_zone_diagnostics: summary.aligned_zone_diagnostics,
      aligned_zone_pipeline: summary.aligned_zone_pipeline,
      freshness_sensitivity_exclusions: summary.freshness_sensitivity_exclusions,
      freshness_sensitivity: Object.fromEntries(FRESHNESS_THRESHOLDS.map(threshold => {
        const item = summary.freshness_sensitivity[String(threshold)];
        return [String(threshold), {
          candidate_count: item.candidate_count,
          selected_zone_count: item.selected_zone_count,
          valid_target_count: item.valid_target_count,
          no_eligible_zone_count: item.no_eligible_zone_count,
          target_age_bars: summarizeValues(item.target_age_bars),
          target_distance_atr: summarizeValues(item.target_distance_atr),
          structural_reward_risk: summarizeValues(item.structural_reward_risk),
          first_touch_outcomes: item.first_touch_outcomes
        }];
      })),
      aligned_nearest_stale_opposing_zone_age_bars: summarizeValues(summary.aligned_nearest_stale_opposing_zone_age_bars),
      aligned_nearest_stale_opposing_zone_distance_atr: summarizeValues(summary.aligned_nearest_stale_opposing_zone_distance_atr),
      aligned_directions: summary.aligned_directions,
      aligned_selected_zone_availability: summary.aligned_selected_zone_availability,
      aligned_nearest_opposing_distance_atr: summarizeValues(summary.aligned_nearest_opposing_distance_atr),
      aligned_pivot_availability: summary.aligned_pivot_availability,
      aligned_nearest_pivot_distance_atr: summarizeValues(summary.aligned_nearest_pivot_distance_atr),
      aligned_nearest_pivot_age_bars: summarizeValues(summary.aligned_nearest_pivot_age_bars),
      aligned_pivot_forward_eligibility: summary.aligned_pivot_forward_eligibility,
      aligned_pivot_reference_count: summary.aligned_pivot_reference_count,
      aligned_pivot_reference_structural_rr: summarizeValues(summary.aligned_pivot_reference_structural_rr),
      aligned_pivot_reference_forward_returns_atr: Object.fromEntries(HORIZONS.map(h => [
        h, summarizeValues(summary.aligned_pivot_reference_forward_returns[h])
      ])),
      aligned_pivot_first_touch_outcomes: summary.aligned_pivot_first_touch_outcomes,
      rolling_extreme_diagnostics: Object.fromEntries(Object.entries(summary.rolling_extreme_diagnostics).map(([lookback, diag]) => [lookback, {
        aligned_candidate_appearances: diag.aligned_candidate_appearances,
        no_history: diag.no_history,
        no_positive_room: diag.no_positive_room,
        already_touched_signal_candle: diag.already_touched_signal_candle,
        no_structural_risk: diag.no_structural_risk,
        eligible_count: diag.eligible_count,
        age_bars: summarizeValues(diag.age_bars),
        room_distance_atr: summarizeValues(diag.room_distance_atr),
        structural_reward_risk: summarizeValues(diag.structural_reward_risk),
        forward_returns_atr: Object.fromEntries(HORIZONS.map(h => [h, summarizeValues(diag.forward_returns_atr[h])])),
        first_touch_outcomes: diag.first_touch_outcomes
      }])),
      higher_timeframe_zone_diagnostics: Object.fromEntries(Object.entries(summary.higher_timeframe_zone_diagnostics).map(([tf, diag]) => [tf, {
        aligned_candidate_appearances: diag.aligned_candidate_appearances,
        opposing_zone_available: diag.opposing_zone_available,
        no_non_stale_opposing_zone: diag.no_non_stale_opposing_zone,
        freshness_counts: diag.freshness_counts,
        inactive_due_to_distance_count: diag.inactive_due_to_distance_count,
        room_distance_atr: summarizeValues(diag.room_distance_atr),
        structural_reward_risk: summarizeValues(diag.structural_reward_risk),
        first_touch_outcomes: diag.first_touch_outcomes,
        examples: diag.examples
      }])),
      setup_types: summary.setup_types,
      directions: summary.directions,
      manual_review_count: summary.manual_review_count,
      manual_review_by_direction: summary.manual_review_by_direction,
      manual_review_by_setup_type: summary.manual_review_by_setup_type,
      manual_review_by_reward_risk_band: summary.manual_review_by_reward_risk_band,
      structural_reward_risk: summarizeValues(summary.structural_reward_risk_samples),
      confirmation_age_bars: summarizeValues(summary.confirmation_age_bars),
      confirmation_extension_atr: summarizeValues(summary.confirmation_extension_atr),
      forward_close_returns_atr: Object.fromEntries(HORIZONS.map(h => [
        h, summarizeValues(summary.forward_close_returns_atr[h])
      ])),
      manual_review_forward_returns_atr: Object.fromEntries(HORIZONS.map(h => [
        h, summarizeValues(summary.manual_review_forward_returns[h])
      ])),
      first_touch_outcomes: summary.first_touch_outcomes
    }
  };
}
async function main() {
  const metadataPath = path.join(DATA_DIR, 'metadata.json');
  assert(fs.existsSync(metadataPath), 'BINANCE_ARCHIVE_METADATA_MISSING');
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  assert(/Binance official public USD-M futures archive/.test(metadata.source || ''),
    'BINANCE_ARCHIVE_SOURCE_PROVENANCE_INVALID');
  assert(Array.isArray(metadata.series) && metadata.series.length === 6,
    'BINANCE_ARCHIVE_SERIES_COVERAGE_INVALID');
  const report = {
    report_version: 'entry-readiness-dense-replay-v2-technical-vision',
    generated_at: new Date().toISOString(),
    dataset: {
      source: metadata.source,
      base_url: metadata.base_url,
      market_type: metadata.market_type,
      checksum: metadata.checksum,
      captured_at: metadata.captured_at,
      series_count: metadata.series.length
    },
    scope: 'Research-only causal Entry Readiness and Technical Vision replay on Binance USD-M BTC/ETH futures, every closed candle × 1H/4H/1D. Not a strategy backtest.',
    engine_versions: {
      entry_readiness: '1.0.0-entry-readiness',
      shadow_decision: '1.1.0-shadow-context',
      b7: '1.0.0-b7',
      technical_vision: '1.0.2-technical-vision',
      b2h: 'b2h-causal-lines-v1'
    },
    method: {
      lookback_bars: WINDOW_BARS,
      sampling_mode: 'every_closed_candle',
      forward_horizons_bars: HORIZONS,
      entry_reference: 'latest closed candle close; hypothetical observation only, not an executable fill',
      structural_target: 'near boundary of nearest opposing active zone',
      structural_stop_reference: 'B7 structural invalidation level',
      b2h_evaluation_scope: 'B2-H is evaluated only on snapshots with at least one Shadow ALIGNED candidate; rays are contextual and do not gate direction',
      first_touch_rule: 'OHLC touch ordering; if invalidation and opposing zone are both touched in one candle, label AMBIGUOUS_SAME_CANDLE'
    },
    series: {},
    summary: { snapshots: 0, b2h_evaluated_snapshots: 0, b2h_selected_line_count: 0,
      candidate_appearances: 0, statuses: {}, shadow_states: {},
      reason_codes: {}, aligned_wait_reasons: {}, aligned_zone_availability: {},
      aligned_zone_diagnostics: {}, aligned_zone_pipeline: {},
      freshness_sensitivity_exclusions: {},
      aligned_stale_opposing_zone_diagnostics_by_series: {},
      freshness_sensitivity_by_series: {},
      aligned_directions: {}, aligned_selected_zone_availability: {},
      aligned_pivot_availability: {}, aligned_pivot_forward_eligibility: {},
      aligned_pivot_reference_structural_rr: [],
      aligned_pivot_reference_forward_returns_atr: Object.fromEntries(HORIZONS.map(h => [h, { n: 0, median: null, positive_rate: null }])),
      aligned_pivot_nearest_distance_atr: { n: 0, median: null, positive_rate: null },
      aligned_pivot_nearest_age_bars: { n: 0, median: null, positive_rate: null },
      manual_review_count: 0,
      aligned_pivot_reference_count: 0,
      aligned_pivot_first_touch_outcomes: Object.fromEntries(HORIZONS.map(h => [h, {}])),
      first_touch_outcomes: Object.fromEntries(HORIZONS.map(h => [h, {}])),
      technical_vision: null },
    limitations: [
      'Binance USD-M archive is not the application live Bybit feed; source checksums are recorded in metadata.',
      'B1 is represented by the replay helper synthetic VALID wrapper after archive OHLCV integrity checks.',
      'Every snapshot uses a rolling 260-closed-candle window and fixed 500ms time-derived finality lag.',
      'Candidate appearances overlap across adjacent snapshots and are not independent observations.',
      'Future OHLC is used only for retrospective outcome labels, never for setup or entry-readiness construction.',
      'MANUAL_REVIEW is not an entry signal. Hypothetical reference is the latest closed candle close, not a modeled fill.',
      'Structural invalidation is not a guaranteed stop loss; opposing-zone boundary is not a take-profit order.',
      'First-touch labels do not model intrabar path, spread, slippage, fees, funding, latency, leverage, position sizing or liquidation.',
      'This is not a strategy PnL simulation; expectancy, win rate, drawdown and profitability are not evaluated.',
      'Freshness sensitivity is an age/distance filter over current zone snapshots; it does not rerun the B2-D zone state machine under alternate freshness policies and is not a production-equivalent counterfactual.',
      'No age, extension or structural reward/risk threshold is calibrated or promoted.',
      'Technical Vision decisions are research-only and are replayed on the same closed-candle causal cutoff.',
      'B2-H was conditionally evaluated only when at least one B7 candidate had a matching Shadow ALIGNED decision; rays are context-only and do not alter direction.',
      'Technical Vision candidate appearances overlap across adjacent snapshots and are not independent trades.',
      'Unique Technical Vision setup outcomes use only the first chronological appearance of each setup_id; raw appearance outcomes are retained separately.',
      'MTF evidence is omitted until provider-time spread is calibrated; Technical Vision reports MTF_NOT_CALIBRATED as uncertainty.',
      'Technical Vision forward returns are close-to-close labels normalized by pre-cutoff ATR; fees, slippage, funding, latency and executable fills are not modeled.'
    ]
  };
  for (const symbol of Object.keys(FILES)) {
    report.series[symbol] = {};
    for (const timeframe of ['1h', '4h', '1d']) {
      const result = await replaySeries(symbol, timeframe, FILES[symbol][timeframe], metadata);
      report.series[symbol][timeframe] = result;
      report.summary.aligned_stale_opposing_zone_diagnostics_by_series[`${symbol}_${timeframe}`] = {
        age_bars: result.summary.aligned_nearest_stale_opposing_zone_age_bars,
        distance_atr: result.summary.aligned_nearest_stale_opposing_zone_distance_atr
      };
      report.summary.freshness_sensitivity_by_series[`${symbol}_${timeframe}`] =
        result.summary.freshness_sensitivity;
      report.summary.snapshots += result.summary.snapshots;
      report.summary.b2h_evaluated_snapshots += result.summary.b2h_evaluated_snapshots;
      report.summary.b2h_selected_line_count += result.summary.b2h_selected_line_count;
      report.summary.candidate_appearances += result.summary.candidate_appearances;
      report.summary.manual_review_count += result.summary.manual_review_count;
      report.summary.aligned_pivot_reference_count += result.summary.aligned_pivot_reference_count;
      mergeCounts(report.summary.statuses, result.summary.statuses);
      mergeCounts(report.summary.shadow_states, result.summary.shadow_states);
      mergeCounts(report.summary.reason_codes, result.summary.reason_codes);
      mergeCounts(report.summary.aligned_wait_reasons, result.summary.aligned_wait_reasons);
      mergeCounts(report.summary.aligned_zone_availability, result.summary.aligned_zone_availability);
      mergeCounts(report.summary.aligned_zone_diagnostics, result.summary.aligned_zone_diagnostics);
      mergeCounts(report.summary.aligned_zone_pipeline, result.summary.aligned_zone_pipeline);
      mergeCounts(report.summary.freshness_sensitivity_exclusions, result.summary.freshness_sensitivity_exclusions);
      mergeCounts(report.summary.aligned_directions, result.summary.aligned_directions);
      mergeCounts(report.summary.aligned_selected_zone_availability, result.summary.aligned_selected_zone_availability);
      mergeCounts(report.summary.aligned_pivot_availability, result.summary.aligned_pivot_availability);
      mergeCounts(report.summary.aligned_pivot_forward_eligibility, result.summary.aligned_pivot_forward_eligibility);
      for (const horizon of HORIZONS) {
        mergeCounts(report.summary.first_touch_outcomes[horizon], result.summary.first_touch_outcomes[horizon]);
        mergeCounts(report.summary.aligned_pivot_first_touch_outcomes[horizon],
          result.summary.aligned_pivot_first_touch_outcomes[horizon]);
      }
    }
  }
  report.summary.technical_vision = summarizeTechnicalVision(GLOBAL_TECHNICAL_VISION);
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write(JSON.stringify(report.summary, null, 2) + '\n');
}
if (require.main === module) {
  main().catch(error => {
    process.stderr.write((error && error.stack) || String(error));
    process.exitCode = 1;
  });
}
module.exports = { firstTouch, directionalReturn, median, latestClosedIndex, nearestOpposingZone, findRollingExtreme, HORIZONS, WINDOW_BARS, ROLLING_LOOKBACKS };

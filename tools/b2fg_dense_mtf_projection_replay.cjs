'use strict';

// Dense daily-boundary replay for B2-F MTF confluence and B2-G chart projection.
// Provider timestamp spread is explicitly synthetic (zero) in both archive harnesses.
const fs = require('node:fs');
const path = require('node:path');
const { analyze: analyzeF } = require('../src/analysis/b2f-mtf-structure-confluence-engine.js');
const { analyze: analyzeG } = require('../src/analysis/b2g-chart-projection-engine.js');
const {
  loadRows, runStructure, runZones, FILES, STEP, LAG, QUALITY
} = require('./shadow_context_replay_base.cjs');
const { parseNormalizedCsv } = require('./b2de_dense_historical_replay.cjs');

const WINDOW = 160;
const BINANCE_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const BINANCE_FILES = { '1h': '60', '4h': '240', '1d': 'D' };
const TIMEFRAMES = ['1d', '4h', '1h'];
const REPORT = 'b2fg_dense_mtf_projection_report.json';

const POLICY_F = {
  version: 'b2f-mtf-confluence-v1',
  b1_mtf_contract_version: '1.0.0',
  b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0',
  b1_quality_policy_version: QUALITY,
  b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  b2b_same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
  b2c_engine_version: '2.1.0-b2c',
  b2c_policy_version: 'b2c-state-v2',
  finality_safety_lag_ms: LAG,
  max_provider_time_spread_ms: 0
};
const POLICY_G = {
  version: 'b2g-chart-projection-v1',
  b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0',
  b1_quality_policy_version: QUALITY,
  b2a_engine_version: '2.0.0-b2a',
  b2a_policy_version: 'b2a-causal-swing-v1',
  b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  b2b_same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
  b2c_engine_version: '2.1.0-b2c',
  b2c_policy_version: 'b2c-state-v2',
  b2d_engine_version: '2.1.0-b2d',
  b2d_policy_version: 'b2d-zone-engine-v2',
  b2d_zone_policy_version: 'b2d-absolute-span-v1',
  b2e_engine_version: '2.0.0-b2e',
  b2e_policy_version: 'b2e-retest-engine-v1',
  b2e_retest_policy_version: 'retest-policy-v1',
  b2f_engine_version: '2.0.0-b2f',
  b2f_policy_version: 'b2f-mtf-confluence-v1',
  finality_safety_lag_ms: LAG
};

function assert(ok, message) { if (!ok) throw new Error(message); }
function countBy(items, key) {
  const out = {};
  for (const item of items) {
    const value = item[key] || 'UNKNOWN';
    out[value] = (out[value] || 0) + 1;
  }
  return out;
}
function sortedIds(items, key) { return items.map(x => x[key]).sort(); }
function sameIds(a, b) {
  const aa = [...a].sort(), bb = [...b].sort();
  return aa.length === bb.length && aa.every((x, i) => x === bb[i]);
}
async function loadBybitRows(file, timeframe) {
  const prior = process.env.SHADOW_REPLAY_DATA_DIR;
  delete process.env.SHADOW_REPLAY_DATA_DIR;
  try { return await loadRows(file, timeframe); }
  finally {
    if (prior === undefined) delete process.env.SHADOW_REPLAY_DATA_DIR;
    else process.env.SHADOW_REPLAY_DATA_DIR = prior;
  }
}
async function loadSeries(symbol, timeframe, source) {
  if (source === 'bybit') return loadBybitRows(FILES[symbol][timeframe], timeframe);
  const filename = symbol + '_' + BINANCE_FILES[timeframe] + '.csv';
  const fullPath = path.join(BINANCE_DIR, filename);
  assert(fs.existsSync(fullPath), 'BINANCE_MTF_FILE_MISSING:' + fullPath);
  return parseNormalizedCsv(fs.readFileSync(fullPath, 'utf8'), timeframe);
}
function timeframeWindow(rows, timeframe, cutoff, symbol, source) {
  const step = STEP[timeframe];
  const end = Math.floor((cutoff - LAG) / step) * step - step;
  const eligible = rows.filter(r => r.open_time_ms <= end && r.close_time_ms + LAG <= cutoff);
  const slice = eligible.slice(-WINDOW);
  assert(slice.length === WINDOW, source + ':' + symbol + ':' + timeframe + ':MTF_WINDOW_TOO_SHORT');
  assert(slice[slice.length - 1].open_time_ms === end,
    source + ':' + symbol + ':' + timeframe + ':MTF_WINDOW_END_MISMATCH');
  return slice;
}
function projectionParity(structure, zones, projection) {
  const expected = {
    swing_markers: sortedIds(structure.c.pivots, 'pivot_id'),
    superseded_pivots: sortedIds(structure.c.raw_pivots.filter(p => p.sequence_status === 'SUPERSEDED_FOR_SEQUENCE'), 'pivot_id'),
    ambiguous_pivots: sortedIds(structure.c.raw_pivots.filter(p => p.sequence_status === 'AMBIGUOUS_FOR_SEQUENCE'), 'pivot_id'),
    structure_events: sortedIds(structure.c.events, 'event_id'),
    zones: sortedIds(zones.d.zones, 'zone_id'),
    candidate_levels: sortedIds(zones.d.candidate_levels, 'candidate_id'),
    retest_lifecycles: sortedIds(zones.e.lifecycles, 'lifecycle_id')
  };
  const actual = {
    swing_markers: sortedIds(projection.swing_markers, 'id'),
    superseded_pivots: sortedIds(projection.superseded_pivots, 'id'),
    ambiguous_pivots: sortedIds(projection.ambiguous_pivots, 'id'),
    structure_events: sortedIds(projection.structure_events, 'id'),
    zones: sortedIds(projection.zones, 'id'),
    candidate_levels: sortedIds(projection.candidate_levels, 'id'),
    retest_lifecycles: sortedIds(projection.retest_lifecycles, 'id')
  };
  return Object.fromEntries(Object.keys(expected).map(key => [key, {
    expected: expected[key].length, actual: actual[key].length,
    exact_identity_parity: sameIds(expected[key], actual[key])
  }]));
}
async function replaySeries(symbol, source) {
  const datasets = {};
  for (const tf of TIMEFRAMES) datasets[tf] = await loadSeries(symbol, tf, source);
  const dailyRows = datasets['1d'].rows;
  const earliestReadyCutoff = Math.max(...TIMEFRAMES.map(tf =>
    datasets[tf].rows[WINDOW - 1].close_time_ms + LAG));
  const firstDailyIndex = dailyRows.findIndex(r => r.close_time_ms + LAG >= earliestReadyCutoff);
  assert(firstDailyIndex >= 0, source + ':' + symbol + ':NO_COMMON_MTF_WARMUP_CUTOFF');
  const summary = {
    source, symbol,
    daily_coverage: datasets['1d'].integrity,
    first_common_cutoff_ms: dailyRows[firstDailyIndex].close_time_ms + LAG,
    daily_rows_skipped_for_mtf_warmup: firstDailyIndex,
    snapshots_evaluated: 0, blocked_f: 0, blocked_g: 0,
    blocked_f_reasons: {}, blocked_g_reasons: {},
    b2h: { snapshots: 0, blocked: 0, line_types: {}, line_states: {}, future_visibility_violations: 0 },
    b2i: { snapshots: 0, blocked: 0, pattern_types: {}, pattern_states: {}, channels: 0, formations: 0, future_visibility_violations: 0 },
    alignment_statuses: {}, structure_patterns: {},
    lower_timeframe_consensus: {}, projection_counts: {},
    projection_identity_mismatches: {},
    maximum_observed_synthetic_provider_spread_ms: 0
  };

  for (let i = firstDailyIndex; i < dailyRows.length; i++) {
    const cutoff = dailyRows[i].close_time_ms + LAG;
    const structures = {}, zones = {}, mtfEntries = {}, b2cByTf = {};
    for (const tf of TIMEFRAMES) {
      const slice = timeframeWindow(datasets[tf].rows, tf, cutoff, symbol, source);
      const providerId = source === 'bybit' ? 'bybit-v5-rest-archive' : 'binance-um-archive';
      const venue = source === 'bybit' ? 'bybit' : 'binance';
      const structure = runStructure(slice, symbol, tf, cutoff,
        'dense-b2fg:' + source + ':' + symbol + ':' + tf + ':' + cutoff,
        2, providerId, venue);
      if (structure.h && structure.h.status === 'VALID') {
        summary.b2h.snapshots++;
        for (const line of structure.h.lines || []) {
          summary.b2h.line_types[line.type] = (summary.b2h.line_types[line.type] || 0) + 1;
          summary.b2h.line_states[line.state] = (summary.b2h.line_states[line.state] || 0) + 1;
          if (!Number.isSafeInteger(line.available_at_ms) || line.available_at_ms > cutoff) summary.b2h.future_visibility_violations++;
        }
      } else {
        summary.b2h.blocked++;
      }
      if (structure.i && structure.i.status === 'VALID') {
        summary.b2i.snapshots++;
        summary.b2i.channels += (structure.i.channels || []).length;
        summary.b2i.formations += (structure.i.formations || []).length;
        for (const pattern of structure.i.patterns || []) {
          summary.b2i.pattern_types[pattern.pattern_type] = (summary.b2i.pattern_types[pattern.pattern_type] || 0) + 1;
          summary.b2i.pattern_states[pattern.current_state] = (summary.b2i.pattern_states[pattern.current_state] || 0) + 1;
          if (pattern.visible_at_ms > cutoff || pattern.evidence_available_at_ms > cutoff) summary.b2i.future_visibility_violations++;
        }
      } else {
        summary.b2i.blocked++;
      }
      const zoneResult = runZones(structure, symbol, tf);
      assert(zoneResult.d.status === 'VALID' && zoneResult.e.status === 'VALID',
        source + ':' + symbol + ':' + tf + ':B2D_E_BLOCKED');
      structures[tf] = structure;
      zones[tf] = zoneResult;
      b2cByTf[tf] = structure.c;
      mtfEntries[tf] = {
        timeframe: tf, provider_time_ms: cutoff, receive_time_ms: cutoff + 100,
        status: 'VALID', snapshot: structure.snapshot,
        analysis_candles: structure.snapshot.candles_by_timeframe[tf].map(c => ({ ...c })),
        quality_report: structure.quality
      };
    }

    const mtf = {
      contract_version: '1.0.0', status: 'VALID', directional_allowed: true,
      required_timeframes: TIMEFRAMES.slice(), analysis_as_of_ms: cutoff,
      symbol, market_type: 'linear_perpetual', provider_time_spread_ms: 0,
      max_provider_time_spread_ms: 0, requested_closed_count: WINDOW,
      timeframes: mtfEntries
    };
    const f = analyzeF({ policy: POLICY_F, mtf_result: mtf, b2c_by_timeframe: b2cByTf });
    if (f.status !== 'VALID') { summary.blocked_f++; continue; }
    const selected = structures['1h'];
    const g = analyzeG({
      policy: POLICY_G, snapshot: selected.snapshot, quality_report: selected.quality,
      b2a_result: selected.a, b2c_result: selected.c,
      b2d_result: zones['1h'].d, b2e_result: zones['1h'].e,
      b2f_result: f, analysis_as_of_ms: cutoff, chart_timeframe: '1h'
    });
    if (g.status !== 'VALID') {
      summary.blocked_g++;
      const reasons = g.admission && Array.isArray(g.admission.reasons) ? g.admission.reasons : [];
      if (!reasons.length) summary.blocked_g_reasons.UNKNOWN = (summary.blocked_g_reasons.UNKNOWN || 0) + 1;
      for (const reason of reasons) {
        const code = reason && typeof reason.code === 'string' ? reason.code : 'UNKNOWN';
        summary.blocked_g_reasons[code] = (summary.blocked_g_reasons[code] || 0) + 1;
      }
      continue;
    }

    summary.snapshots_evaluated++;
    summary.alignment_statuses[f.alignment_status] = (summary.alignment_statuses[f.alignment_status] || 0) + 1;
    summary.structure_patterns[f.structure_pattern] = (summary.structure_patterns[f.structure_pattern] || 0) + 1;
    summary.lower_timeframe_consensus[f.lower_timeframe_consensus] = (summary.lower_timeframe_consensus[f.lower_timeframe_consensus] || 0) + 1;
    const parity = projectionParity(selected, zones['1h'], g);
    for (const [layer, result] of Object.entries(parity)) {
      summary.projection_counts[layer] ||= { snapshots_with_layer: 0, expected_items: 0, actual_items: 0 };
      summary.projection_counts[layer].snapshots_with_layer++;
      summary.projection_counts[layer].expected_items += result.expected;
      summary.projection_counts[layer].actual_items += result.actual;
      if (!result.exact_identity_parity) summary.projection_identity_mismatches[layer] = (summary.projection_identity_mismatches[layer] || 0) + 1;
    }
    const visible = [
      ...g.swing_markers, ...g.superseded_pivots, ...g.ambiguous_pivots,
      ...g.structure_events, ...g.zones, ...g.candidate_levels, ...g.retest_lifecycles
    ];
    assert(visible.every(x => Number.isSafeInteger(x.visible_at_ms) && x.visible_at_ms <= cutoff),
      source + ':' + symbol + ':B2G_FUTURE_OVERLAY');
    assert(g.mtf_context && g.mtf_context.visible_at_ms === cutoff &&
      g.mtf_context.structure_pattern === f.structure_pattern,
      source + ':' + symbol + ':B2G_MTF_CONTEXT_MISMATCH');
  }
  return summary;
}
async function main() {
  const output = {
    report_version: 'b2fghi-dense-mtf-projection-v2',
    generated_at: new Date().toISOString(),
    scope: 'BTCUSDT/ETHUSDT; Bybit and Binance USD-M; daily cutoffs; 160 closed candles per timeframe; B2-F/G/H/I',
    limitations: [
      'B1 quality and provider timestamps are synthetic archive wrappers.',
      'MTF provider-time spread is forced to zero; this does not measure live exchange synchronization.',
      'B2-F alignment counts are descriptive, not accuracy or directional-edge evidence.',
      'B2-G acceptance is projection identity and cutoff fidelity, not prediction quality.',
      'B2-H line and B2-I geometric-pattern counts are descriptive; they are not human-accuracy or trading-edge evidence.',
      'Daily boundary sampling does not validate intraday live feed jitter or missing-timeframe recovery.'
    ],
    bybit_archive: {}, binance_usdm: {}, binance_metadata: null
  };
  for (const symbol of Object.keys(FILES)) {
    output.bybit_archive[symbol] = await replaySeries(symbol, 'bybit');
    output.binance_usdm[symbol] = await replaySeries(symbol, 'binance');
  }
  const metadataPath = path.join(BINANCE_DIR, 'metadata.json');
  if (fs.existsSync(metadataPath)) output.binance_metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  fs.writeFileSync(REPORT, JSON.stringify(output, null, 2) + '\n');
  console.log(JSON.stringify(output, null, 2));
}
if (require.main === module) main().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
module.exports = { projectionParity, timeframeWindow };

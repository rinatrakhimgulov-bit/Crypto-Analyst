'use strict';
const assert = require('node:assert/strict');
const B2I = require('./analysis-esm-parity-helper.cjs').compareEngine('../src/analysis/b2i-chart-pattern-engine.mjs', '../src/analysis/b2i-chart-pattern-engine.js', 'B2IChartPatternEngine');
const HOUR = 3600000;
let passed = 0;
function run(name, fn) {
  try { fn(); passed++; }
  catch (error) { console.error('FAIL', name, error); process.exitCode = 1; }
}
const policy = {
  version: 'b2i-geometric-patterns-v1',
  b1_quality_policy_version: 'quality-v1',
  b2h_engine_version: '1.1.0-b2h',
  b2h_policy_version: 'b2h-policy-v1',
  finality_safety_lag_ms: 500,
  parallel_slope_tolerance_atr_per_bar: 0.02,
  flat_slope_threshold_atr_per_bar: 0.015,
  min_channel_width_atr: 2,
  max_channel_width_atr: 20,
  max_channel_width_drift_ratio: 0.25,
  max_formation_width_ratio: 0.7,
  min_common_observation_bars: 5,
  min_apex_bars: 5,
  max_apex_bars: 80,
  break_buffer_atr: 0.25
};
function fixture(lines = [], options = {}) {
  const asOf = 30 * HOUR + 500;
  const candles = Array.from({ length: 30 }, (_, i) => ({
    open_time_ms: i * HOUR, close_time_ms: (i + 1) * HOUR,
    open: 117, high: 120, low: 116, close: 118
  }));
  const snapshot = {
    snapshot_id: 'SNAP-1', canonical_symbol: 'BTCUSDT', analysis_as_of_ms: asOf,
    candles_by_timeframe: { '1h': candles }
  };
  const quality = {
    status: 'VALID', snapshot_id: 'SNAP-1', policy_version: 'quality-v1',
    validator_version: '1.1.0', checked_at_ms: asOf
  };
  const b2h = {
    engine_version: '1.1.0-b2h', policy_version: 'b2h-policy-v1',
    status: 'VALID', admission: { status: 'ADMITTED', snapshot_id: 'SNAP-1' },
    snapshot_id: 'SNAP-1', symbol: 'BTCUSDT', timeframe: '1h',
    analysis_as_of_ms: asOf, lines
  };
  return {
    policy, snapshot, quality_report: quality, b2h_result: b2h,
    analysis_as_of_ms: asOf, timeframe: '1h',
    candles, ...options
  };
}
function line(type, anchorPrice, slope, lineId, overrides = {}) {
  return {
    line_id: lineId, type, state: 'ACTIVE', selection_status: 'SELECTED',
    anchor_index_1: 2, anchor_index_2: 5,
    anchor_price_1: anchorPrice, slope_per_bar: slope,
    atr_at_second_anchor: 1, available_at_ms: 6 * HOUR + 500,
    input_snapshot_id: 'SNAP-1', symbol: 'BTCUSDT', timeframe: '1h',
    ...overrides
  };
}
function analyze(lines, opts = {}) {
  const f = fixture(lines);
  if (opts.mutate) opts.mutate(f);
  return B2I.analyze(f);
}

run('detects a rising parallel channel', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP'),
    line('RISING_RESISTANCE', 110, 0.5, 'RES')
  ]);
  assert.equal(r.status, 'VALID');
  assert.equal(r.channels.length, 1);
  assert.equal(r.channels[0].pattern_type, 'RISING_CHANNEL');
  assert.equal(r.channels[0].current_state, 'INSIDE');
  assert.equal(r.channels[0].visible_at_ms, 30 * HOUR + 500);
  assert.equal(r.channels[0].common_observation_start_index, 7);
  assert.equal(r.channels[0].common_observation_bars, 22);
});
run('detects a falling parallel channel', () => {
  const r = analyze([
    line('FALLING_SUPPORT', 130, -0.5, 'SUP'),
    line('FALLING_RESISTANCE', 140, -0.5, 'RES')
  ], { mutate: f => { f.candles.forEach(c => { c.open=123;c.close=124;c.high=126;c.low=121; }); } });
  assert.equal(r.channels[0].pattern_type, 'FALLING_CHANNEL');
});
run('detects a horizontal range channel', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.005, 'SUP'),
    line('FALLING_RESISTANCE', 110, -0.005, 'RES')
  ]);
  assert.equal(r.channels[0].pattern_type, 'RANGE_CHANNEL');
});
run('detects a symmetrical triangle with a future projected apex', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.3, 'SUP'),
    line('FALLING_RESISTANCE', 120, -0.3, 'RES')
  ], { mutate: f => { f.candles.forEach(c => { c.open=110;c.close=110;c.high=111;c.low=109; }); } });
  assert.equal(r.formations[0].pattern_type, 'SYMMETRICAL_TRIANGLE');
  assert.ok(r.formations[0].projected_apex_index > 29);
  assert.ok(r.formations[0].bars_to_projected_apex >= 5);
});
run('detects an ascending triangle', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.3, 'SUP'),
    line('RISING_RESISTANCE', 111.865, 0.005, 'RES')
  ], { mutate: f => { f.candles.forEach(c => { c.open=110;c.close=110;c.high=111;c.low=109; }); } });
  assert.equal(r.formations[0].pattern_type, 'ASCENDING_TRIANGLE');
});
// A near-flat positive slope is still a rising B2-H ray; flat classification
// is a separate B2-I threshold. Preserve the former invalid fixture as a rejection test.
run('blocks the former ascending-triangle fixture with contradictory ray orientation', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.3, 'SUP'),
    line('FALLING_RESISTANCE', 111.865, 0.005, 'RES')
  ], { mutate: f => { f.candles.forEach(c => { c.open=110;c.close=110;c.high=111;c.low=109; }); } });
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.admission.reasons[0].code, 'B2H_LINE_ORIENTATION_MISMATCH');
  assert.equal(r.formations.length, 0);
});
run('detects a descending triangle', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.005, 'SUP'),
    line('FALLING_RESISTANCE', 112.1, -0.3, 'RES')
  ], { mutate: f => { f.candles.forEach(c => { c.open=102;c.close=102;c.high=103;c.low=101; }); } });
  assert.equal(r.formations[0].pattern_type, 'DESCENDING_TRIANGLE');
});
run('detects a rising wedge', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP'),
    line('RISING_RESISTANCE', 111.1, 0.2, 'RES')
  ], { mutate: f => { f.candles.forEach(c => { c.open=115;c.close=115;c.high=116;c.low=114; }); } });
  assert.equal(r.formations[0].pattern_type, 'RISING_WEDGE');
});
run('detects a falling wedge', () => {
  const r = analyze([
    line('FALLING_SUPPORT', 100, -0.2, 'SUP'),
    line('FALLING_RESISTANCE', 112.5, -0.5, 'RES')
  ], { mutate: f => { f.candles.forEach(c => { c.open=96;c.close=96;c.high=97;c.low=95; }); } });
  assert.equal(r.formations[0].pattern_type, 'FALLING_WEDGE');
});
run('uses close, not wick, to distinguish a confirmed channel break', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP'),
    line('RISING_RESISTANCE', 110, 0.5, 'RES')
  ], { mutate: f => { f.candles[29].open=124;f.candles[29].close=125;f.candles[29].high=126;f.candles[29].low=123; } });
  assert.equal(r.channels[0].current_state, 'CLOSE_BREAK_ABOVE');
});
run('blocks a candle that is not final at the analysis cutoff', () => {
  const r = analyze([], { mutate: f => { f.candles[29].close_time_ms += 1; } });
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.admission.reasons[0].code, 'FUTURE_OR_UNFINALIZED_CANDLE');
});
run('blocks a B2-H line whose evidence becomes available after the cutoff', () => {
  const r = analyze([line('RISING_SUPPORT', 100, 0.5, 'SUP', { available_at_ms: 30 * HOUR + 501 })]);
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.admission.reasons[0].code, 'B2H_LINE_FUTURE_AVAILABILITY');
});
run('blocks a ray whose declared orientation contradicts its slope', () => {
  const r = analyze([line('RISING_SUPPORT', 100, -0.5, 'SUP')]);
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.admission.reasons[0].code, 'B2H_LINE_ORIENTATION_MISMATCH');
});
run('blocks B2-H provenance from another snapshot', () => {
  const r = analyze([line('RISING_SUPPORT', 100, 0.5, 'SUP', { input_snapshot_id: 'OTHER' })]);
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.admission.reasons[0].code, 'B2H_LINE_PROVENANCE_MISMATCH');
});
run('retains a broken resistance to report a confirmed close break', () => {
  const brokenAt = 30 * HOUR + 500;
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP'),
    line('RISING_RESISTANCE', 110, 0.5, 'RES', {
      state: 'BROKEN', last_event_available_at_ms: brokenAt,
      events: [{ type: 'CLOSE_THROUGH', available_at_ms: brokenAt }]
    })
  ]);
  assert.equal(r.channels.length, 1);
  assert.equal(r.channels[0].current_state, 'CLOSE_BREAK_ABOVE');
  assert.equal(r.channels[0].resistance_line_state, 'BROKEN');
  assert.equal(r.channels[0].evidence_available_at_ms, brokenAt);
});
run('ignores expired B2-H lines', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP'),
    line('RISING_RESISTANCE', 110, 0.5, 'RES', { state: 'EXPIRED' })
  ]);
  assert.equal(r.status, 'VALID');
  assert.equal(r.patterns.length, 0);
});
run('reports a reclaimed line state instead of hiding the channel', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP', {
      state: 'RECLAIMED', last_event_available_at_ms: 25 * HOUR + 500,
      events: [
        { type: 'CLOSE_THROUGH', available_at_ms: 20 * HOUR + 500 },
        { type: 'RECLAIM', available_at_ms: 25 * HOUR + 500 }
      ]
    }),
    line('RISING_RESISTANCE', 110, 0.5, 'RES')
  ]);
  assert.equal(r.channels.length, 1);
  assert.equal(r.channels[0].current_state, 'RECLAIMED');
});
run('does not count candles before both lines are fully observable', () => {
  const late = 27 * HOUR + 500;
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP', { available_at_ms: late }),
    line('RISING_RESISTANCE', 110, 0.5, 'RES', { available_at_ms: late })
  ]);
  assert.equal(r.status, 'VALID');
  assert.equal(r.channels.length, 0);
  assert.equal(r.diagnostics.rejected_pairs.INSUFFICIENT_COMMON_HISTORY, 1);
});
run('blocks a B2-H line event that becomes available after the cutoff', () => {
  const r = analyze([
    line('RISING_SUPPORT', 100, 0.5, 'SUP', {
      events: [{ type: 'CLOSE_THROUGH', available_at_ms: 30 * HOUR + 501 }]
    })
  ]);
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.admission.reasons[0].code, 'B2H_LINE_EVENT_FUTURE_OR_INVALID_AVAILABILITY');
});
run('pattern ID is stable and evidence visibility is not backdated', () => {
  const lines = [
    line('RISING_SUPPORT', 100, 0.5, 'SUP'),
    line('RISING_RESISTANCE', 110, 0.5, 'RES')
  ];
  const first = analyze(lines);
  const second = analyze(lines);
  assert.equal(first.channels[0].pattern_id, second.channels[0].pattern_id);
  assert.equal(first.channels[0].evidence_available_at_ms, 6 * HOUR + 500);
  assert.equal(first.channels[0].visible_at_ms, 30 * HOUR + 500);
});

console.log('B2-I tests: ' + passed + '/20 PASS');
if (passed !== 20) process.exitCode = 1;

'use strict';

const assert = require('node:assert/strict');
const { analyze } = require('../src/analysis/b2h-trendline-ray-engine.js');

const STEP = 3600000;
const LAG = 500;
const AS_OF = STEP * 21;
const POLICY = {
  version: 'b2h-trendline-ray-v1',
  b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0',
  b1_quality_policy_version: 'b1-quality-policy-2026-11-27-v1',
  b2a_engine_version: '2.0.0-b2a',
  b2a_policy_version: 'b2a-causal-swing-v1',
  b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  finality_safety_lag_ms: LAG,
  line_tolerance_pct: 0.002,
  min_anchor_separation_bars: 2,
  max_lines: 2
};
function pivot(id, type, price, bar, availableBar = bar + 3) {
  return {
    pivot_id: id, type, price,
    source_time_ms: bar * STEP,
    confirmed_at_ms: (availableBar - 1) * STEP,
    available_at_ms: (availableBar - 1) * STEP + LAG
  };
}
function makeInput() {
  const pivots = [
    pivot('low-1', 'SWING_LOW', 90, 2, 5),
    pivot('high-1', 'SWING_HIGH', 110, 4, 7),
    pivot('low-2', 'SWING_LOW', 98, 6, 9),
    pivot('high-2', 'SWING_HIGH', 115, 8, 11),
    pivot('low-3', 'SWING_LOW', 106, 10, 13),
    pivot('future-low', 'SWING_LOW', 114, 12, 30)
  ];
  const candles = [];
  for (let i = 0; i < 22; i++) {
    const line = 90 + (i - 2) * 2;
    candles.push({
      open_time_ms: i * STEP,
      close_time_ms: (i + 1) * STEP,
      open: line + 5, high: line + 7, low: line + 3,
      close: line + 5, volume_base: 1, volume_quote: 100,
      closed_state: 'TIME_DERIVED'
    });
  }
  const snapshotId = 'snapshot-BTCUSDT-1h';
  const snapshot = {
    contract_version: '1.1.0',
    snapshot_id: snapshotId,
    canonical_symbol: 'BTC/USDT',
    analysis_as_of_ms: AS_OF,
    candles_by_timeframe: { '1h': candles }
  };
  const quality = {
    status: 'VALID', snapshot_id: snapshotId, symbol: 'BTC/USDT',
    timeframe: '1h', analysis_as_of_ms: AS_OF,
    validator_version: '1.1.0',
    policy_version: POLICY.b1_quality_policy_version,
    checked_at_ms: AS_OF - 100
  };
  const common = {
    snapshot_id: snapshotId, symbol: 'BTC/USDT',
    timeframe: '1h', analysis_as_of_ms: AS_OF, status: 'VALID'
  };
  return {
    policy: { ...POLICY }, snapshot, quality_report: quality,
    timeframe: '1h', analysis_as_of_ms: AS_OF,
    b2a_result: {
      ...common, engine_version: POLICY.b2a_engine_version,
      policy_version: POLICY.b2a_policy_version, pivots
    },
    b2b_result: {
      ...common, engine_version: POLICY.b2b_engine_version,
      policy_version: POLICY.b2b_policy_version, sequence: pivots
    }
  };
}
let passed = 0;
function run(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; }
}

run('builds a rising support ray from two causally available swing lows', () => {
  const result = analyze(makeInput());
  assert.equal(result.status, 'VALID');
  assert.equal(result.trendlines.length, 1);
  assert.equal(result.trendlines[0].line_type, 'RISING_SUPPORT_RAY');
  assert.equal(result.trendlines[0].status, 'THIRD_TOUCH_CONFIRMED');
  assert.equal(result.trendlines[0].anchor_points[0].pivot_id, 'low-1');
  assert.equal(result.trendlines[0].anchor_points[1].pivot_id, 'low-2');
  assert.equal(result.trendlines[0].third_touch.pivot_id, 'low-3');
  assert.equal(result.trendlines[0].visible_from_ms, (8 * STEP) + LAG);
});
run('does not admit pivots or candles whose availability is after the cutoff', () => {
  const input = makeInput();
  const result = analyze(input);
  assert.equal(result.diagnostics.confirmed_pivot_count, 5);
  assert.equal(result.diagnostics.closed_candle_count, 20);
  assert.equal(result.trendlines[0].third_touch.pivot_id, 'low-3');
});
run('marks a ray broken only after a closed candle becomes available', () => {
  const input = makeInput();
  input.snapshot.candles_by_timeframe['1h'][12].close = 80;
  const result = analyze(input);
  assert.equal(result.trendlines[0].status, 'BROKEN');
  assert.equal(result.trendlines[0].broken_at_ms, 13 * STEP + LAG);
});
run('does not call a two-anchor line third-touch confirmed without a third pivot', () => {
  const input = makeInput();
  input.b2a_result.pivots = input.b2a_result.pivots.filter(p => p.pivot_id !== 'low-3');
  input.b2b_result.sequence = input.b2b_result.sequence.filter(p => p.pivot_id !== 'low-3');
  const result = analyze(input);
  assert.equal(result.trendlines[0].status, 'PROVISIONAL');
  assert.equal(result.trendlines[0].third_touch, null);
});
run('does not create an uptrend support ray from falling lows', () => {
  const input = makeInput();
  input.b2b_result.sequence = [
    pivot('low-a', 'SWING_LOW', 100, 2, 5),
    pivot('high-a', 'SWING_HIGH', 120, 4, 7),
    pivot('low-b', 'SWING_LOW', 95, 6, 9),
    pivot('high-b', 'SWING_HIGH', 125, 8, 11)
  ];
  const result = analyze(input);
  assert.equal(result.trendlines.length, 0);
});
run('blocks mismatched B1 scope and policy identity', () => {
  const input = makeInput();
  input.quality_report.snapshot_id = 'other-snapshot';
  assert.equal(analyze(input).admission.reasons[0].code, 'B1_SCOPE_MISMATCH');
  const other = makeInput();
  other.b2b_result.policy_version = 'unknown';
  assert.equal(analyze(other).admission.reasons[0].code, 'B2_SWING_POLICY_MISMATCH');
});
run('blocks invalid data quality and future analysis cutoff', () => {
  const input = makeInput();
  input.quality_report.status = 'STALE';
  assert.equal(analyze(input).admission.reasons[0].code, 'B1_NOT_VALID');
  const future = makeInput();
  future.analysis_as_of_ms += STEP;
  assert.equal(analyze(future).admission.reasons[0].code, 'ANALYSIS_CUTOFF_MISMATCH');
});
run('returns a valid empty result when there are not enough swing anchors', () => {
  const input = makeInput();
  input.b2b_result.sequence = [
    pivot('only-low', 'SWING_LOW', 90, 2, 5),
    pivot('high-only', 'SWING_HIGH', 110, 4, 7)
  ];
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.equal(result.trendlines.length, 0);
});
console.log('B2-H trendline ray tests: ' + passed + '/8 passed');

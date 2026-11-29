'use strict';

const assert = require('node:assert/strict');
const {
  evaluateAt, decisionFromBias, agreementMatrix, prefixCheck,
  makeSnapshot, REGIME_POLICY, LOCAL_RANGE_POLICY
} = require('../tools/market-regime-same-snapshot-replay.cjs');
const MarketRegimeEngine = require('../src/analysis/market-regime-engine.js');

function candle(i) {
  const close = 100 + i * 0.035 + Math.sin(i / 7) * 2.5;
  return {
    open_time_ms: (i + 1) * 3600000,
    close_time_ms: (i + 2) * 3600000,
    open: close - 0.2, high: close + 1.1, low: close - 1.1,
    close, volume_base: 100 + (i % 11) * 7,
    volume_quote: (100 + (i % 11) * 7) * close
  };
}
const rows = Array.from({ length: 501 }, (_, i) => candle(i));
const result = evaluateAt(rows, 499, 'BTCUSDT', '1h');
assert.equal(result.regime_status, 'VALID');
assert.equal(result.regime_v2_status, 'VALID');
assert.equal(result.analysis_window_closed_bars, 399);
assert.equal(result.analysis_as_of_ms, rows[499].close_time_ms + 500);
assert.equal(result.snapshot_id, 'BTCUSDT:1h:' + rows[499].open_time_ms);
assert.ok(['LONG','SHORT','WAIT'].includes(result.production_decision));
assert.ok(['LONG','SHORT','WAIT'].includes(result.regime_decision));
assert.ok(['UPTREND','DOWNTREND','RANGE','IMPULSE','TRANSITION','UNKNOWN'].includes(result.regime_label));
assert.ok(['UPTREND','DOWNTREND','RANGE','IMPULSE','TRANSITION','UNKNOWN'].includes(result.regime_v2_label));
assert.ok(['UP','DOWN','UNESTABLISHED'].includes(result.structure_state));
assert.equal(prefixCheck(rows, 499, 'BTCUSDT', '1h'), true);

assert.equal(decisionFromBias('BULLISH'), 'LONG');
assert.equal(decisionFromBias('BEARISH'), 'SHORT');
assert.equal(decisionFromBias('NEUTRAL'), 'WAIT');
assert.equal(decisionFromBias('NONE'), 'WAIT');

const matrix = agreementMatrix([
  { production_decision: 'LONG', regime_decision: 'LONG' },
  { production_decision: 'LONG', regime_decision: 'SHORT' },
  { production_decision: 'SHORT', regime_decision: 'SHORT' },
  { production_decision: 'WAIT', regime_decision: 'WAIT' }
]);
assert.equal(matrix.both_directional, 3);
assert.equal(matrix.directional_agreements, 2);
assert.equal(matrix.directional_conflicts, 1);
assert.equal(matrix.directional_agreement_rate, 0.6667);
assert.equal(matrix.matrix.WAIT.WAIT, 1);

// The legacy range gate requires UNESTABLISHED/NOT_PROVIDED structure.
// Local consolidation can detect a range while retaining UP/DOWN as macro context.
let previous = 120;
const rangeRows = Array.from({ length: 240 }, (_, i) => {
  const close = 120 + Math.sin(i * 1.7) * 0.45;
  const open = previous;
  const row = {
    open_time_ms: (i + 1) * 3600000,
    close_time_ms: (i + 2) * 3600000,
    open, high: Math.max(open, close) + 0.35,
    low: Math.min(open, close) - 0.35, close,
    volume_base: 100 + (i % 7), volume_quote: 10000 + (i % 7) * 100
  };
  previous = close;
  return row;
});
const rangeAsOf = rangeRows[rangeRows.length - 1].close_time_ms + 500;
const rangeSnapshotId = 'local-range-policy-fixture';
const { snapshot: rangeSnapshot, quality: rangeQuality } =
  makeSnapshot(rangeRows, 'BTCUSDT', '1h', rangeAsOf, rangeSnapshotId);
const upStructure = {
  engine_version: '2.1.0-b2c', policy_version: 'b2c-state-v2',
  status: 'VALID', snapshot_id: rangeSnapshotId, symbol: 'BTCUSDT',
  timeframe: '1h', analysis_as_of_ms: rangeAsOf, structure_state: 'UP',
  admission: { status: 'ADMITTED', snapshot_id: rangeSnapshotId }
};
const legacyRange = MarketRegimeEngine.analyze({
  policy: REGIME_POLICY, snapshot: rangeSnapshot, quality_report: rangeQuality,
  structure_result: upStructure, timeframe: '1h', analysis_as_of_ms: rangeAsOf
});
const localRange = MarketRegimeEngine.analyze({
  policy: LOCAL_RANGE_POLICY, snapshot: rangeSnapshot, quality_report: rangeQuality,
  structure_result: upStructure, timeframe: '1h', analysis_as_of_ms: rangeAsOf
});
assert.equal(legacyRange.status, 'VALID');
assert.equal(legacyRange.regime, 'TRANSITION');
assert.equal(localRange.status, 'VALID');
assert.equal(localRange.regime, 'RANGE');
assert.equal(localRange.directional_bias, 'NEUTRAL');
assert.ok(localRange.reasons.includes('LOCAL_EMA20_50_SPREAD_COMPRESSED'));
assert.ok(localRange.reasons.includes('MACRO_STRUCTURE_UP_CONTEXT'));

process.stdout.write('Market Regime same-snapshot replay tests PASS\\n');

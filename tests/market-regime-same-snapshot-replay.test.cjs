'use strict';

const assert = require('node:assert/strict');
const {
  evaluateAt, decisionFromBias, agreementMatrix, prefixCheck
} = require('../tools/market-regime-same-snapshot-replay.cjs');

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
assert.equal(result.analysis_window_closed_bars, 399);
assert.equal(result.analysis_as_of_ms, rows[499].close_time_ms + 500);
assert.equal(result.snapshot_id, 'BTCUSDT:1h:' + rows[499].open_time_ms);
assert.ok(['LONG','SHORT','WAIT'].includes(result.production_decision));
assert.ok(['LONG','SHORT','WAIT'].includes(result.regime_decision));
assert.ok(['UPTREND','DOWNTREND','RANGE','IMPULSE','TRANSITION','UNKNOWN'].includes(result.regime_label));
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

process.stdout.write('Market Regime same-snapshot replay tests PASS\n');

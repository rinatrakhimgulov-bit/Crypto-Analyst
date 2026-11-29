'use strict';

const assert = require('node:assert/strict');
const {
  ema, atr, validateRows, buildPrediction, evaluatePredictions,
  nonOverlapping, signedReturn
} = require('../tools/basic-baseline-historical-replay.cjs');

function candle(i, close, volume = 100) {
  return { open_time_ms: i * 3600000, close_time_ms: (i + 1) * 3600000,
    open: close, high: close + 2, low: close - 2, close,
    volume_base: volume, volume_quote: volume * close };
}

const values = Array.from({ length: 205 }, (_, i) => 100 + i);
const e20 = ema(values, 20);
assert.equal(e20.length, 205);
assert.equal(e20[18], null);
assert.ok(Math.abs(e20[19] - 109.5) < 1e-10);
assert.ok(e20[204] > e20[203]);

const candles = Array.from({ length: 220 }, (_, i) => candle(i, 100 + i));
const a = atr(candles, 14);
assert.equal(a[13], null);
assert.ok(Number.isFinite(a[14]));
assert.ok(a[14] > 0);

const clean = validateRows(candles, '1h');
assert.equal(clean.invalid, 0);
assert.equal(clean.duplicates, 0);
assert.equal(clean.gaps, 0);
assert.equal(clean.off_grid, 0);
const broken = candles.slice();
broken[50] = { ...broken[50], open_time_ms: broken[49].open_time_ms };
assert.equal(validateRows(broken, '1h').duplicates, 1);

const p = buildPrediction(candles, 219, '1h', 'BTCUSDT');
assert.equal(p.protocol, 'BASIC_BASELINE_PREDICTION_V1');
assert.equal(p.index, 219);
assert.equal(p.analysis_as_of_ms, candles[219].close_time_ms + 500);
assert.ok(['LONG', 'SHORT', 'WAIT'].includes(p.production_decision));
assert.ok(['LONG', 'SHORT', 'WAIT'].includes(p.comparator_without_volume));
assert.ok(['LONG', 'SHORT', 'WAIT'].includes(p.comparator_ema200_position));

const predictions = Array.from({ length: 8 }, (_, i) => ({
  index: i * 21, close: 100, atr14: 2,
  production_decision: i % 2 ? 'SHORT' : 'LONG',
  comparator_without_volume: i % 2 ? 'SHORT' : 'LONG',
  comparator_ema200_position: i % 2 ? 'SHORT' : 'LONG'
}));
const rows = Array.from({ length: 200 }, (_, i) => candle(i, 100 + i * 0.1));
const outcomes = evaluatePredictions(predictions, rows);
assert.equal(outcomes.production_decision.calls, 8);
assert.equal(outcomes.production_decision.long, 4);
assert.equal(outcomes.production_decision.short, 4);
assert.equal(outcomes.production_decision.horizons[5].n, 8);
assert.equal(nonOverlapping(predictions, 20).length, 8);
assert.equal(nonOverlapping(predictions, 21).length, 4);
assert.equal(signedReturn('LONG', 100, 102, 2), 1);
assert.equal(signedReturn('SHORT', 100, 98, 2), 1);
assert.equal(signedReturn('WAIT', 100, 102, 2), null);

process.stdout.write('Basic baseline historical replay unit tests PASS\n');

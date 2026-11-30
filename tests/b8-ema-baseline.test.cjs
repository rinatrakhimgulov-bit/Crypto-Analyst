'use strict';

const assert = require('node:assert/strict');
const { buildEmaSeries, lastAvailableIndex, directionAtAvailability } =
  require('../src/research/b8-ema-baseline.js');

const rows = [];
for (let i = 0; i < 180; i++) {
  const close = i < 90 ? 100 - i * 0.3 : 73 + (i - 90) * 0.65;
  rows.push({ close, close_time_ms: (i + 1) * 3600000 });
}
const ema = buildEmaSeries(rows);
assert.equal(ema[20].length, rows.length);
assert.equal(ema[50].length, rows.length);

function slowDirection(availableAtMs, lagMs = 500) {
  let index = -1;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].close_time_ms + lagMs <= availableAtMs) index = i;
    else break;
  }
  if (index < 49) return null;
  function calc(period) {
    const alpha = 2 / (period + 1);
    let value = rows[0].close;
    for (let i = 1; i <= index; i++) value = rows[i].close * alpha + value * (1 - alpha);
    return value;
  }
  const fast = calc(20), slow = calc(50);
  return fast > slow ? 'LONG' : fast < slow ? 'SHORT' : null;
}
for (const index of [0, 48, 49, 50, 89, 90, 120, 179]) {
  const cutoff = rows[index].close_time_ms + 500;
  assert.equal(lastAvailableIndex(rows, cutoff), index);
  assert.equal(directionAtAvailability(rows, ema, cutoff), slowDirection(cutoff),
    'precomputed EMA must match reference at candle index ' + index);
  assert.equal(lastAvailableIndex(rows, cutoff - 1), index - 1,
    'a candle must not be visible before its declared availability');
}
assert.equal(directionAtAvailability(rows, ema, rows[48].close_time_ms + 500), null,
  'EMA50 must not emit before its warm-up period');
const causalCutoff = rows[120].close_time_ms + 500;
const originalDirection = directionAtAvailability(rows, ema, causalCutoff);
const futureMutated = rows.map((row, index) => index > 120 ? { ...row, close: row.close * 10 } : { ...row });
const futureMutatedEma = buildEmaSeries(futureMutated);
assert.equal(directionAtAvailability(futureMutated, futureMutatedEma, causalCutoff), originalDirection,
  'future candle mutations must not change the EMA baseline at an earlier cutoff');
assert.throws(() => buildEmaSeries([]), /B8_EMA_ROWS_INVALID/);
assert.throws(() => lastAvailableIndex(rows, NaN), /B8_EMA_CUTOFF_INVALID/);
console.log('B8 EMA baseline: precomputed causal direction assertions PASS');

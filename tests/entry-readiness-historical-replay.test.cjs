'use strict';

const assert = require('node:assert/strict');
const { firstTouch, directionalReturn, median } = require('../tools/entry_readiness_historical_replay.cjs');

const candles = [
  { high: 110, low: 100, close: 105 },
  { high: 113, low: 104, close: 112 },
  { high: 114, low: 103, close: 108 },
  { high: 109, low: 101, close: 105 }
];
function run(name, fn) {
  try { fn(); process.stdout.write('PASS ' + name + '\n'); }
  catch (error) { process.stderr.write('FAIL ' + name + ': ' + error.message + '\n'); process.exitCode = 1; }
}
run('LONG opposing zone touched before invalidation', () => {
  assert.equal(firstTouch(candles, 0, 3, 'LONG', 98, 112), 'OPPOSING_ZONE_FIRST');
});
run('LONG structural invalidation touched first', () => {
  assert.equal(firstTouch(candles, 0, 3, 'LONG', 104, 115), 'STRUCTURAL_INVALIDATION_FIRST');
});
run('same candle double touch is marked ambiguous', () => {
  assert.equal(firstTouch(candles, 0, 1, 'LONG', 104, 112), 'AMBIGUOUS_SAME_CANDLE');
});
run('SHORT opposing zone touch is direction-aware', () => {
  assert.equal(firstTouch(candles, 0, 1, 'SHORT', 115, 104), 'OPPOSING_ZONE_FIRST');
});
run('swing-pivot references use their own outcome label', () => {
  assert.equal(firstTouch(candles, 0, 1, 'LONG', 100, 112, 'SWING_PIVOT_FIRST'), 'SWING_PIVOT_FIRST');
});
run('no boundary touch within horizon is reported', () => {
  assert.equal(firstTouch(candles, 0, 1, 'LONG', 95, 120), 'NEITHER_WITHIN_HORIZON');
});
run('directional return is normalized by ATR', () => {
  assert.equal(directionalReturn('LONG', 100, 104, 2), 2);
  assert.equal(directionalReturn('SHORT', 100, 96, 2), 2);
});
run('median handles odd, even and empty samples', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});
if (process.exitCode) process.exit(process.exitCode);

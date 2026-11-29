'use strict';

const assert = require('node:assert/strict');
const { firstTouch, directionalReturn, median, latestClosedIndex, nearestOpposingZone, findRollingExtreme } = require('../tools/entry_readiness_historical_replay.cjs');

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
run('higher-timeframe cutoff selects only a candle closed before the shared cutoff', () => {
  const rows = [{ close_time_ms: 1000 }, { close_time_ms: 2000 }, { close_time_ms: 3000 }];
  assert.equal(latestClosedIndex(rows, 2500), 1);
  assert.equal(latestClosedIndex(rows, 1499), -1);
});
run('nearest higher-timeframe LONG resistance ignores stale and wrong-side zones', () => {
  const zone = nearestOpposingZone({ zones: [
    { zone_id: 'stale', role: 'RESISTANCE', freshness_status: 'STALE', lower_bound: 101, upper_bound: 102 },
    { zone_id: 'far', role: 'RESISTANCE', freshness_status: 'AGING', is_active: false, lower_bound: 104, upper_bound: 105 },
    { zone_id: 'near', role: 'RESISTANCE', freshness_status: 'FRESH', is_active: true, lower_bound: 103, upper_bound: 104 },
    { zone_id: 'support', role: 'SUPPORT', freshness_status: 'FRESH', lower_bound: 98, upper_bound: 99 }
  ] }, 'LONG', 100);
  assert.equal(zone.zone_id, 'near');
});
run('nearest higher-timeframe SHORT support is the closest zone below price', () => {
  const zone = nearestOpposingZone({ zones: [
    { zone_id: 'far', role: 'SUPPORT', freshness_status: 'AGING', lower_bound: 94, upper_bound: 96 },
    { zone_id: 'near', role: 'SUPPORT', freshness_status: 'FRESH', lower_bound: 97, upper_bound: 98 },
    { zone_id: 'stale', role: 'SUPPORT', freshness_status: 'STALE', lower_bound: 99, upper_bound: 99.5 }
  ] }, 'SHORT', 100);
  assert.equal(zone.zone_id, 'near');
});
run('rolling LONG extreme uses only prior candles and finds the highest high', () => {
  const rows = [{ high: 105, low: 99 }, { high: 110, low: 97 }, { high: 108, low: 98 }, { high: 120, low: 90 }];
  assert.deepEqual(findRollingExtreme(rows, 3, 3, 'LONG'), { price: 110, index: 1, age_bars: 2 });
});
run('rolling SHORT extreme finds the lowest prior low', () => {
  const rows = [{ high: 105, low: 99 }, { high: 110, low: 95 }, { high: 108, low: 96 }, { high: 120, low: 90 }];
  assert.deepEqual(findRollingExtreme(rows, 3, 3, 'SHORT'), { price: 95, index: 1, age_bars: 2 });
});
run('rolling extreme requires the full lookback history', () => {
  assert.equal(findRollingExtreme([{ high: 10, low: 5 }], 0, 20, 'LONG'), null);
});
run('median handles odd, even and empty samples', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});
if (process.exitCode) process.exit(process.exitCode);

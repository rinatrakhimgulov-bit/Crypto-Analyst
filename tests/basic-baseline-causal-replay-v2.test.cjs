'use strict';

const assert = require('node:assert/strict');
const {
  ema, atr, computeIndicators, validateRows, classifyBaseline,
  forwardStats, collapseEpisodes, nonOverlappingEpisodes, prefixCheck
} = require('../tools/basic-baseline-causal-replay-v2.cjs');

function candle(i, close, volume = 100) {
  return { open_time_ms: (i + 1) * 3600000, close_time_ms: (i + 2) * 3600000,
    open: close, high: close + 2, low: close - 2, close,
    volume_base: volume, volume_quote: volume * close };
}
const values = Array.from({ length: 205 }, (_, i) => 100 + i);
const e20 = ema(values, 20);
assert.equal(e20[18], null);
assert.ok(Math.abs(e20[19] - 109.5) < 1e-10);
assert.ok(e20[204] > e20[203]);

const rows = Array.from({ length: 260 }, (_, i) => candle(i, 100 + i));
const atr14 = atr(rows, 14);
assert.equal(atr14[13], null);
assert.ok(Number.isFinite(atr14[14]));
assert.ok(atr14[14] > 0);
const integrity = validateRows(rows, '1h');
assert.equal(integrity.invalid, 0);
assert.equal(integrity.duplicates, 0);
assert.equal(integrity.gaps, 0);
assert.equal(integrity.off_grid, 0);
const corrupt = rows.slice();
corrupt[50] = { ...corrupt[50], open_time_ms: corrupt[49].open_time_ms };
assert.equal(validateRows(corrupt, '1h').duplicates, 1);

const indicators = computeIndicators(rows);
const p = classifyBaseline(rows, 259, indicators);
assert.equal(p.index, 259);
assert.equal(p.analysis_as_of_ms, rows[259].close_time_ms + 500);
assert.ok(['LONG','SHORT','WAIT'].includes(p.production_decision));
assert.ok(['LONG','SHORT','WAIT'].includes(p.comparator_simple_majority));
assert.equal(prefixCheck(rows, 259), true);

const futureRows = Array.from({ length: 30 }, (_, i) => ({
  ...candle(i, 100), high: i ? 104 : 101, low: i ? 96 : 99
}));
const event = { index: 0, close: 100, atr14: 2, direction: 'LONG' };
const stats = forwardStats(event, futureRows, 5);
assert.equal(stats.return_atr, 0);
assert.equal(stats.mfe_atr, 2);
assert.equal(stats.mae_atr, 2);
assert.equal(forwardStats({ ...event, direction: 'SHORT' }, futureRows, 5).mfe_atr, 2);

const sequence = [
  { index: 0, production_decision: 'LONG' },
  { index: 1, production_decision: 'LONG' },
  { index: 2, production_decision: 'LONG' },
  { index: 3, production_decision: 'WAIT' },
  { index: 4, production_decision: 'SHORT' },
  { index: 5, production_decision: 'SHORT' },
  { index: 6, production_decision: 'LONG' }
];
const episodes = collapseEpisodes(sequence, 'production_decision');
assert.deepEqual(episodes.map(x => [x.direction, x.first_index, x.length]),
  [['LONG',0,3],['SHORT',4,2],['LONG',6,1]]);
assert.equal(nonOverlappingEpisodes(episodes, 5).length, 2);

process.stdout.write('Basic baseline causal replay v2 unit tests PASS\n');

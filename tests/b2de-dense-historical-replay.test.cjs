'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  firstIndexAfter, summarize, summarizeZoneOutcome, directionalReturns
} = require('../tools/b2de_dense_historical_replay.cjs');

test('firstIndexAfter returns the first candle opening at or after the cutoff', () => {
  const rows = [1000, 2000, 3000].map(open_time_ms => ({ open_time_ms }));
  assert.equal(firstIndexAfter(rows, 2000), 1);
  assert.equal(firstIndexAfter(rows, 2500), 2);
  assert.equal(firstIndexAfter(rows, 4000), 3);
});

test('zone outcome uses only candles after the availability index', () => {
  const rows = [
    { low: 99, high: 101, close: 100, close_time_ms: 1000 },
    { low: 99, high: 102, close: 100, close_time_ms: 2000 },
    { low: 94, high: 100, close: 95, close_time_ms: 3000 }
  ];
  const zone = { role: 'SUPPORT', lower_bound: 96, upper_bound: 98 };
  const result = summarizeZoneOutcome(zone, rows, 0);
  assert.equal(result.first_touch.bars_after_availability, 2);
  assert.equal(result.first_touch.outcome, 'CLOSE_BREAK_ON_FIRST_TOUCH');
});

test('directional returns are direction-adjusted and horizon-censored', () => {
  const rows = Array.from({ length: 22 }, (_, i) => ({ close: 100 + i }));
  const event = { direction: 'BULLISH', breaking_candle_close: 100 };
  const result = directionalReturns(event, rows, 0);
  assert.equal(result[5], 5);
  assert.equal(result[10], 10);
  assert.equal(result[20], 20);
  const short = directionalReturns(event, rows.slice(0, 8), 0);
  assert.equal(short[5], 5);
  assert.equal(short[10], null);
});

test('summary reports sample size and positive rate without dropping negatives', () => {
  assert.deepEqual(summarize([2, -1, 0, null]), {
    n: 3, positive: 1, positive_rate: 0.333333,
    mean_pct: 0.333333, median_pct: 0
  });
});

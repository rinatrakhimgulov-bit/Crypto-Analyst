'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  firstIndexAfter, firstCandleAvailableAfter, parseNormalizedCsv, summarize, summarizeZoneOutcome, directionalReturns
} = require('../tools/b2de_dense_historical_replay.cjs');

test('firstIndexAfter returns the first candle opening at or after the cutoff', () => {
  const rows = [1000, 2000, 3000].map(open_time_ms => ({ open_time_ms }));
  assert.equal(firstIndexAfter(rows, 2000), 1);
  assert.equal(firstIndexAfter(rows, 2500), 2);
  assert.equal(firstIndexAfter(rows, 4000), 3);
});

test('retest confirmation entry is the next candle after confirmation finality', () => {
  const rows = [1000, 2000, 3000, 4000].map(close_time_ms => ({ close_time_ms }));
  // Confirmation is available at 2500; candle 2000 is the confirmation candle.
  assert.equal(firstCandleAvailableAfter(rows, 2500), 2);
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

test('normalized Binance CSV parser preserves OHLCV and rejects gaps', () => {
  const step = 3600000;
  const base = 1700000000000 - (1700000000000 % step);
  const csv = [
    'open_time,open,high,low,close,volume,turnover',
    [base, 100, 102, 99, 101, 10, 1010].join(','),
    [base + step, 101, 103, 100, 102, 11, 1122].join(',')
  ].join('\n');
  const parsed = parseNormalizedCsv(csv, '1h');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].volume_base, 10);
  assert.equal(parsed.rows[1].volume_quote, 1122);
  const broken = csv.replace(String(base + step), String(base + 2 * step));
  assert.throws(() => parseNormalizedCsv(broken, '1h'), /INTEGRITY_FAILED/);
});

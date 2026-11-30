'use strict';

function buildEmaSeries(rows, periods = [20, 50]) {
  if (!Array.isArray(rows) || rows.length < 1 ||
      rows.some(row => !row || !Number.isFinite(row.close) || row.close <= 0 ||
        !Number.isSafeInteger(row.close_time_ms))) {
    throw new Error('B8_EMA_ROWS_INVALID');
  }
  if (!Array.isArray(periods) || !periods.length ||
      periods.some(period => !Number.isSafeInteger(period) || period < 2)) {
    throw new Error('B8_EMA_PERIODS_INVALID');
  }
  const output = {};
  for (const period of periods) {
    const alpha = 2 / (period + 1);
    const values = new Array(rows.length);
    let value = rows[0].close;
    values[0] = value;
    for (let i = 1; i < rows.length; i++) {
      value = rows[i].close * alpha + value * (1 - alpha);
      values[i] = value;
    }
    output[period] = values;
  }
  return output;
}

function lastAvailableIndex(rows, availableAtMs, lagMs = 500) {
  if (!Array.isArray(rows) || !Number.isSafeInteger(availableAtMs) ||
      !Number.isSafeInteger(lagMs) || lagMs < 0) {
    throw new Error('B8_EMA_CUTOFF_INVALID');
  }
  let low = 0, high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (rows[mid].close_time_ms + lagMs <= availableAtMs) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

function directionAtAvailability(rows, emaSeries, availableAtMs, options = {}) {
  const fastPeriod = options.fastPeriod == null ? 20 : options.fastPeriod;
  const slowPeriod = options.slowPeriod == null ? 50 : options.slowPeriod;
  const lagMs = options.lagMs == null ? 500 : options.lagMs;
  if (!emaSeries || !Array.isArray(emaSeries[fastPeriod]) ||
      !Array.isArray(emaSeries[slowPeriod]) ||
      emaSeries[fastPeriod].length !== rows.length ||
      emaSeries[slowPeriod].length !== rows.length) {
    throw new Error('B8_EMA_SERIES_INVALID');
  }
  const index = lastAvailableIndex(rows, availableAtMs, lagMs);
  if (index < slowPeriod - 1) return null;
  const fast = emaSeries[fastPeriod][index];
  const slow = emaSeries[slowPeriod][index];
  return fast > slow ? 'LONG' : fast < slow ? 'SHORT' : null;
}

function ema200TrendDirectionAtAvailability(rows, emaSeries, availableAtMs, options = {}) {
  const period = options.period == null ? 200 : options.period;
  const lagMs = options.lagMs == null ? 500 : options.lagMs;
  if (!Number.isSafeInteger(period) || period < 2 ||
      !emaSeries || !Array.isArray(emaSeries[period]) ||
      emaSeries[period].length !== rows.length) {
    throw new Error('B8_EMA200_SERIES_INVALID');
  }
  const index = lastAvailableIndex(rows, availableAtMs, lagMs);
  if (index < period - 1) return null;
  const currentEma = emaSeries[period][index];
  const previousEma = emaSeries[period][index - 1];
  const close = rows[index].close;
  if (close > currentEma && currentEma > previousEma) return 'LONG';
  if (close < currentEma && currentEma < previousEma) return 'SHORT';
  return null;
}

module.exports = {
  buildEmaSeries, lastAvailableIndex, directionAtAvailability,
  ema200TrendDirectionAtAvailability
};

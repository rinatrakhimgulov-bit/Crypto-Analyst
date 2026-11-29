'use strict';
const assert = require('node:assert/strict');
const {
  buildDataset, measureOutcome, summarizeOutcomes, replaySeries,
  loadProductionEngine, WINDOW_BARS, SCORE_WARMUP_BARS
} = require('../tools/basic_baseline_historical_replay.cjs');

const step = 3600000;
function trendRows(count = 500) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i * 0.5;
    const open = close - 0.1;
    return {
      open_time_ms: i * step,
      close_time_ms: (i + 1) * step,
      open, high: close + 0.4, low: open - 0.4, close,
      volume_base: 100, volume_quote: close * 100
    };
  });
}
const rows = trendRows();
const prefix = rows.slice(0, WINDOW_BARS);
const dataset = buildDataset(prefix, 'BTCUSDT', '1h');
assert.equal(dataset.closedCandles.length, WINDOW_BARS);
assert.equal(dataset.canonicalSnapshot.analysis_as_of_ms, prefix[prefix.length - 1].close_time_ms + 500);
assert.equal(dataset.qualityReport.status, 'VALID');
assert.equal(dataset.canonicalSnapshot.candles_by_timeframe['1h'].length, WINDOW_BARS);

const long = measureOutcome([
  { close: 100, high: 101, low: 99 },
  { close: 102, high: 106, low: 99 },
  { close: 104, high: 106, low: 101 }
], 0, 2, 'LONG', 2);
assert.deepEqual(long, { directional_return_atr: 2, mae_atr: 0.5, mfe_atr: 3 });

const short = measureOutcome([
  { close: 100, high: 101, low: 99 },
  { close: 98, high: 106, low: 96 },
  { close: 96, high: 103, low: 94 }
], 0, 2, 'SHORT', 2);
assert.deepEqual(short, { directional_return_atr: 2, mae_atr: 3, mfe_atr: 3 });

const summary = summarizeOutcomes([long, short]);
assert.equal(summary.n, 2);
assert.equal(summary.positive_rate, 1);
assert.equal(summary.median_directional_return_atr, 2);

const engine = loadProductionEngine();
const replay = replaySeries(rows, {
  symbol: 'BTCUSDT', timeframe: '1h'
}, engine);
assert.equal(replay.snapshot_count, rows.length - SCORE_WARMUP_BARS + 1);
assert.equal(replay.baseline_parity_mismatches, 0);
assert.equal(replay.prefix_violations, 0);
assert.equal(replay.max_input_bars, WINDOW_BARS);
assert.equal(replay.production_ema200_available_count, replay.snapshot_count);
assert.equal(replay.audit_ema200_available_count, replay.snapshot_count);
assert.equal(replay.baselines.ema200_production_window['10'].n > 0, true);
assert.equal(replay.baselines.ema200_full_history['10'].n > 0, true);
assert.equal(replay.signal_episodes.total, 1);
assert.equal(replay.signal_episodes.long, 1);
assert.equal(replay.signal_appearances, replay.snapshot_count);
assert.equal(replay.outcomes.first_signal_per_episode['5'].n, 1);
assert.equal(replay.outcomes.first_signal_per_episode['10'].n, 1);
assert.equal(replay.outcomes.first_signal_per_episode['20'].n, 1);
process.stdout.write('PASS baseline replay dataset, forward-return/MAE/MFE labels, rolling-prefix and episode helpers\n');

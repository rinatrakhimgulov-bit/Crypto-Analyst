'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const report = JSON.parse(fs.readFileSync('basic_baseline_historical_replay_report.json', 'utf8'));
assert.equal(report.report_version, 'basic-baseline-historical-replay-v1');
assert.equal(report.dataset.commit, '9ca04178df06ce649f00779a49e11094fe5b1c70');
assert.deepEqual(Object.keys(report.series).sort(), ['BTCUSDT', 'ETHUSDT']);
assert.deepEqual(report.methodology.horizons_bars, [5, 10, 20]);
assert.equal(report.methodology.sample_stride_bars, 21);
assert.equal(report.methodology.no_shared_horizon_windows, true);
assert.equal(report.methodology.predictions_sealed_before_labels, true);

const strategies = ['production_decision', 'comparator_without_volume', 'comparator_ema200_position'];
const totals = Object.fromEntries(strategies.map(s => [s, { calls: 0, long: 0, short: 0, wait: 0, total_predictions: 0 }]));
let seriesCount = 0;
for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
  assert.deepEqual(Object.keys(report.series[symbol]).sort(), ['1d', '1h', '4h']);
  for (const timeframe of ['1h', '4h', '1d']) {
    const series = report.series[symbol][timeframe];
    seriesCount++;
    assert.equal(series.symbol, symbol);
    assert.equal(series.timeframe, timeframe);
    assert.equal(series.source.integrity.invalid, 0);
    assert.equal(series.source.integrity.duplicates, 0);
    assert.equal(series.source.integrity.gaps, 0);
    assert.equal(series.source.integrity.off_grid, 0);
    assert.ok(series.prediction_count > 0);
    assert.equal(series.prediction_seal.future_labels_joined, false);
    assert.equal(series.prediction_seal.prediction_count, series.prediction_count);
    const bytes = fs.readFileSync(series.prediction_seal.prediction_file);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),
      series.prediction_seal.predictions_sha256);
    const payload = JSON.parse(bytes.toString('utf8'));
    assert.equal(payload.predictions.length, series.prediction_count);
    for (let i = 0; i < payload.predictions.length; i++) {
      const p = payload.predictions[i];
      assert.ok(p.analysis_as_of_ms <= p.candle_open_time_ms + ({ '1h': 3600000, '4h': 14400000, '1d': 86400000 })[timeframe] + 500);
      assert.ok(p.ema200 === null || Number.isFinite(p.ema200));
      if (i) assert.ok(p.index - payload.predictions[i - 1].index >= 21);
      assert.ok(['LONG', 'SHORT', 'WAIT'].includes(p.production_decision));
      assert.ok(['LONG', 'SHORT', 'WAIT'].includes(p.comparator_without_volume));
      assert.ok(['LONG', 'SHORT', 'WAIT'].includes(p.comparator_ema200_position));
    }
    for (const strategy of strategies) {
      const m = series.outcomes[strategy];
      assert.equal(m.calls + m.wait, series.prediction_count);
      assert.equal(m.long + m.short, m.calls);
      assert.ok(m.coverage >= 0 && m.coverage <= 1);
      for (const h of [5, 10, 20]) {
        assert.ok(Number.isSafeInteger(m.horizons[h].n));
        assert.ok(m.horizons[h].n <= m.calls);
        if (m.horizons[h].n) {
          assert.ok(Number.isFinite(m.horizons[h].median_directional_return_atr));
          assert.ok(m.horizons[h].positive_rate >= 0 && m.horizons[h].positive_rate <= 1);
        }
      }
      totals[strategy].calls += m.calls;
      totals[strategy].long += m.long;
      totals[strategy].short += m.short;
      totals[strategy].wait += m.wait;
      totals[strategy].total_predictions += series.prediction_count;
    }
    for (const h of [5, 10, 20]) {
      assert.equal(series.non_overlapping_prediction_count_by_horizon[h], series.prediction_count);
    }
  }
}
assert.equal(seriesCount, 6);
for (const strategy of strategies) {
  const aggregate = report.aggregate.strategies[strategy];
  assert.equal(aggregate.calls, totals[strategy].calls);
  assert.equal(aggregate.long, totals[strategy].long);
  assert.equal(aggregate.short, totals[strategy].short);
  assert.equal(aggregate.wait, totals[strategy].wait);
  assert.equal(aggregate.total_predictions, totals[strategy].total_predictions);
  assert.equal(aggregate.calls + aggregate.wait, aggregate.total_predictions);
  for (const h of [5, 10, 20]) {
    const outcome = aggregate.horizons[h];
    assert.ok(Number.isSafeInteger(outcome.n));
    assert.ok(outcome.n <= aggregate.calls);
    if (outcome.n) {
      assert.ok(Number.isFinite(outcome.median_directional_return_atr));
      assert.ok(outcome.positive_rate >= 0 && outcome.positive_rate <= 1);
    }
  }
}
assert.ok(report.methodology.limitations.some(x => x.includes('not a current 2026 regime holdout')));
assert.ok(report.methodology.limitations.some(x => x.includes('not an independent blind holdout')));
process.stdout.write('Basic baseline historical replay report validation PASS\n');

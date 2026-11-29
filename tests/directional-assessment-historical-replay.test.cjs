'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');

const report = JSON.parse(fs.readFileSync('directional_assessment_historical_replay_report.json', 'utf8'));
assert.equal(report.report_version, 'r3-directional-assessment-historical-replay-v2');
assert.ok(report.engine_version.startsWith('1.0.0-directional-assessment'));
assert.equal(report.methodology.sample_stride_bars, 21);
assert.deepEqual(report.methodology.evaluation_window_days_by_timeframe, { '1h': 120, '4h': 240, '1d': 365 });
assert.equal(report.methodology.no_shared_horizon_windows, true);
assert.equal(report.methodology.predictions_sealed_before_labels, true);
assert.equal(report.prediction_seals.length, 6);
assert.deepEqual(report.methodology.horizons_bars, [5, 10, 20]);
assert.ok(report.methodology.overlap.includes('not an independent holdout'));
assert.ok(report.limitations.some(item => item.includes('not a clean holdout')));

const symbols = Object.keys(report.series);
assert.deepEqual(symbols.sort(), ['BTCUSDT', 'ETHUSDT']);
let totalSnapshots = 0;
let totalBlocked = 0;
for (const symbol of symbols) {
  assert.deepEqual(Object.keys(report.series[symbol]).sort(), ['1d', '1h', '4h']);
  for (const timeframe of ['1h', '4h', '1d']) {
    const series = report.series[symbol][timeframe];
    assert.equal(series.symbol, symbol);
    assert.equal(series.canonical_symbol, symbol.replace(/(USDT|USDC)$/, '/$1'));
    assert.equal(series.source.venue, 'Bybit USDT-M perpetual historical archive');
    assert.equal(series.source.integrity.invalid, 0);
    assert.equal(series.source.integrity.duplicates, 0);
    assert.equal(series.source.integrity.gaps, 0);
    assert.equal(series.source.integrity.offGrid, 0);
    const metrics = series.metrics;
    const seal = series.prediction_seal;
    assert.equal(seal.future_labels_joined, false);
    assert.ok(seal.prediction_count > 0);
    const predictionBytes = fs.readFileSync(seal.prediction_file);
    assert.equal(crypto.createHash('sha256').update(predictionBytes).digest('hex'), seal.predictions_sha256);
    const predictionPayload = JSON.parse(predictionBytes.toString('utf8'));
    const predictionIndices = predictionPayload.predictions.map(item => item.end_index);
    assert.equal(predictionIndices.length, seal.prediction_count);
    for (let i = 1; i < predictionIndices.length; i++) {
      assert.ok(predictionIndices[i] - predictionIndices[i - 1] >= 21);
    }
    assert.ok(metrics.snapshots > 0);
    assert.equal(metrics.blocked, 0);
    assert.equal(metrics.biases.UP + metrics.biases.DOWN + metrics.biases.NO_CLEAR_EDGE, metrics.snapshots);
    assert.ok(metrics.directional_coverage >= 0 && metrics.directional_coverage <= 1);
    for (const horizon of [5, 10, 20]) {
      for (const group of [metrics.r3_directional_outcomes, metrics.regime_only_baseline_outcomes]) {
        assert.ok(Number.isSafeInteger(group[horizon].n));
        assert.ok(group[horizon].n >= 0);
        if (group[horizon].n) {
          assert.ok(Number.isFinite(group[horizon].median_directional_return_atr));
          assert.ok(group[horizon].positive_rate >= 0 && group[horizon].positive_rate <= 1);
        }
      }
      assert.ok(Array.isArray(series.raw_outcomes.r3[horizon]));
      assert.equal(series.raw_outcomes.r3[horizon].length, metrics.r3_directional_outcomes[horizon].n);
      assert.ok(Array.isArray(series.raw_outcomes.regime_only_matched[horizon]));
      assert.equal(series.raw_outcomes.regime_only_matched[horizon].length,
        metrics.regime_only_matched_baseline_outcomes[horizon].n);
      assert.ok(Array.isArray(series.raw_outcomes.r3_matched[horizon]));
      assert.equal(series.raw_outcomes.r3_matched[horizon].length,
        metrics.r3_matched_directional_outcomes[horizon].n);
      assert.equal(metrics.r3_matched_directional_outcomes[horizon].n,
        metrics.regime_only_matched_baseline_outcomes[horizon].n);
      assert.ok(Array.isArray(series.raw_outcomes.r3_regime_neutral[horizon]));
      assert.equal(series.raw_outcomes.r3_regime_neutral[horizon].length,
        metrics.r3_regime_neutral_outcomes[horizon].n);
      assert.ok(metrics.regime_only_matched_baseline_outcomes[horizon].n <= metrics.r3_directional_outcomes[horizon].n);
    }
    totalSnapshots += metrics.snapshots;
    totalBlocked += metrics.blocked;
  }
}
assert.equal(report.aggregate.series_count, 6);
assert.equal(report.aggregate.snapshots, totalSnapshots);
assert.equal(report.aggregate.blocked, totalBlocked);
assert.equal(totalBlocked, 0);
assert.ok(Number.isFinite(report.aggregate.directional_coverage));
assert.ok(report.aggregate.directional_coverage >= 0 && report.aggregate.directional_coverage <= 1);
assert.ok(Number.isFinite(report.aggregate.matched_baseline_call_coverage));
assert.ok(report.aggregate.matched_baseline_call_coverage >= 0 && report.aggregate.matched_baseline_call_coverage <= 1);
assert.ok(report.aggregate.regime_only_matched_calls <= report.aggregate.biases.UP + report.aggregate.biases.DOWN);
assert.equal(report.aggregate.regime_only_matched_calls + report.aggregate.regime_neutral_on_r3_calls,
  report.aggregate.biases.UP + report.aggregate.biases.DOWN);
assert.equal(report.aggregate.regime_direction_agreement_calls + report.aggregate.regime_direction_conflict_calls,
  report.aggregate.regime_only_matched_calls);
assert.equal(report.aggregate.r3_regime_neutral_calls, report.aggregate.regime_neutral_on_r3_calls);
assert.ok(Number.isFinite(report.aggregate.regime_direction_agreement_rate));
assert.ok(report.aggregate.regime_direction_agreement_rate >= 0 && report.aggregate.regime_direction_agreement_rate <= 1);
assert.equal(report.aggregate.directional_coverage, Number(((report.aggregate.biases.UP + report.aggregate.biases.DOWN) / report.aggregate.snapshots).toFixed(4)));
for (const horizon of [5, 10, 20]) {
  assert.ok(Number.isSafeInteger(report.aggregate.r3_directional_outcomes[horizon].n));
  assert.ok(Number.isSafeInteger(report.aggregate.regime_only_baseline_outcomes[horizon].n));
  assert.ok(Number.isSafeInteger(report.aggregate.regime_only_matched_baseline_outcomes[horizon].n));
  assert.ok(Number.isSafeInteger(report.aggregate.r3_matched_directional_outcomes[horizon].n));
  assert.ok(Number.isSafeInteger(report.aggregate.r3_regime_neutral_outcomes[horizon].n));
  assert.equal(report.aggregate.regime_only_matched_baseline_outcomes[horizon].n,
    report.aggregate.r3_matched_directional_outcomes[horizon].n);
  assert.ok(report.aggregate.regime_only_matched_baseline_outcomes[horizon].n <= report.aggregate.r3_directional_outcomes[horizon].n);
}
process.stdout.write('R3 historical replay report validation PASS\n');

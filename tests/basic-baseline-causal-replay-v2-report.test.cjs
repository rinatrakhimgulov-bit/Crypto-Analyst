'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');

const report = JSON.parse(fs.readFileSync('basic_baseline_causal_replay_v2_report.json', 'utf8'));
assert.equal(report.report_version, 'basic-baseline-causal-replay-v2');
assert.equal(report.dataset.commit, '9ca04178df06ce649f00779a49e11094fe5b1c70');
assert.deepEqual(Object.keys(report.series).sort(), ['BTCUSDT','ETHUSDT']);
assert.deepEqual(report.methodology.horizons_bars, [5,10,20]);
assert.equal(report.methodology.sample_stride_bars, 1);
assert.equal(report.methodology.production_history_window.raw_api_request_bars, 400);
assert.equal(report.methodology.production_history_window.expected_closed_bars_after_forming_candle_exclusion, 399);
assert.equal(report.methodology.analysis_window_closed_bars, 399);
assert.equal(report.methodology.predictions_sealed_before_labels, true);
assert.equal(report.methodology.prefix_invariance_checks_per_series, 3);

const strategies = ['production_decision','comparator_without_volume','comparator_ema50_trend',
  'comparator_ema200_trend','comparator_simple_majority'];
let count = 0;
for (const symbol of ['BTCUSDT','ETHUSDT']) {
  assert.deepEqual(Object.keys(report.series[symbol]).sort(), ['1d','1h','4h']);
  for (const timeframe of ['1h','4h','1d']) {
    const s = report.series[symbol][timeframe];
    count++;
    assert.equal(s.source.integrity.invalid, 0);
    assert.equal(s.source.integrity.duplicates, 0);
    assert.equal(s.source.integrity.gaps, 0);
    assert.equal(s.source.integrity.off_grid, 0);
    assert.ok(s.prediction_count > 0);
    assert.equal(s.prediction_seal.future_labels_joined, false);
    assert.equal(s.prediction_seal.analysis_window_closed_bars, 399);
    assert.equal(s.prediction_seal.prediction_count, s.prediction_count);
    assert.equal(s.prefix_invariance_checks.length, 3);
    assert.ok(s.prefix_invariance_checks.every(x => x.pass));
    assert.equal(s.decision_distribution.LONG + s.decision_distribution.SHORT +
      s.decision_distribution.WAIT, s.prediction_count);
    const bytes = fs.readFileSync(s.prediction_seal.prediction_file);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),
      s.prediction_seal.predictions_sha256);
    const payload = JSON.parse(bytes.toString('utf8'));
    assert.equal(payload.predictions.length, s.prediction_count);
    assert.equal(payload.analysis_window_raw_bars, 400);
    assert.equal(payload.analysis_window_closed_bars, 399);
    for (let i = 1; i < payload.predictions.length; i++) {
      assert.equal(payload.predictions[i].index, payload.predictions[i - 1].index + 1);
    }
    for (const strategy of strategies) {
      const m = s.strategies[strategy];
      assert.ok(m.signal_appearances >= m.directional_episodes);
      assert.equal(m.long_episodes + m.short_episodes, m.directional_episodes);
      for (const h of [5,10,20]) {
        assert.ok(Number.isSafeInteger(m.appearance_outcomes[h].n));
        assert.ok(Number.isSafeInteger(m.episode_outcomes[h].n));
        assert.ok(Number.isSafeInteger(m.non_overlapping_episode_count_by_horizon[h]));
        assert.ok(m.non_overlapping_episode_count_by_horizon[h] <= m.directional_episodes);
        for (const group of [m.appearance_outcomes[h],m.episode_outcomes[h],m.non_overlapping_episode_outcomes[h]]) {
          if (group.n) {
            assert.ok(Number.isFinite(group.median_directional_return_atr));
            assert.ok(Number.isFinite(group.median_mfe_atr));
            assert.ok(Number.isFinite(group.median_mae_atr));
            assert.ok(group.positive_rate >= 0 && group.positive_rate <= 1);
          }
        }
      }
    }
    assert.ok(Object.values(s.wait_reason_counts).reduce((a,b)=>a+b,0) <= s.prediction_count);
  }
}
assert.equal(count, 6);
assert.equal(report.aggregate.series_count, 6);
for (const strategy of strategies) {
  const a = report.aggregate.strategies[strategy];
  assert.ok(a.signal_appearances >= a.directional_episodes);
  for (const h of [5,10,20]) {
    assert.ok(Number.isSafeInteger(a.horizons[h].appearances.n));
    assert.ok(Number.isSafeInteger(a.horizons[h].episodes.n));
  }
}
assert.ok(report.methodology.limitations.some(x => x.includes('not a current 2026')));
assert.ok(report.methodology.limitations.some(x => x.includes('not an independent blind holdout')));
process.stdout.write('Basic baseline causal replay v2 report validation PASS\n');

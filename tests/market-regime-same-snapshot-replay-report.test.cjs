'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');

const report = JSON.parse(fs.readFileSync('market_regime_same_snapshot_replay_report.json', 'utf8'));
const baselineReport = JSON.parse(fs.readFileSync('basic_baseline_causal_replay_v2_report.json', 'utf8'));
assert.equal(report.report_version, 'market-regime-same-snapshot-replay-v1');
assert.equal(report.dataset.commit, '9ca04178df06ce649f00779a49e11094fe5b1c70');
assert.equal(report.methodology.snapshot_scope.includes('399-candle'), true);
assert.equal(report.methodology.finality_safety_lag_ms, 500);
assert.equal(report.methodology.policy_variants.local_consolidation, 'market-regime-policy-v2-local-consolidation');
assert.equal(report.methodology.policy_variants.local_range_mode, 'LOCAL_CONSOLIDATION_V2');
assert.equal(report.methodology.predictions_sealed_before_labels, true);
assert.deepEqual(Object.keys(report.series).sort(), ['BTCUSDT','ETHUSDT']);

let seriesCount = 0, totalPredictions = 0;
const matrix = { LONG: { LONG: 0, SHORT: 0, WAIT: 0 },
  SHORT: { LONG: 0, SHORT: 0, WAIT: 0 },
  WAIT: { LONG: 0, SHORT: 0, WAIT: 0 } };
const matrixV2 = { LONG: { LONG: 0, SHORT: 0, WAIT: 0 },
  SHORT: { LONG: 0, SHORT: 0, WAIT: 0 },
  WAIT: { LONG: 0, SHORT: 0, WAIT: 0 } };
for (const symbol of ['BTCUSDT','ETHUSDT']) {
  assert.deepEqual(Object.keys(report.series[symbol]).sort(), ['1d','1h','4h']);
  for (const timeframe of ['1h','4h','1d']) {
    const s = report.series[symbol][timeframe];
    seriesCount++;
    totalPredictions += s.prediction_count;
    assert.equal(s.source.integrity.invalid, 0);
    assert.equal(s.source.integrity.duplicates, 0);
    assert.equal(s.source.integrity.gaps, 0);
    assert.equal(s.source.integrity.off_grid, 0);
    assert.equal(s.analysis_window_raw_bars, 400);
    assert.equal(s.analysis_window_closed_bars, 399);
    assert.equal(s.prediction_seal.future_labels_joined, false);
    assert.equal(s.prediction_seal.prediction_count, s.prediction_count);
    assert.equal(s.prefix_invariance_checks.length, 3);
    assert.ok(s.prefix_invariance_checks.every(x => x.pass));
    const bytes = fs.readFileSync(s.prediction_seal.prediction_file);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),
      s.prediction_seal.predictions_sha256);
    const payload = JSON.parse(bytes.toString('utf8'));
    assert.equal(payload.analysis_window_closed_bars, 399);
    assert.equal(payload.policy_versions.market_regime_local_range,
      'market-regime-policy-v2-local-consolidation');
    assert.equal(payload.predictions.length, s.prediction_count);
    for (let i = 0; i < payload.predictions.length; i++) {
      const p = payload.predictions[i];
      assert.equal(p.regime_status, 'VALID');
      assert.equal(p.regime_v2_status, 'VALID');
      assert.equal(p.analysis_window_closed_bars, 399);
      assert.ok(Number.isFinite(p.close));
      assert.ok(Number.isFinite(p.atr14) && p.atr14 > 0);
      assert.ok(['LONG','SHORT','WAIT'].includes(p.production_decision));
      assert.ok(['LONG','SHORT','WAIT'].includes(p.regime_decision));
      assert.ok(['LONG','SHORT','WAIT'].includes(p.regime_v2_decision));
      assert.ok(['UPTREND','DOWNTREND','RANGE','IMPULSE','TRANSITION','UNKNOWN'].includes(p.regime_v2_label));
      assert.ok(['UP','DOWN','UNESTABLISHED'].includes(p.structure_state));
      if (i) assert.equal(p.index, payload.predictions[i - 1].index + 1);
      const step = { '1h': 3600000, '4h': 14400000, '1d': 86400000 }[timeframe];
      assert.equal(p.analysis_as_of_ms, p.candle_open_time_ms + step + 500);
      assert.ok(!Object.keys(p).some(k => /^(future|forward|outcome|return|mfe|mae|label_)/i.test(k)),
        'prediction payload must not contain future labels');
    }
    const matrixPart = s.agreement.matrix;
    const matrixPartV2 = s.agreement_v2.matrix;
    for (const base of ['LONG','SHORT','WAIT']) {
      for (const regime of ['LONG','SHORT','WAIT']) {
        matrix[base][regime] += matrixPart[base][regime];
        matrixV2[base][regime] += matrixPartV2[base][regime];
      }
    }
    assert.equal(s.agreement.both_directional,
      s.agreement.directional_agreements + s.agreement.directional_conflicts);
    const groups = s.group_distribution;
    assert.equal(groups.confirmed + groups.regime_only + groups.baseline_only +
      groups.conflict + groups.both_wait, s.prediction_count);
    assert.equal(groups.confirmed + groups.regime_only + groups.conflict,
      s.regime_metrics.signal_appearances);
    assert.equal(groups.confirmed + groups.baseline_only + groups.conflict,
      s.baseline_metrics.signal_appearances);
    assert.equal(groups.conflict, s.agreement.directional_conflicts);
    assert.equal(s.conditional_metrics.confirmed.signal_appearances, groups.confirmed);
    assert.equal(s.conditional_metrics.regime_only.signal_appearances, groups.regime_only);
    assert.equal(s.conditional_metrics.baseline_only.signal_appearances, groups.baseline_only);
    assert.ok(s.regime_metrics.signal_appearances >= s.regime_metrics.directional_episodes);
    const v2groups = s.v2_group_distribution;
    assert.equal(v2groups.confirmed + v2groups.regime_only + v2groups.baseline_only +
      v2groups.conflict + v2groups.both_wait, s.prediction_count);
    assert.equal(v2groups.confirmed + v2groups.regime_only + v2groups.conflict,
      s.regime_v2_metrics.signal_appearances);
    assert.equal(v2groups.confirmed + v2groups.baseline_only + v2groups.conflict,
      s.baseline_metrics.signal_appearances);
    assert.equal(v2groups.conflict, s.agreement_v2.directional_conflicts);
    assert.equal(s.v2_conditional_metrics.confirmed.signal_appearances, v2groups.confirmed);
    assert.equal(s.v2_conditional_metrics.regime_only.signal_appearances, v2groups.regime_only);
    assert.equal(s.v2_conditional_metrics.baseline_only.signal_appearances, v2groups.baseline_only);
    assert.ok(s.regime_v2_metrics.signal_appearances >= s.regime_v2_metrics.directional_episodes);
    assert.equal(s.regime_v2_distribution.decisions.LONG + s.regime_v2_distribution.decisions.SHORT +
      s.regime_v2_distribution.decisions.WAIT, s.prediction_count);
    assert.ok(Number.isSafeInteger(s.regime_v2_distribution.regimes.RANGE || 0));
    const frozenBaseline = baselineReport.series[symbol][timeframe].strategies.production_decision;
    assert.equal(s.baseline_metrics.signal_appearances, frozenBaseline.signal_appearances);
    assert.equal(s.baseline_metrics.directional_episodes, frozenBaseline.directional_episodes);
    assert.deepEqual(s.baseline_metrics.appearance_outcomes, frozenBaseline.appearance_outcomes);
    assert.deepEqual(s.baseline_metrics.episode_outcomes, frozenBaseline.episode_outcomes);
    assert.deepEqual(s.baseline_metrics.non_overlapping_episode_outcomes, frozenBaseline.non_overlapping_episode_outcomes);
    for (const group of ['confirmed','regime_only','baseline_only']) {
      for (const groupMetrics of [s.conditional_metrics[group], s.v2_conditional_metrics[group]]) {
        assert.ok(groupMetrics.signal_appearances >= groupMetrics.directional_episodes);
        for (const h of [5,10,20]) {
          assert.ok(Number.isSafeInteger(groupMetrics.episode_outcomes[h].n));
          if (groupMetrics.directional_episodes > 0) assert.ok(groupMetrics.episode_outcomes[h].n > 0);
        }
      }
    }
    for (const h of [5,10,20]) {
      assert.ok(Number.isSafeInteger(s.regime_metrics.episode_outcomes[h].n));
      assert.ok(s.regime_metrics.episode_outcomes[h].n > 0);
      assert.ok(Number.isSafeInteger(s.baseline_metrics.episode_outcomes[h].n));
      assert.ok(s.baseline_metrics.episode_outcomes[h].n > 0);
      assert.ok(Number.isFinite(s.regime_metrics.episode_outcomes[h].median_directional_return_atr));
      assert.ok(Number.isFinite(s.regime_v2_metrics.episode_outcomes[h].median_directional_return_atr));
      assert.ok(s.regime_v2_metrics.episode_outcomes[h].n > 0);
      assert.ok(Number.isSafeInteger(s.regime_metrics.non_overlapping_episode_count_by_horizon[h]));
      assert.ok(Number.isSafeInteger(s.regime_v2_metrics.non_overlapping_episode_count_by_horizon[h]));
    }
  }
}
assert.equal(seriesCount, 6);
assert.equal(report.aggregate.series_count, 6);
assert.equal(report.aggregate.prediction_count, totalPredictions);
assert.ok(totalPredictions > 9000);
for (const base of ['LONG','SHORT','WAIT']) {
  for (const regime of ['LONG','SHORT','WAIT']) {
    assert.equal(report.aggregate.agreement_matrix[base][regime], matrix[base][regime]);
    assert.equal(report.aggregate.agreement_matrix_v2[base][regime], matrixV2[base][regime]);
  }
}
const matrixTotal = Object.values(matrix).reduce((sum,row) =>
  sum + Object.values(row).reduce((a,b)=>a+b,0), 0);
assert.equal(matrixTotal, totalPredictions);
const matrixTotalV2 = Object.values(matrixV2).reduce((sum,row) =>
  sum + Object.values(row).reduce((a,b)=>a+b,0), 0);
assert.equal(matrixTotalV2, totalPredictions);
assert.equal(report.aggregate.directional_agreement_v2.both_directional,
  report.aggregate.directional_agreement_v2.agreements + report.aggregate.directional_agreement_v2.conflicts);
assert.equal(report.aggregate.directional_agreement.both_directional,
  report.aggregate.directional_agreement.agreements + report.aggregate.directional_agreement.conflicts);
process.stdout.write('Market Regime same-snapshot replay report validation PASS\n');

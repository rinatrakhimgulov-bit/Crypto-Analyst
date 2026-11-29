'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = 'entry_readiness_historical_replay_report.json';
assert.ok(fs.existsSync(file), 'Entry Readiness replay report missing');
const report = JSON.parse(fs.readFileSync(file, 'utf8'));
assert.equal(report.report_version, 'entry-readiness-dense-replay-v2-technical-vision');
assert.equal(report.engine_versions.technical_vision, '1.0.2-technical-vision');
assert.equal(report.engine_versions.b2h, 'b2h-causal-lines-v1');
assert.ok(report.summary.technical_vision && typeof report.summary.technical_vision === 'object');
assert.ok(report.summary.b2h_evaluated_snapshots > 0);
assert.ok(report.summary.b2h_evaluated_snapshots <= report.summary.snapshots);
assert.ok(report.summary.b2h_selected_line_count >= 0);
assert.equal(Object.values(report.summary.technical_vision.status_counts).reduce((a, b) => a + b, 0),
  report.summary.snapshots);
assert.ok(report.summary.technical_vision.decisions && typeof report.summary.technical_vision.decisions === 'object');
assert.ok(report.summary.technical_vision.outcomes_by_horizon);
assert.ok(report.summary.technical_vision.unique_setup_outcomes_by_horizon);
for (const horizon of ['5', '10', '20']) {
  const uniqueOutcome = report.summary.technical_vision.unique_setup_outcomes_by_horizon[horizon];
  assert.ok(uniqueOutcome.n <= report.summary.technical_vision.unique_setup_keys_count);
  assert.ok(uniqueOutcome.positive_rate === null ||
    (uniqueOutcome.positive_rate >= 0 && uniqueOutcome.positive_rate <= 1));
}
assert.ok(report.summary.technical_vision.unique_setup_keys_count <=
  report.summary.technical_vision.selected_setup_appearances);
assert.equal(report.summary.technical_vision.unique_setup_keys.length,
  report.summary.technical_vision.unique_setup_keys_count);
assert.equal(Object.values(report.summary.technical_vision.entry_readiness_status_counts)
  .reduce((a, b) => a + b, 0), report.summary.technical_vision.selected_setup_appearances);
assert.ok(Array.isArray(report.summary.technical_vision.signal_examples));
assert.ok(report.summary.technical_vision.signal_examples.length <=
  report.summary.technical_vision.selected_setup_appearances);
for (const example of report.summary.technical_vision.signal_examples) {
  assert.ok(example.snapshot_id && example.setup_id);
  assert.ok(['LONG', 'SHORT'].includes(example.direction));
  assert.ok(['MANUAL_REVIEW', 'WAIT', 'INVALIDATED', 'NO_MATCH'].includes(example.entry_readiness_status));
  assert.equal(typeof example.is_first_setup_appearance, 'boolean');
}
for (const horizon of ['5', '10', '20']) {
  const outcome = report.summary.technical_vision.outcomes_by_horizon[horizon];
  assert.ok(outcome && outcome.n >= 0);
  assert.ok(outcome.positive_rate === null ||
    (outcome.positive_rate >= 0 && outcome.positive_rate <= 1));
}
assert.ok(/Binance official public USD-M futures archive/.test(report.dataset.source));
assert.equal(report.dataset.series_count, 6);
assert.match(report.scope, /Technical Vision/);
assert.equal(report.method.sampling_mode, 'every_closed_candle');
assert.match(report.method.b2h_evaluation_scope, /Shadow ALIGNED/);
assert.ok(report.summary.reason_codes && Object.keys(report.summary.reason_codes).length > 0);
assert.ok(report.summary.aligned_wait_reasons && typeof report.summary.aligned_wait_reasons === 'object');
assert.ok(report.summary.aligned_zone_availability && typeof report.summary.aligned_zone_availability === 'object');
assert.ok(report.summary.aligned_zone_diagnostics && typeof report.summary.aligned_zone_diagnostics === 'object');
assert.ok(report.summary.aligned_zone_pipeline && typeof report.summary.aligned_zone_pipeline === 'object');
assert.ok(report.summary.freshness_sensitivity_exclusions &&
  typeof report.summary.freshness_sensitivity_exclusions === 'object');
assert.ok(report.summary.aligned_stale_opposing_zone_diagnostics_by_series &&
  typeof report.summary.aligned_stale_opposing_zone_diagnostics_by_series === 'object');
assert.ok(report.summary.freshness_sensitivity_by_series &&
  typeof report.summary.freshness_sensitivity_by_series === 'object');
assert.equal(Object.values(report.summary.freshness_sensitivity_exclusions).reduce((a, b) => a + b, 0),
  Object.values(report.series).flatMap(symbol => Object.values(symbol))
    .reduce((total, series) => total + Object.values(series.summary.freshness_sensitivity_exclusions || {})
      .reduce((a, b) => a + b, 0), 0));
for (const series of Object.values(report.summary.freshness_sensitivity_by_series)) {
  assert.deepEqual(Object.keys(series).sort(), ['100', '150', '180', '20', '40', '60']);
  const thresholds = Object.keys(series).map(Number).sort((a, b) => a - b);
  let previousSelected = -1;
  for (const threshold of thresholds) {
    const item = series[String(threshold)];
    assert.equal(item.candidate_count >= item.selected_zone_count, true);
    assert.equal(item.selected_zone_count >= item.valid_target_count, true);
    assert.equal(item.valid_target_count >= 0, true);
    assert.equal(item.selected_zone_count >= previousSelected, true);
    previousSelected = item.selected_zone_count;
  }
}
assert.ok(report.summary.aligned_directions && typeof report.summary.aligned_directions === 'object');
assert.ok(report.summary.aligned_selected_zone_availability && typeof report.summary.aligned_selected_zone_availability === 'object');
assert.ok(report.summary.aligned_pivot_availability && typeof report.summary.aligned_pivot_availability === 'object');
assert.ok(report.summary.aligned_pivot_forward_eligibility && typeof report.summary.aligned_pivot_forward_eligibility === 'object');
assert.ok(report.summary.aligned_pivot_reference_count >= 0);
for (const horizon of ['5', '10', '20']) {
  assert.equal(Object.values(report.summary.aligned_pivot_first_touch_outcomes[horizon]).reduce((a, b) => a + b, 0),
    report.summary.aligned_pivot_reference_count);
  assert.equal(report.summary.aligned_pivot_first_touch_outcomes[horizon].OPPOSING_ZONE_FIRST || 0, 0);
}
assert.deepEqual(report.method.forward_horizons_bars, [5, 10, 20]);
assert.ok(report.summary.snapshots >= 100);
assert.ok(report.summary.candidate_appearances >= report.summary.manual_review_count);
assert.equal(Object.values(report.summary.statuses).reduce((a, b) => a + b, 0), report.summary.candidate_appearances);
for (const horizon of ['5', '10', '20']) {
  assert.equal(Object.values(report.summary.first_touch_outcomes[horizon]).reduce((a, b) => a + b, 0),
    report.summary.manual_review_count);
}
for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
  for (const timeframe of ['1h', '4h', '1d']) {
    const series = report.series[symbol][timeframe];
    assert.ok(series.method.sampled_snapshots > 0);
    assert.equal(series.method.sampling_mode, 'every_closed_candle');
    assert.ok(series.dataset_integrity.rows > 200);
    assert.ok(series.summary.statuses && Object.keys(series.summary.statuses).length > 0);
    assert.ok(series.summary.technical_vision);
    assert.ok(series.summary.b2h_evaluated_snapshots >= 0);
    assert.ok(series.summary.b2h_evaluated_snapshots <= series.method.sampled_snapshots);
    assert.ok(series.summary.b2h_selected_line_count >= 0);
    assert.equal(Object.values(series.summary.technical_vision.status_counts).reduce((a, b) => a + b, 0),
      series.method.sampled_snapshots);
    assert.ok(series.summary.technical_vision.decisions);
    assert.ok(series.summary.technical_vision.outcomes_by_horizon);
    assert.ok(series.summary.aligned_pivot_reference_count >= 0);
    assert.ok(series.summary.aligned_pivot_first_touch_outcomes);
    const freshness = series.summary.freshness_sensitivity;
    assert.equal(freshness['20'].candidate_count,
      series.summary.aligned_wait_reasons.OPPOSING_ZONE_CONTEXT_UNAVAILABLE || 0);
    assert.equal(freshness['20'].candidate_count +
      Object.values(series.summary.freshness_sensitivity_exclusions || {}).reduce((a, b) => a + b, 0),
      series.summary.shadow_states.ALIGNED || 0);
    const rolling = series.summary.rolling_extreme_diagnostics;
    assert.deepEqual(Object.keys(rolling).sort(), ['100', '20', '50']);
    for (const diag of Object.values(rolling)) {
      assert.equal(diag.no_history + diag.no_positive_room + diag.already_touched_signal_candle +
        diag.no_structural_risk + diag.eligible_count, diag.aligned_candidate_appearances);
      assert.equal(diag.structural_reward_risk.n, diag.eligible_count);
      for (const horizon of ['5', '10', '20']) {
        assert.equal(Object.values(diag.first_touch_outcomes[horizon]).reduce((a, b) => a + b, 0), diag.eligible_count);
      }
    }
    const htf = series.summary.higher_timeframe_zone_diagnostics;
    if (timeframe === '1h') assert.deepEqual(Object.keys(htf).sort(), ['1d', '4h']);
    if (timeframe === '4h') assert.deepEqual(Object.keys(htf), ['1d']);
    for (const diag of Object.values(htf)) {
      assert.equal(diag.opposing_zone_available + diag.no_non_stale_opposing_zone,
        diag.aligned_candidate_appearances);
      assert.ok(Array.isArray(diag.examples));
      assert.equal(diag.examples.length, diag.structural_reward_risk.n);
      for (const horizon of ['5', '10', '20']) {
        assert.ok(diag.first_touch_outcomes[horizon]);
        assert.equal(Object.values(diag.first_touch_outcomes[horizon]).reduce((a, b) => a + b, 0),
          diag.structural_reward_risk.n);
      }
      for (const example of diag.examples) {
        assert.ok(example.first_touch_outcomes);
        for (const horizon of ['5', '10', '20']) assert.ok(example.first_touch_outcomes[horizon]);
      }
    }
    for (const horizon of ['5', '10', '20']) {
      assert.ok(series.summary.first_touch_outcomes[horizon]);
    }
  }
}
for (const limitation of [
  /not an entry signal/i, /not a guaranteed stop loss/i,
  /not a take-profit order/i, /not a strategy PnL/i,
  /does not rerun the B2-D zone state machine/i,
  /not independent observations/i,
  /Technical Vision decisions are research-only/i,
  /Technical Vision candidate appearances overlap/i,
  /Unique Technical Vision setup outcomes use only the first chronological appearance/i,
  /Technical Vision forward returns are close-to-close/i,
  /B2-H was conditionally evaluated only when/i,
  /MTF evidence is omitted until provider-time spread is calibrated/i
]) assert.ok(report.limitations.some(x => limitation.test(x)), 'missing limitation: ' + limitation);
process.stdout.write('PASS Entry Readiness dense replay report validation\n');

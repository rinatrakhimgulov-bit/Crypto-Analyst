'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const path = process.env.BASIC_BASELINE_REPORT_PATH || 'basic_baseline_historical_replay_report.json';
const report = JSON.parse(fs.readFileSync(path, 'utf8'));
assert.equal(report.schema_version, '1.0.0-basic-baseline-historical-replay');
assert.equal(report.replay_classification, 'DEVELOPMENT_REPLAY_NOT_BLIND_HOLDOUT');
assert.equal(report.protocol.rolling_input_window_bars, 400);
assert.equal(report.protocol.scored_warmup_bars, 400);
assert.equal(report.protocol.production_main_chart_request_limit, 400);
assert.equal(report.protocol.target_window_start_approx_utc, '2023-10-01');
assert.equal(report.protocol.finality_safety_lag_ms, 500);
assert.equal(report.protocol.historical_b1_quality_wrapper, 'SYNTHETIC_VALID_AFTER_ARCHIVE_INTEGRITY_CHECKS');
assert.equal(report.protocol.no_execution_or_pnl_simulation, true);
assert.equal(report.results.length, 6);
assert.equal(report.totals.baseline_parity_mismatches, 0);
assert.equal(report.totals.prefix_violations, 0);
const keys = new Set(report.results.map(x => x.symbol + ':' + x.timeframe));
for (const symbol of ['BTCUSDT', 'ETHUSDT']) {
  for (const timeframe of ['1h', '4h', '1d']) assert.ok(keys.has(symbol + ':' + timeframe));
}
for (const result of report.results) {
  assert.ok(result.snapshot_count > 0);
  assert.equal(result.baseline_parity_mismatches, 0);
  assert.equal(result.prefix_violations, 0);
  assert.equal(result.max_input_bars, 400);
  assert.equal(result.snapshot_count, report.source.series.find(s => s.symbol === result.symbol && s.timeframe === result.timeframe).target_bars);
  assert.ok(Date.parse(result.analysis_end) < Date.parse(result.data_end));
  assert.equal(result.production_ema200_available_count, result.snapshot_count);
  assert.equal(result.audit_ema200_available_count, result.snapshot_count);
  assert.equal(result.ema200_comparator_sources.includes('PRODUCTION_400_CANDLE_WINDOW'), true);
  assert.equal(result.decisions.LONG + result.decisions.SHORT + result.decisions.WAIT, result.snapshot_count);
  assert.ok(result.outcomes.raw_signal_appearances['5']);
  assert.ok(result.outcomes.first_signal_per_episode['20']);
  assert.ok(result.baselines.ema50['10']);
  assert.ok(result.baselines.ema200_production_window['10']);
  assert.ok(result.baselines.ema200_full_history['10']);
}
assert.ok(report.source.manifest_sha256);
assert.equal(report.source.series.length, 6);
for (const series of report.source.series) {
  assert.ok(series.analysis_start);
  assert.ok(series.analysis_end);
  assert.equal(series.warmup_bars, 400);
  assert.equal(series.buffer_bars, 20);
  assert.ok(series.target_bars > 1000);
  assert.ok(series.archive_count > 0);
}
assert.ok(report.code.html_sha256);
assert.ok(report.code.audit_module_sha256);
process.stdout.write('PASS historical baseline report schema, data scope, parity and causal assertions\n');

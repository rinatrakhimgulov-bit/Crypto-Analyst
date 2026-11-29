'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const file = 'shadow_impulse_policy_sensitivity_report.json';
assert.ok(fs.existsSync(file), 'impulse sensitivity report missing');
const report = JSON.parse(fs.readFileSync(file, 'utf8'));

assert.equal(report.report_version, 'shadow-impulse-policy-sensitivity-v1');
assert.match(report.dataset.source, /Binance official public USD-M futures archive/);
assert.equal(report.dataset.market_type, 'USD-M perpetual futures');
assert.equal(report.summary.series_count, 6);
assert.ok(report.summary.sampled_snapshots >= 1000);
assert.equal(report.summary.variant_count, 17);
assert.equal(report.variants.length, 17);
assert.equal(report.replay_parameters.lookback_bars, 260);
assert.equal(report.replay_parameters.breakout_quality_window_bars, 260);
assert.equal(report.replay_parameters.sampling_mode, 'every_closed_candle');
assert.equal(report.replay_parameters.finality_safety_lag_ms, 500);
assert.equal(report.baseline_policy.window_bars, 3);
assert.equal(report.baseline_policy.directional_pressure_min, 0.67);
assert.equal(report.baseline_policy.impulse_displacement_atr, 1.2);
assert.ok(report.limitations.some(item => /not trades or PnL/.test(item)));
assert.ok(report.limitations.some(item => /not an optimization procedure/.test(item)));

const byId = Object.fromEntries(report.variants.map(item => [item.id, item]));
assert.ok(byId.baseline, 'baseline variant missing');
assert.ok(byId.pressure_066_two_of_three, '2-of-3 pressure variant missing');
assert.ok(byId.pressure_050_two_of_three, '0.50 pressure variant missing');
assert.ok(byId.pressure_100_three_of_three, '3-of-3 pressure variant missing');

for (const variant of report.variants) {
  assert.equal(variant.snapshots, report.summary.sampled_snapshots, variant.id + ' snapshot count mismatch');
  assert.equal(Object.values(variant.impulse_classifications).reduce((a, b) => a + b, 0),
    variant.snapshots, variant.id + ' impulse classification total mismatch');
  assert.equal(Object.values(variant.shadow_states).reduce((a, b) => a + b, 0),
    variant.candidate_count, variant.id + ' shadow state total mismatch');
  assert.equal(Object.values(variant.impulse_alignments).reduce((a, b) => a + b, 0),
    variant.candidate_count, variant.id + ' impulse alignment total mismatch');
  assert.equal(Object.values(variant.state_transitions_from_baseline).reduce((a, b) => a + b, 0),
    variant.candidate_count, variant.id + ' state transition total mismatch');
  assert.equal(variant.confirmed_count + variant.pending_count, variant.candidate_count,
    variant.id + ' candidate status total mismatch');
  assert.ok(variant.forward_outcomes && variant.forward_outcomes.shadow_state);
}

const p066 = byId.pressure_066_two_of_three;
const p050 = byId.pressure_050_two_of_three;
assert.deepEqual(p050.impulse_classifications, p066.impulse_classifications,
  '0.50 and 0.66 should classify identical pressure buckets for a 3-bar window');
assert.deepEqual(p050.evidence_flags, p066.evidence_flags);
assert.deepEqual(p050.shadow_states, p066.shadow_states);
assert.deepEqual(p050.impulse_alignments, p066.impulse_alignments);
assert.deepEqual(p050.state_transitions_from_baseline, p066.state_transitions_from_baseline);
assert.deepEqual(p050.forward_outcomes, p066.forward_outcomes);

const baselineImpulseCount = Object.entries(byId.baseline.impulse_classifications)
  .filter(([name]) => name !== 'NO_IMPULSE').reduce((sum, [, count]) => sum + count, 0);
const relaxedImpulseCount = Object.entries(p066.impulse_classifications)
  .filter(([name]) => name !== 'NO_IMPULSE').reduce((sum, [, count]) => sum + count, 0);
assert.ok(relaxedImpulseCount >= baselineImpulseCount,
  'relaxing pressure threshold must not reduce directional impulse classifications');

assert.equal(Object.keys(report.summary.by_series).length, 6);
for (const [series, value] of Object.entries(report.summary.by_series)) {
  assert.ok(value.snapshots > 0, series + ' has no snapshots');
  assert.equal(Object.keys(value.variants).length, 17, series + ' variant coverage mismatch');
}

process.stdout.write('PASS impulse sensitivity report validation\n');

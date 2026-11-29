'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const reportPath='shadow_impulse_policy_sensitivity_report.json';
assert.ok(fs.existsSync(reportPath),'impulse sensitivity report missing');
const report=JSON.parse(fs.readFileSync(reportPath,'utf8'));
assert.equal(report.report_version,'shadow-impulse-policy-sensitivity-v1');
assert.equal(report.dataset.source,'Binance official public USD-M futures archive');
assert.equal(report.summary.series_count,6);
assert.ok(report.summary.sampled_snapshots>=100);
assert.equal(Object.keys(report.summary.policy_comparison).length,7);
const baseline=report.summary.policy_comparison.baseline_3bar;
assert.ok(baseline,'baseline policy missing');
assert.ok(baseline.candidate_count>=baseline.confirmed_count);
assert.ok(baseline.impulse_classifications&&typeof baseline.impulse_classifications==='object');
assert.ok(baseline.shadow_states&&typeof baseline.shadow_states==='object');
for(const policy of Object.values(report.summary.policy_comparison)){
  assert.equal(policy.snapshot_count,report.summary.sampled_snapshots);
  assert.equal(policy.candidate_count,baseline.candidate_count);
  assert.ok(policy.impulse_classifications&&Object.keys(policy.impulse_classifications).length>0);
  assert.ok(policy.impulse_alignments&&Object.keys(policy.impulse_alignments).length>0);
  assert.ok(policy.forward_outcomes.shadow_state);
}
for(const symbol of ['BTCUSDT','ETHUSDT']){
  for(const timeframe of ['1h','4h','1d']){
    const series=report.series[symbol][timeframe];
    assert.ok(series.method.sampled_snapshots>0);
    assert.equal(series.method.stride_bars,1);
    assert.equal(series.method.breakout_context_window_bars,260);
    assert.equal(Object.keys(series.policies).length,7);
  }
}
process.stdout.write('PASS impulse policy sensitivity report validation\n');

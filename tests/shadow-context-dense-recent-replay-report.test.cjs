'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path='shadow_context_dense_recent_report.json';
assert.ok(fs.existsSync(path),'dense recent replay report missing');
const report=JSON.parse(fs.readFileSync(path,'utf8'));
assert.equal(report.report_version,'shadow-context-dense-recent-v1');
assert.equal(report.dataset.provider,'Binance USD-M Futures public archive');
assert.ok(report.dataset.coverage_end,'coverage_end missing');
const s=report.summary;
assert.ok(s.snapshot_count>=1000,'dense snapshot coverage unexpectedly low');
assert.ok(s.candidate_count>=s.confirmed_count);
assert.equal(Object.values(s.regime_alignments).reduce((a,b)=>a+b,0),s.candidate_count);
assert.equal(Object.values(s.impulse_alignments).reduce((a,b)=>a+b,0),s.candidate_count);
assert.equal(Object.values(s.impulse_classifications).reduce((a,b)=>a+b,0),s.snapshot_count);
for(const symbol of ['BTCUSDT','ETHUSDT']){
 for(const tf of ['1h','4h','1d']){
  const series=report.series[symbol][tf];
  assert.ok(series.method.sampled_snapshots>0,symbol+':'+tf+' has no samples');
  assert.equal(series.method.stride_bars,1);
  assert.equal(series.method.lookback_bars,260);
  assert.ok(series.dataset.archive_metadata.files.length>0);
 }
}
for(const zone of Object.keys(s.forward_outcomes_by_zone_state)){
 for(const h of ['5','10','20']){
  const o=s.forward_outcomes_by_zone_state[zone][h];
  assert.ok(o&&Number.isFinite(o.n));
  if(o.n>0){
   assert.ok(Number.isFinite(o.median_directional_return_atr));
   assert.ok(Number.isFinite(o.positive_rate)&&o.positive_rate>=0&&o.positive_rate<=1);
  }
 }
}
process.stdout.write('PASS dense recent replay report validation\n');

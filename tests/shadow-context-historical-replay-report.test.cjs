'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path='shadow_context_historical_replay_report.json';
assert.ok(fs.existsSync(path),'historical replay report missing');
const report=JSON.parse(fs.readFileSync(path,'utf8'));
if(report.report_version==='shadow-context-historical-replay-v1'){
  assert.equal(report.dataset.commit,'9ca04178df06ce649f00779a49e11094fe5b1c70');
}else if(report.report_version==='shadow-context-dense-event-replay-v3'){
  const source=report.dataset.source||report.dataset.provider;
  assert.ok(typeof source==='string'&&/Bybit|Binance/i.test(source),'unknown dense replay data source');
  assert.ok(report.dataset.category==='linear'||report.dataset.market_type==='linear_perpetual'||
    report.dataset.base_url==='https://data.binance.vision/data/futures/um',
    'dense replay market type metadata missing');
  assert.match(report.scope,/Binance USD-M/,'dense replay scope must identify Binance USD-M');
  assert.doesNotMatch(report.scope,/Bybit/i,'dense replay scope must not misidentify the provider');
  assert.ok(report.limitations.some(x=>/SHA-256 verified/.test(x)),
    'dense replay archive integrity caveat missing');
  assert.ok(!report.limitations.some(x=>/14 calendar days/.test(x)),
    'dense replay must not retain sparse sampling caveat');
}else{
  assert.fail('unsupported report version: '+report.report_version);
}
assert.equal(report.summary.series_count,6);
assert.ok(report.summary.sampled_snapshots>=100,'sample coverage unexpectedly low');
assert.equal(report.policies.length,8);
for(const symbol of ['BTCUSDT','ETHUSDT']){
  for(const timeframe of ['1h','4h','1d']){
    const series=report.series[symbol][timeframe];
    assert.ok(series.method.sampled_snapshots>0,symbol+':'+timeframe+' has no snapshots');
    if(report.report_version==='shadow-context-dense-event-replay-v3'){
      assert.equal(series.method.sampling_mode,'every_closed_candle',
        symbol+':'+timeframe+' dense replay sampling mode mismatch');
      assert.equal(series.method.stride_bars,1,
        symbol+':'+timeframe+' dense replay stride mismatch');
      assert.equal(series.method.provider_id,'binance-um-archive',
        symbol+':'+timeframe+' dense replay provider provenance mismatch');
      assert.equal(series.method.venue,'binance',
        symbol+':'+timeframe+' dense replay venue provenance mismatch');
    }
    assert.ok(series.dataset_integrity.rows>200);
    const base=series.policies.baseline_035_075;
    assert.ok(base,'baseline policy missing');
    assert.ok(base.candidate_count>=base.confirmed_count);
    assert.ok(base.candidate_state_keys>=base.candidate_count/2);
    assert.ok(base.shadow_states&&typeof base.shadow_states==='object');
  }
}
assert.ok(report.summary.baseline.candidate_count>=report.summary.baseline.confirmed_count);
assert.ok(report.summary.baseline_diagnostics,'baseline alignment diagnostics missing');
for(const key of ['regime_alignments','impulse_alignments','alignment_pairs','setup_types','directions','reason_codes']){
  assert.ok(report.summary.baseline_diagnostics[key]&&Object.keys(report.summary.baseline_diagnostics[key]).length>0,'missing '+key);
}
assert.equal(report.summary.threshold_variants.length,8);
assert.ok(report.summary.forward_outcomes_by_policy,'aggregate forward outcomes missing');
const baselineOutcomes=report.summary.forward_outcomes_by_policy.baseline_035_075;
assert.ok(baselineOutcomes&&baselineOutcomes.zone_state,'baseline zone outcomes missing');
assert.ok(baselineOutcomes.shadow_state,'shadow-state outcomes missing');
assert.ok(baselineOutcomes.alignment_pair,'alignment-pair outcomes missing');
for(const dimension of Object.keys(baselineOutcomes)){
  for(const group of Object.keys(baselineOutcomes[dimension])){
    for(const horizon of ['5','10','20']){
      const outcome=baselineOutcomes[dimension][group][horizon];
      if(!outcome) continue;
      assert.ok(outcome.n>=0,'invalid aggregate outcome '+dimension+':'+group+':'+horizon);
      if(outcome.n>0){
        assert.ok(Number.isFinite(outcome.median_directional_return_atr));
        assert.ok(Number.isFinite(outcome.positive_rate));
        assert.ok(outcome.positive_rate>=0&&outcome.positive_rate<=1);
      }
    }
  }
}
assert.ok(report.summary.baseline_diagnostics.reason_codes,'reason-code diagnostics missing');
if(report.report_version==='shadow-context-dense-event-replay-v3'){
  for(const symbol of Object.keys(report.series)){
    for(const timeframe of ['1h','4h','1d']){
      const method=report.series[symbol][timeframe].method;
      assert.equal(method.shadow_engine_version,'1.2.0-shadow-context-event-bound');
      assert.equal(method.shadow_policy_version,'shadow-decision-context-policy-v2-event-bound');
    }
  }
  assert.ok(report.summary.event_level_by_policy,'event-level aggregate missing');
  const eventBaseline=report.summary.event_level_by_policy.baseline_035_075;
  assert.ok(eventBaseline,'baseline event-level aggregate missing');
  assert.ok(eventBaseline.unique_setup_event_count>0,'no unique setup events');
  assert.ok(eventBaseline.unique_lifecycle_episode_count>0,'no unique lifecycle episodes');
  assert.ok(eventBaseline.unique_lifecycle_episode_count<=eventBaseline.unique_setup_event_count,
    'lifecycle episode count cannot exceed unique setup event count');
  assert.ok(eventBaseline.by_lifecycle_episode.forward_outcomes_by_shadow_state,
    'lifecycle-first shadow outcomes missing');
  for(const horizon of ['5','10','20']){
    assert.ok(eventBaseline.by_lifecycle_episode.non_overlapping_event_count_by_horizon[horizon]>=0);
    assert.ok(eventBaseline.by_lifecycle_episode.non_overlapping_event_count_by_horizon[horizon]<=
      eventBaseline.unique_lifecycle_episode_count,'non-overlapping event count exceeds lifecycle count');
  }
  for(const symbol of ['BTCUSDT','ETHUSDT']){
    for(const timeframe of ['1h','4h','1d']){
      const eventLevel=report.series[symbol][timeframe].policies.baseline_035_075.event_level;
      assert.ok(eventLevel,'series event-level output missing');
      assert.ok(eventLevel.unique_lifecycle_episode_count<=eventLevel.unique_setup_event_count);
      assert.ok(eventLevel.ambiguous_lifecycle_episode_count>=0);
      assert.ok(eventLevel.by_lifecycle_episode.event_count===eventLevel.unique_lifecycle_episode_count);
      assert.ok(!Object.prototype.hasOwnProperty.call(eventLevel.by_lifecycle_episode,'forward_return_samples'),
        'raw event samples must not be stored in the final report');
    }
  }
}
process.stdout.write('PASS shadow historical replay report validation\n');

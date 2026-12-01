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
  const v=policy.technical_vision;
  const sum=o=>Object.values(o).reduce((a,b)=>a+b,0);
  assert.equal(sum(v.decisions),policy.snapshot_count);
  assert.equal(sum(v.wait_gate),v.decisions.WAIT||0);
  assert.equal(sum(v.baseline_transitions),policy.snapshot_count);
  assert.equal(v.missing_invalidation,0);
  assert.ok(v.unique_setups<=(v.decisions.LONG||0)+(v.decisions.SHORT||0));
  assert.ok(v.first_new_vs_baseline_wait<=v.unique_setups);
  assert.equal(Object.values(v.by_period).reduce((n,p)=>n+p.unique_setups,0),v.unique_setups);
  for(const h of ['5','10','20']){
    assert.ok((v.unique_outcomes.ALL?.[h]?.n||0)<=v.unique_setups);
    assert.ok((v.new_vs_baseline_wait_outcomes.ADDED?.[h]?.n||0)<=v.first_new_vs_baseline_wait);
  }
  if(policy.policy.id==='baseline_3bar')assert.equal(v.first_new_vs_baseline_wait,0);
}
for(const symbol of ['BTCUSDT','ETHUSDT']){
  for(const timeframe of ['1h','4h','1d']){
    const series=report.series[symbol][timeframe];
    assert.ok(series.method.sampled_snapshots>0);
    assert.equal(series.method.stride_bars,1);
    assert.equal(series.method.breakout_context_window_bars,260);
    assert.equal(Object.keys(series.policies).length,7);
    const ledger=series.evidence_ledger, life=series.scenario_lifecycle;
    assert.equal(ledger.cutoffs,series.method.sampled_snapshots);
    assert.equal(ledger.impulse_observations,ledger.impulse_episodes+ledger.continued_observations);
    assert.equal(ledger.impulse_observations+ledger.neutral_observations,ledger.cutoffs);
    assert.equal(life.cutoffs,ledger.cutoffs);
    assert.equal(life.seeds,ledger.structure_events);
    assert.equal(life.created+life.missing_protection+life.inconsistent_seed,life.seeds);
    assert.equal(life.created,life.active+life.invalidated+life.expired);
    assert.equal(Object.values(life.terminal_reasons).reduce((n,v)=>n+v,0),life.invalidated+life.expired);
    assert.ok(life.unique_state_landmarks>=life.created);
    const alt=series.anchor_lifecycle;
    assert.equal(alt.seeds,life.seeds);
    assert.equal(alt.created,life.created);
    assert.equal(alt.created,alt.active+alt.invalidated+alt.expired);
    for(const id of ['2025_H1','2025_H2']){
      const p=series.sequential_comparison[id];
      assert.ok(p.cutoffs>0,'chronological comparison coverage missing');
      for(const h of ['5','10','20']){
        const x=p.horizons[h];
        assert.equal(x.eligible+x.excluded,p.cutoffs);
        for(const v of Object.values(x.variants)){
          const pairs=v.pairs,common=(pairs.BOTH_SAME||0)+(pairs.BOTH_OPPOSITE||0);
          assert.equal(Object.values(pairs).reduce((a,b)=>a+b,0),x.eligible);
          assert.equal(v.control_common.n,common);assert.equal(v.variant_common.n,common);
          assert.equal(v.paired_difference.n,common);
          assert.equal(v.control_only.n,pairs.CONTROL_ONLY||0);
          assert.equal(v.variant_only.n,pairs.VARIANT_ONLY||0);
          assert.equal(v.own.n,common+v.variant_only.n);
          assert.equal(x.control.n,common+v.control_only.n);
        }
      }
    }
    assert.equal(Object.keys(series.filter_ablation).length,5);
    for(const [id,v] of Object.entries(series.filter_ablation)){
      assert.equal(Object.values(v.decisions).reduce((a,b)=>a+b,0),series.method.sampled_snapshots);
      assert.equal(Object.values(v.baseline_transitions).reduce((a,b)=>a+b,0),series.method.sampled_snapshots);
      assert.equal(v.missing_invalidation,0);
      assert.ok(v.unique_setups<=(v.decisions.LONG||0)+(v.decisions.SHORT||0));
      assert.ok(v.first_new_vs_baseline_wait<=v.unique_setups);
      if(id==='GLOBAL_CONFLICT_VETO_OFF')assert.equal(v.promoted_appearances,0);
    }
    const seq=series.sequence;
    assert.ok(Number.isInteger(seq.events)&&seq.events>=0);
    const zero=Object.entries(seq.landmarks).filter(([k])=>k.includes('|AGE_0|')).reduce((n,[,v])=>n+v,0);
    assert.equal(zero,seq.events);
    for(const [key,n] of Object.entries(seq.landmarks)){
      assert.ok(n<=seq.events);
      assert.match(key,/^(BOS|CHOCH)\|AGE_(0|1|3|5|8|12)\|(AT_EVENT|AFTER_EVENT|BEFORE_ONLY|NOT_YET_OBSERVED)\|(OPPOSITE_BREAK_SEEN|NO_OPPOSITE_BREAK)$/);
      for(const h of ['5','10','20'])assert.ok((seq.outcomes[key]?.[h]?.n||0)<=n);
    }
    assert.deepEqual(report.summary.sequence_by_series[symbol+'|'+timeframe],seq);
  }
}
process.stdout.write('PASS impulse policy sensitivity report validation\n');

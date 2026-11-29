'use strict';
const assert = require('node:assert/strict');
const { analyze } = require('../src/analysis/shadow-decision-engine.js');
const scope = { snapshot_id:'snap-1', symbol:'BTCUSDT', timeframe:'1h', analysis_as_of_ms:100000 };
function admitted(extra={}) {
  return { status:'VALID', ...scope, admission:{status:'ADMITTED',snapshot_id:scope.snapshot_id}, ...extra };
}
function input(overrides={}) {
  return {
    ...scope,
    setups: admitted({engine_version:'b7-test',setup_candidates:[
      {setup_id:'setup-long',setup_type:'BREAKOUT_RETEST',direction:'LONG',status:'CONFIRMED',available_at_ms:99000,invalidation_level:95},
      {setup_id:'setup-short',setup_type:'FALSE_BREAKOUT_RECLAIM',direction:'SHORT',status:'CONFIRMED',available_at_ms:99500},
      {setup_id:'setup-pending',direction:'LONG',status:'PENDING',available_at_ms:99500}
    ]}),
    regime: admitted({engine_version:'regime-test',regime:'UPTREND',directional_bias:'BULLISH'}),
    impulse: admitted({engine_version:'impulse-test',event:{classification:'BULLISH_IMPULSE',direction:'BULLISH'}}),
    breakout_quality: admitted({engine_version:'breakout-quality-test',breakouts:[]}),
    zone_context: admitted({engine_version:'zone-context-test'}),
    ...overrides
  };
}
function run(name, fn) {
  try { fn(); process.stdout.write('PASS '+name+'\n'); }
  catch (error) { process.stderr.write('FAIL '+name+': '+error.message+'\n'); process.exitCode=1; }
}
run('aligns B7 direction with same-cutoff bullish regime and impulse',()=>{
  const r=analyze(input());
  assert.equal(r.status,'VALID');
  assert.equal(r.decisions.find(x=>x.setup_id==='setup-long').shadow_state,'ALIGNED');
  assert.equal(r.decisions.find(x=>x.setup_id==='setup-short').shadow_state,'CONFLICT');
  assert.equal(r.decisions.find(x=>x.setup_id==='setup-pending').shadow_state,'PENDING');
  assert.equal(r.production_decision_unchanged,true);
});
run('regime alignment without impulse confirmation remains WATCH',()=>{
  const x=input(); x.impulse.event={classification:'NO_IMPULSE',direction:'NEUTRAL'};
  const r=analyze(x);
  assert.equal(r.decisions.find(x=>x.setup_id==='setup-long').shadow_state,'WATCH');
});
run('neutral regime cannot promote a setup',()=>{
  const x=input(); x.regime.regime='RANGE'; x.regime.directional_bias='NEUTRAL';
  const r=analyze(x);
  assert.equal(r.decisions.find(x=>x.setup_id==='setup-long').shadow_state,'UNCONFIRMED');
});
run('blocks mixed snapshot identities rather than fusing different cutoffs',()=>{
  const x=input(); x.impulse.snapshot_id='other';
  const r=analyze(x);
  assert.equal(r.status,'BLOCKED');
  assert.equal(r.admission.reasons[0].code,'SHADOW_IMPULSE_SCOPE_OR_STATUS_INVALID');
});
run('blocks unavailable upstream engine output',()=>{
  const x=input(); x.regime.status='BLOCKED';
  assert.equal(analyze(x).status,'BLOCKED');
});
run('ignores candidates that become available after the analysis cutoff',()=>{
  const x=input(); x.setups.setup_candidates.push({setup_id:'future',direction:'LONG',status:'CONFIRMED',available_at_ms:100001});
  const r=analyze(x);
  assert.equal(r.decisions.some(x=>x.setup_id==='future'),false);
});
run('blocks optional breakout context from another snapshot',()=>{
  const x=input(); x.breakout_quality.snapshot_id='different';
  assert.equal(analyze(x).status,'BLOCKED');
});

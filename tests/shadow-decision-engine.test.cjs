'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { analyze } = require('../src/analysis/shadow-decision-engine.js');
const scope = { snapshot_id:'snap-1', symbol:'BTCUSDT', timeframe:'1h', analysis_as_of_ms:100000 };
function admitted(extra={}) {
  return { status:'VALID', ...scope, admission:{status:'ADMITTED',snapshot_id:scope.snapshot_id}, ...extra };
}
function input(overrides={}) {
  return {
    ...scope,
    setups: admitted({engine_version:'b7-test',setup_candidates:[
      {setup_id:'setup-long',setup_type:'BREAKOUT_RETEST',direction:'LONG',status:'CONFIRMED',available_at_ms:99000,invalidation_level:95,
        evidence:{breakout_event_id:'bo-long',direction:'BULLISH',lifecycle_id:'life-long'}},
      {setup_id:'setup-short',setup_type:'FALSE_BREAKOUT_RECLAIM',direction:'SHORT',status:'CONFIRMED',available_at_ms:99500,
        evidence:{breakout_event_id:'bo-short',original_breakout_direction:'BULLISH',lifecycle_id:'life-short'}},
      {setup_id:'setup-pending',direction:'LONG',status:'PENDING',available_at_ms:99500}
    ]}),
    regime: admitted({engine_version:'regime-test',regime:'UPTREND',directional_bias:'BULLISH'}),
    impulse: admitted({engine_version:'impulse-test',event:{classification:'BULLISH_IMPULSE',direction:'BULLISH'}}),
    breakout_quality: admitted({engine_version:'breakout-quality-test',breakouts:[
      {breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:99000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_SUCCESSFUL'},
      {breakout_event_id:'bo-short',direction:'BULLISH',breakout_candle_close_time_ms:98000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_FAILED'}
    ]}),
    zone_context: admitted({engine_version:'zone-context-test',active_zone_selection:{
      nearest_support:null,nearest_resistance:{zone_id:'res-1',lower_bound:110,upper_bound:112,distance_atr:1.2,freshness_status:'FRESH'}
    }}),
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
run('near opposing resistance downgrades LONG to WATCH',()=>{
  const x=input(); x.zone_context.active_zone_selection.nearest_resistance.distance_atr=0.6;
  const r=analyze(x); const d=r.decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.shadow_state,'WATCH'); assert.equal(d.zone_context.state,'NEAR');
  assert.ok(d.reason_codes.includes('OPPOSING_ZONE_NEAR'));
});
run('very near opposing resistance creates conflict for LONG',()=>{
  const x=input(); x.zone_context.active_zone_selection.nearest_resistance.distance_atr=0.2;
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.shadow_state,'CONFLICT'); assert.equal(d.zone_context.state,'VERY_NEAR');
});
run('near opposing support affects SHORT, not LONG',()=>{
  const x=input(); x.zone_context.active_zone_selection.nearest_support={zone_id:'sup-1',lower_bound:90,upper_bound:92,distance_atr:0.2};
  const r=analyze(x);
  assert.equal(r.decisions.find(x=>x.setup_id==='setup-short').shadow_state,'CONFLICT');
  assert.equal(r.decisions.find(x=>x.setup_id==='setup-long').shadow_state,'ALIGNED');
});
run('strong same-direction breakout and successful retest are exposed as context',()=>{
  const x=input(); x.breakout_quality.breakouts=[{breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:99000,
    quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_SUCCESSFUL'}];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.breakout_context.state,'STRONG'); assert.equal(d.breakout_context.retest_assessment,'SUPPORTS');
  assert.ok(d.reason_codes.includes('SAME_DIRECTION_BREAKOUT_RETEST_SUCCESSFUL'));
});
run('failed same-direction retest creates conflict',()=>{
  const x=input(); x.breakout_quality.breakouts=[{breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:99000,
    quality_status:'MIXED_EVIDENCE',retest_status:'RETEST_FAILED'}];
  assert.equal(analyze(x).decisions.find(x=>x.setup_id==='setup-long').shadow_state,'CONFLICT');
});
run('future breakout event is excluded by analysis cutoff',()=>{
  const x=input(); x.breakout_quality.breakouts=[{breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:100001,
    quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_SUCCESSFUL'}];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.breakout_context.state,'NO_MATCHING_BREAKOUT');
  assert.equal(d.breakout_context.binding_status,'AFTER_CUTOFF');
});
run('weak breakout evidence remains descriptive and does not promote',()=>{
  const x=input(); x.breakout_quality.breakouts=[{breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:99000,
    quality_status:'WEAK_EVIDENCE',retest_status:'RETEST_EXPIRED'}];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.shadow_state,'ALIGNED'); assert.equal(d.breakout_context.state,'WEAK');
});
run('regime alignment without impulse confirmation remains WATCH',()=>{
  const x=input(); x.impulse.event={classification:'NO_IMPULSE',direction:'NEUTRAL'};
  const r=analyze(x); assert.equal(r.decisions.find(x=>x.setup_id==='setup-long').shadow_state,'WATCH');
});
run('neutral regime cannot promote a setup',()=>{
  const x=input(); x.regime.regime='RANGE'; x.regime.directional_bias='NEUTRAL';
  const r=analyze(x); assert.equal(r.decisions.find(x=>x.setup_id==='setup-long').shadow_state,'UNCONFIRMED');
});
run('zone distance threshold boundaries are deterministic',()=>{
  const x=input(); x.zone_context.active_zone_selection.nearest_resistance.distance_atr=0.35;
  assert.equal(analyze(x).decisions.find(x=>x.setup_id==='setup-long').zone_context.state,'VERY_NEAR');
  x.zone_context.active_zone_selection.nearest_resistance.distance_atr=0.350001;
  assert.equal(analyze(x).decisions.find(x=>x.setup_id==='setup-long').zone_context.state,'NEAR');
  x.zone_context.active_zone_selection.nearest_resistance.distance_atr=0.75;
  assert.equal(analyze(x).decisions.find(x=>x.setup_id==='setup-long').zone_context.state,'NEAR');
  x.zone_context.active_zone_selection.nearest_resistance.distance_atr=0.750001;
  assert.equal(analyze(x).decisions.find(x=>x.setup_id==='setup-long').zone_context.state,'CLEAR');
});
run('neutral regime plus bullish impulse does not promote a LONG setup',()=>{
  const x=input(); x.regime.regime='RANGE'; x.regime.directional_bias='NEUTRAL';
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.shadow_state,'UNCONFIRMED');
});
run('exact B7 breakout event is selected instead of a newer unrelated same-direction event',()=>{
  const x=input(); x.breakout_quality.breakouts=[
    {breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:97000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_SUCCESSFUL'},
    {breakout_event_id:'unrelated-newer',direction:'BULLISH',breakout_candle_close_time_ms:99000,quality_status:'WEAK_EVIDENCE',retest_status:'RETEST_EXPIRED'}
  ];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.breakout_context.event_id,'bo-long');
  assert.equal(d.breakout_context.candidate_event_id,'bo-long');
  assert.equal(d.breakout_context.binding_status,'EXACT_MATCH');
  assert.equal(d.breakout_context.state,'STRONG');
});
run('false breakout reclaim inverts its exact failed-retest event into directional support',()=>{
  const x=input();
  x.regime.directional_bias='BEARISH';
  x.impulse.event={classification:'BEARISH_IMPULSE',direction:'BEARISH'};
  x.breakout_quality.breakouts=[
    {breakout_event_id:'bo-short',direction:'BULLISH',breakout_candle_close_time_ms:98000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_FAILED'},
    {breakout_event_id:'unrelated-bearish',direction:'BEARISH',breakout_candle_close_time_ms:99900,quality_status:'WEAK_EVIDENCE',retest_status:'RETEST_FAILED'}
  ];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-short');
  assert.equal(d.breakout_context.event_id,'bo-short');
  assert.equal(d.breakout_context.binding_status,'EXACT_MATCH');
  assert.equal(d.breakout_context.retest_assessment,'SUPPORTS');
  assert.equal(d.shadow_state,'ALIGNED');
  assert.ok(d.reason_codes.includes('FALSE_BREAKOUT_RECLAIM_CONFIRMED_BY_FAILED_RETEST'));
});
run('missing candidate event does not fall back to an unrelated latest same-direction breakout',()=>{
  const x=input();
  x.breakout_quality.breakouts=[
    {breakout_event_id:'unrelated',direction:'BULLISH',breakout_candle_close_time_ms:99000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_FAILED'}
  ];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.breakout_context.binding_status,'MISSING');
  assert.equal(d.breakout_context.event_id,null);
  assert.equal(d.breakout_context.retest_assessment,'UNKNOWN');
});
run('false reclaim rejects a breakout event whose direction does not match its original event evidence',()=>{
  const x=input();
  x.breakout_quality.breakouts=[
    {breakout_event_id:'bo-short',direction:'BEARISH',breakout_candle_close_time_ms:99000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_FAILED'}
  ];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-short');
  assert.equal(d.breakout_context.binding_status,'DIRECTION_MISMATCH');
  assert.equal(d.breakout_context.retest_assessment,'CONFLICTS');
});
run('threshold override is explicit and changes only zone proximity classification',()=>{
  const x=input(); x.zone_context.active_zone_selection.nearest_resistance.distance_atr=0.6;
  const base=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  const relaxed=analyze(x,{zone_very_near_atr:0.2,zone_near_atr:0.5}).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(base.zone_context.state,'NEAR');
  assert.equal(relaxed.zone_context.state,'CLEAR');
  assert.equal(base.shadow_state,'WATCH');
  assert.equal(relaxed.shadow_state,'ALIGNED');
});
run('threshold override is recorded in immutable output',()=>{
  const r=analyze(input(),{zone_very_near_atr:0.4,zone_near_atr:0.9});
  assert.deepEqual(r.zone_distance_thresholds_atr,{very_near_atr:0.4,near_atr:0.9});
  assert.ok(Object.isFrozen(r.zone_distance_thresholds_atr));
});
run('invalid threshold ordering fails closed',()=>{
  const r=analyze(input(),{zone_very_near_atr:0.8,zone_near_atr:0.5});
  assert.equal(r.status,'BLOCKED');
  assert.equal(r.admission.reasons[0].code,'SHADOW_ZONE_POLICY_INVALID');
});
run('blocks mixed snapshot identities rather than fusing different cutoffs',()=>{
  const x=input(); x.impulse.snapshot_id='other';
  const r=analyze(x); assert.equal(r.status,'BLOCKED');
  assert.equal(r.admission.reasons[0].code,'SHADOW_IMPULSE_SCOPE_OR_STATUS_INVALID');
});
run('blocks unavailable upstream engine output',()=>{
  const x=input(); x.regime.status='BLOCKED'; assert.equal(analyze(x).status,'BLOCKED');
});
run('ignores candidates that become available after the analysis cutoff',()=>{
  const x=input(); x.setups.setup_candidates.push({setup_id:'future',direction:'LONG',status:'CONFIRMED',available_at_ms:100001});
  const r=analyze(x); assert.equal(r.decisions.some(x=>x.setup_id==='future'),false);
});
run('blocks optional breakout context from another snapshot',()=>{
  const x=input(); x.breakout_quality.snapshot_id='different';
  assert.equal(analyze(x).status,'BLOCKED');
});
run('does not let unavailable optional context masquerade as evidence',()=>{
  const x=input(); x.zone_context.status='BLOCKED'; x.breakout_quality.status='BLOCKED';
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.zone_context.state,'UNAVAILABLE'); assert.equal(d.breakout_context.state,'UNAVAILABLE');
});
run('candidate without breakout event ID does not bind to an unrelated latest breakout',()=>{
  const x=input();
  x.setups.setup_candidates[0].evidence={lifecycle_id:'life-long'};
  x.breakout_quality.breakouts=[
    {breakout_event_id:'unrelated',direction:'BULLISH',breakout_candle_close_time_ms:99000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_SUCCESSFUL'}
  ];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.breakout_context.binding_status,'MISSING_REQUIRED_EVENT_ID');
  assert.equal(d.breakout_context.reason,'BREAKOUT_SETUP_MISSING_EVENT_ID');
  assert.equal(d.breakout_context.event_id,null);
  assert.equal(d.breakout_context.retest_assessment,'UNKNOWN');
});

run('false-breakout reclaim without its original event id remains unavailable and cannot align',()=>{
  const x=input();
  const candidate=x.setups.setup_candidates.find(c=>c.setup_id==='setup-short');
  candidate.evidence={lifecycle_id:'life-short'};
  x.regime.directional_bias='BEARISH';
  x.impulse.event={classification:'BEARISH_IMPULSE',direction:'BEARISH'};
  const d=analyze(x).decisions.find(c=>c.setup_id==='setup-short');
  assert.equal(d.breakout_context.binding_status,'MISSING_REQUIRED_EVENT_ID');
  assert.equal(d.breakout_context.retest_assessment,'UNKNOWN');
  assert.notEqual(d.shadow_state,'ALIGNED');
  assert.ok(d.reason_codes.includes('CANDIDATE_BREAKOUT_EVENT_ID_MISSING'));
});
run('duplicate exact breakout event IDs are rejected as ambiguous',()=>{
  const x=input(); x.breakout_quality.breakouts=[
    {breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:98000,quality_status:'STRONG_EVIDENCE',retest_status:'RETEST_SUCCESSFUL'},
    {breakout_event_id:'bo-long',direction:'BULLISH',breakout_candle_close_time_ms:98500,quality_status:'WEAK_EVIDENCE',retest_status:'RETEST_EXPIRED'}
  ];
  const d=analyze(x).decisions.find(x=>x.setup_id==='setup-long');
  assert.equal(d.breakout_context.binding_status,'DUPLICATE_EVENT_ID');
  assert.equal(d.breakout_context.retest_assessment,'CONFLICTS');
  assert.equal(d.shadow_state,'CONFLICT');
});
run('embedded Shadow Decision Engine exactly matches standalone source',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','CryptoAnalyst_StageA_S6_updated.html'),'utf8').replace(/\r\n/g,'\n');
  const standalone=fs.readFileSync(path.join(__dirname,'..','src/analysis/shadow-decision-engine.js'),'utf8').replace(/\r\n/g,'\n').trim();
  const begin='    // BEGIN EMBEDDED SHADOW DECISION ENGINE\n';
  const end='    // END EMBEDDED SHADOW DECISION ENGINE';
  const start=html.indexOf(begin);
  const finish=html.indexOf(end,start+begin.length);
  assert.ok(start>=0&&finish>start,'embedded Shadow Decision Engine markers missing');
  const embedded=html.slice(start+begin.length,finish).split('\n')
    .map(line=>line.startsWith('    ')?line.slice(4):line).join('\n').trim();
  assert.equal(embedded,standalone,'embedded Shadow Decision Engine differs from standalone source');
});

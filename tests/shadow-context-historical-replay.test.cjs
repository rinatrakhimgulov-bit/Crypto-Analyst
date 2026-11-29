'use strict';
const assert=require('node:assert/strict');
const {sampleEndIndices,median,directionalForwardReturn,compareEventBindings,POLICIES,HORIZONS}=require('../tools/shadow_context_historical_replay.cjs');
assert.deepEqual(sampleEndIndices(259,'1h'),[]);
assert.deepEqual(sampleEndIndices(260,'1h'),[259]);
assert.deepEqual(sampleEndIndices(600,'1h'),[259,595,599]);
assert.equal(median([4,1,3,2]),2.5);
assert.equal(median([4,1,3]),3);
assert.equal(directionalForwardReturn('LONG',100,105,10),0.5);
assert.equal(directionalForwardReturn('SHORT',100,95,10),0.5);
assert.equal(directionalForwardReturn('LONG',100,95,10),-0.5);
assert.equal(directionalForwardReturn('LONG',100,105,0),null);
assert.equal(POLICIES.length,8);
assert.ok(POLICIES.some(p=>p.id==='baseline_035_075'&&p.zone_very_near_atr===0.35&&p.zone_near_atr===0.75));
assert.deepEqual(HORIZONS,[5,10,20]);
process.stdout.write('PASS shadow historical replay helper tests 11/11\n');

const previous={decisions:[
  {setup_id:'false-short',shadow_state:'WATCH',breakout_context:{event_id:'wrong',retest_assessment:'CONFLICTS'}},
  {setup_id:'normal-long',shadow_state:'ALIGNED',breakout_context:{event_id:'normal',retest_assessment:'SUPPORTS'}}
]};
const current={decisions:[
  {setup_id:'false-short',setup_type:'FALSE_BREAKOUT_RECLAIM',shadow_state:'ALIGNED',
    breakout_context:{event_id:'original-bull',binding_status:'BOUND',retest_assessment:'SUPPORTS'}},
  {setup_id:'normal-long',setup_type:'BREAKOUT_RETEST',shadow_state:'ALIGNED',
    breakout_context:{event_id:'normal',binding_status:'BOUND',retest_assessment:'SUPPORTS'}}
]};
const comparison=compareEventBindings(previous,current,[
  {setup_id:'false-short',setup_type:'FALSE_BREAKOUT_RECLAIM',evidence:{breakout_event_id:'original-bull'}},
  {setup_id:'normal-long',setup_type:'BREAKOUT_RETEST',evidence:{breakout_event_id:'normal'}}
]);
assert.equal(comparison.candidates_compared,2);
assert.equal(comparison.false_breakout_candidates,1);
assert.equal(comparison.false_breakout_legacy_event_mismatches,1);
assert.equal(comparison.false_breakout_current_exact_bindings,1);
assert.equal(comparison.current_exact_event_bindings,2);
assert.equal(comparison.shadow_state_transitions['WATCH -> ALIGNED'],1);

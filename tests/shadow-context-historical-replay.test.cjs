'use strict';
const assert=require('node:assert/strict');
const {
  sampleEndIndices,median,directionalForwardReturn,buildEventRecord,
  selectNonOverlappingEvents,summarizeEventRecords,POLICIES,HORIZONS
}=require('../tools/shadow_context_historical_replay.cjs');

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

const decision={
  setup_id:'B7:BREAKOUT_RETEST:lifecycle-001',
  setup_status:'CONFIRMED',
  direction:'LONG',
  setup_type:'BREAKOUT_RETEST',
  shadow_state:'ALIGNED',
  regime_alignment:'ALIGNED',
  impulse_alignment:'SUPPORTS',
  zone_context:{state:'CLEAR'},
  breakout_context:{retest_assessment:'SUPPORTS'},
  reason_codes:['ZONE_NEAR','REGIME_OPPOSES_SETUP'],
  available_at_ms:900
};
const candidate={
  setup_id:decision.setup_id,
  setup_type:'BREAKOUT_RETEST',
  evidence:{lifecycle_id:'B2E:event-001:zone-001',breakout_event_id:'event-001'}
};
const event=buildEventRecord(decision,candidate,300,{open_time_ms:500,close:100},1000,10,{5:105,10:95,20:110});
assert.equal(event.lifecycle_id,'B2E:event-001:zone-001');
assert.equal(event.identity_source,'B7_LIFECYCLE_ID');
assert.equal(event.outcomes[5],0.5);
assert.equal(event.outcomes[10],-0.5);
assert.equal(event.outcomes[20],1);
assert.equal(event.reason_signature,'REGIME_OPPOSES_SETUP|ZONE_NEAR');
assert.equal(buildEventRecord({...decision,setup_status:'PENDING'},candidate,300,{open_time_ms:500,close:100},1000,10,{5:105,10:95,20:110}),null);
assert.throws(()=>buildEventRecord({...decision,available_at_ms:1001},candidate,300,{open_time_ms:500,close:100},1000,10,{5:105,10:95,20:110}),/EVENT_LOOKAHEAD/);
assert.throws(()=>buildEventRecord(decision,{...candidate,setup_id:'wrong'},300,{open_time_ms:500,close:100},1000,10,{5:105,10:95,20:110}),/EVENT_SETUP_ID_MISMATCH/);

const nonOverlap=selectNonOverlappingEvents([
  {signal_bar_index:10,lifecycle_id:'a',outcomes:{10:0.1}},
  {signal_bar_index:15,lifecycle_id:'b',outcomes:{10:0.2}},
  {signal_bar_index:21,lifecycle_id:'c',outcomes:{10:0.3}},
  {signal_bar_index:32,lifecycle_id:'d',outcomes:{10:0.4}}
],10);
assert.deepEqual(nonOverlap.map(x=>x.lifecycle_id),['a','c','d']);

const summary=summarizeEventRecords([event]);
assert.equal(summary.event_count,1);
assert.equal(summary.shadow_states.ALIGNED,1);
assert.equal(summary.forward_outcomes_by_shadow_state.ALIGNED['5'].n,1);
assert.equal(summary.non_overlapping_event_count_by_horizon['5'],1);
process.stdout.write('PASS shadow historical replay helper tests 26/26\n');

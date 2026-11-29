'use strict';
const assert=require('node:assert/strict');
const {
  POLICIES,HORIZONS,WINDOW_BARS,sampleEndIndices,directionalForwardReturn,
  validatePolicies,summarizeOutcomeGroups
}=require('../tools/shadow_impulse_policy_sensitivity_replay.cjs');
assert.equal(WINDOW_BARS,260);
assert.deepEqual(HORIZONS,[5,10,20]);
assert.deepEqual(sampleEndIndices(259),[]);
assert.deepEqual(sampleEndIndices(260),[259]);
assert.deepEqual(sampleEndIndices(262),[259,260,261]);
assert.equal(directionalForwardReturn('LONG',100,105,10),0.5);
assert.equal(directionalForwardReturn('SHORT',100,95,10),0.5);
assert.equal(directionalForwardReturn('LONG',100,95,10),-0.5);
assert.equal(directionalForwardReturn('LONG',100,105,0),null);
assert.equal(POLICIES.length,7);
assert.equal(POLICIES[0].id,'baseline_3bar');
assert.deepEqual(POLICIES[0].overrides,{});
assert.ok(POLICIES.some(p=>p.id==='baseline_5bar'&&p.overrides.window_bars===5));
assert.doesNotThrow(()=>validatePolicies());
const summary=summarizeOutcomeGroups({ALIGNED:{5:[1,-1,2],10:[-2,1]}});
assert.equal(summary.ALIGNED[5].n,3);
assert.equal(summary.ALIGNED[5].median_directional_return_atr,1);
assert.equal(summary.ALIGNED[5].positive_rate,0.6667);
process.stdout.write('PASS impulse policy sensitivity helper tests 14/14\n');

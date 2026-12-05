import test from 'node:test';import assert from 'node:assert/strict';import {features,EFFICIENCY_THRESHOLD} from './rules.mjs';
const c={status:'VALID',phase:'TRANSITION_AGAINST',h4:{efficiency:.9}};
const v={status:'VALID',anchors:[{close_distance_pct:-.1,reasons:[{kind:'MAJOR_SWING_HIGH'}]},{close_distance_pct:0,reasons:[{kind:'MAJOR_SWING_LOW'}]}]};
test('fixed threshold, strictly below and independent flags',()=>{assert.deepEqual(features(c,{oppositeBetween:1},v),{phase:true,efficiency:true,zone:true,vwapHigh:true,vwapLow:false});assert.equal(features({...c,h4:{efficiency:EFFICIENCY_THRESHOLD}},null,v).efficiency,false)});
test('missing evidence is unknown, not false or true',()=>assert.deepEqual(features({...c,h4:{efficiency:null}},null,{status:'BLOCKED'}),{phase:true,efficiency:null,zone:null,vwapHigh:null,vwapLow:null}));
test('do not require all confirmations',()=>{assert.equal(features({...c,phase:'TREND_WITH'},{oppositeBetween:0},v).phase,false);assert.equal(features(c,{oppositeBetween:0},v).zone,false);});

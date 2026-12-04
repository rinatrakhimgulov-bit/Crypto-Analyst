import assert from 'node:assert/strict';import {interpret} from './interpret.mjs';
const at=86400000*300+1000;
const input=()=>{const parent={phase:'WITH_DAILY'},modules={};for(const k of ['day','h4','h1']){parent[k]={structure:'UP',regime:'UPTREND',closedAt:at-1000};modules[k]={state:'UP',regime:'UPTREND',bias:'BULLISH',closedAt:at-1000,at,atr:10,modules:{regime:'VALID',b2c:'VALID'}};}return {at,global:'UP',parent,modules};};
let n=0;function check(fn){fn();n++}
check(()=>{const x=input();assert.equal(interpret(x).phase,'TREND_WITH');assert.equal(interpret(x).global,'UP')});
check(()=>{const x=input();x.modules.h4.regime=x.parent.h4.regime='TRANSITION';x.modules.h4.bias='NEUTRAL';assert.equal(interpret(x).phase,'TRANSITION_WITH')});
check(()=>{const x=input();x.modules.h4.state=x.parent.h4.structure='DOWN';x.modules.h4.regime=x.parent.h4.regime='TRANSITION';x.modules.h4.bias='NEUTRAL';assert.equal(interpret(x).phase,'TRANSITION_AGAINST')});
check(()=>{const x=input();x.modules.h4.state=x.parent.h4.structure='DOWN';x.modules.h4.regime=x.parent.h4.regime='DOWNTREND';x.modules.h4.bias='BEARISH';assert.equal(interpret(x).phase,'TREND_AGAINST');assert.equal(interpret(x).global,'UP')});
check(()=>{const x=input();x.parent.phase='BOUNDED_RANGE_CANDIDATE';assert.equal(interpret(x).phase,'RANGE_CONTEXT')});
check(()=>{const x=input();x.modules.h4.regime=x.parent.h4.regime='IMPULSE';x.modules.h4.bias='BEARISH';assert.equal(interpret(x).phase,'IMPULSE_AGAINST')});
check(()=>{const x=input();x.modules.h1.regime=x.parent.h1.regime='TRANSITION';x.modules.h1.bias='NEUTRAL';assert.equal(interpret(x).local,'TRANSITION_WITH')});
check(()=>{const x=input();x.modules.h4.at=at+1;assert.equal(interpret(x).status,'BLOCKED')});
check(()=>{const x=input();x.modules.h1.transition={available_at_ms:at+1};assert.equal(interpret(x).status,'BLOCKED')});
check(()=>{const x=input();x.parent.h1.closedAt-=3600000;assert.equal(interpret(x).status,'BLOCKED')});
check(()=>{const x=input();x.modules.h4.modules.regime='INVALID';assert.equal(interpret(x).status,'BLOCKED')});
check(()=>{const x=input(),before=JSON.stringify(x);assert.equal(interpret(x).decision_authority,'NONE');assert.equal(JSON.stringify(x),before)});
console.log('INTERPRET_TESTS',n);

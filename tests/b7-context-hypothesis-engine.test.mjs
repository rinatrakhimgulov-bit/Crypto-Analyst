import test from 'node:test';
import assert from 'node:assert/strict';
import {createContextHypothesisEngine} from '../src/analysis/b7-context-hypothesis-engine.mjs';
const S=900000;
const zone={id:'support',lower:95,upper:96},resistance={id:'resistance',lower:108,upper:110};
const mk=(i,open,high,low,close,more={})=>({scope:'BTC',at:i*S+1000,status:'VALID',bar:{open,high,low,close,close_time_ms:i*S},global:'UP',phase:'WITH_DAILY',views:{'4h':{structure:'UP'},'1h':{structure:'DOWN',nearestSupport:zone,nearestResistance:resistance},'15m':{structure:'DOWN',nearestResistance:resistance}},events:[],candleFeatures:{status:'VALID'},...more});
test('pullback without B7 or candle pattern; later distinct formation and trigger, frozen stop',()=>{
 const e=createContextHypothesisEngine();e.observe(mk(1,100,101,99,100));
 const a=e.observe(mk(2,100,101,95,96));assert.equal(a.born[0].route,'PULLBACK');assert.equal(a.active[0].stop,95);assert.equal(a.triggered.length,0);
 const b=e.observe(mk(3,96,99,95.5,98));assert.equal(b.active[0].status,'FORMING');assert.equal(b.triggered.length,0);
 const c=e.observe(mk(4,98,102,97,101));assert.equal(c.triggered.length,1);assert.equal(c.triggered[0].stop,95);assert.equal(c.triggered[0].triggerPattern,'NONE');assert.equal(c.decision_authority,'NONE');
 assert.deepEqual(c.triggered[0].trace.map(x=>x.status),['WATCHING','FORMING','CANDIDATE','READY','TRIGGERED']);
});
test('same bar stop and trigger means invalidated, not profitable hindsight',()=>{
 const e=createContextHypothesisEngine();e.observe(mk(1,100,101,99,100));e.observe(mk(2,100,101,95,96));e.observe(mk(3,96,99,95.5,98));const x=e.observe(mk(4,98,102,94,101));assert.equal(x.triggered.length,0);assert.equal(x.ended[0].status,'INVALIDATED');
});
test('gap and blocked data terminate hypotheses; reject wrong scope and future events',()=>{
 const e=createContextHypothesisEngine();e.observe(mk(1,100,101,99,100));e.observe(mk(2,100,101,95,96));const x=e.observe(mk(4,98,102,97,101));assert.equal(x.ended[0].trace.at(-1).reason,'OBSERVATION_GAP');assert.equal(x.triggered.length,0);
 assert.throws(()=>e.observe(mk(5,100,101,99,100,{scope:'ETH'})),/SCOPE/);
 assert.throws(()=>e.observe(mk(5,100,101,99,100,{events:[{available_at_ms:999999999}]})),/FUTURE/);
});
test('range rejection and range breakout use prior known geometry',()=>{
 const e=createContextHypothesisEngine(),range={support:zone,resistance};
 e.observe(mk(1,100,101,99,100,{range}));const a=e.observe(mk(2,100,101,95,96,{range}));assert.ok(a.born.some(h=>h.route==='RANGE_REJECTION'));
 const f=createContextHypothesisEngine();f.observe(mk(1,105,109,104,108,{range}));const b=f.observe(mk(2,108,113,107,112,{range:null}));assert.ok(b.born.some(h=>h.route==='RANGE_BREAK_HOLD'));
});
test('local reversal requires fresh causal CHoCH and prior known zone',()=>{
 const e=createContextHypothesisEngine();e.observe(mk(1,100,101,99,100));const event={event_id:'choch',event_type:'BULLISH_CHOCH',direction:'BULLISH',available_at_ms:2*S+500,breaking_candle_close_time_ms:2*S,confirmation_method:'CLOSED_CANDLE_CLOSE'};
 const a=e.observe(mk(2,100,101,95,98,{events:[event]}));assert.ok(a.born.some(h=>h.route==='LOCAL_REVERSAL'));
});
test('short is symmetric and candle tags are not a gate',()=>{
 const flip=b=>({...b,open:200-b.open,high:200-b.low,low:200-b.high,close:200-b.close});
 const m=(i,o,h,l,c)=>{const a=mk(i,o,h,l,c);return {...a,global:'DOWN',bar:flip(a.bar),views:{'4h':{structure:'DOWN'},'1h':{structure:'UP',nearestResistance:{id:'r',lower:104,upper:105}},'15m':{structure:'UP'}},candleFeatures:{status:'VALID',bearish_engulfing:true}};};
 const e=createContextHypothesisEngine();e.observe(m(1,100,101,99,100));e.observe(m(2,100,101,95,96));e.observe(m(3,96,99,95.5,98));const x=e.observe(m(4,98,102,97,101));assert.equal(x.triggered[0].side,'SHORT');assert.equal(x.triggered[0].triggerPattern,'WITH');
});

import {createB7PreviewObserver} from '../src/app/ui/mtf-read-only-controller.mjs';
test('R1 browser adapter: repeat, gap, scope, revision and no trading authority',()=>{
 const e=createB7PreviewObserver(),a=mk(1,100,101,99,100);assert.equal(e.observe(a).warmingUp,true);assert.equal(e.observe({...a,at:a.at+1000}).repeated,true);
 const b=mk(2,100,101,95,96);assert.equal(e.observe(b).active[0].route,'PULLBACK');assert.equal(e.observe({...b,at:b.at+1000}).active.length,1);
 assert.equal(e.observe(mk(3,96,99,95.5,98)).active[0].status,'FORMING');const c=mk(4,98,102,97,101);const x=e.observe(c);assert.equal(x.triggered.length,1);assert.equal(x.decision_authority,'NONE');assert.equal(e.observe({...c,at:c.at+1000}).triggered[0].id,x.triggered[0].id);
 assert.equal(e.observe({...c,at:c.at+2000,bar:{...c.bar,high:103}}).reason,'CLOSED_BAR_REVISION');assert.equal(e.observe(mk(5,101,103,100,102)).warmingUp,true);assert.equal(e.observe(mk(7,101,103,100,102)).warmingUp,true);assert.equal(e.observe(mk(8,101,103,100,102,{scope:'ETH'})).active.length,0);assert.equal(e.observe({status:'BLOCKED'}).status,'BLOCKED');
});

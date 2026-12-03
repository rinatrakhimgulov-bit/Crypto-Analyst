import test from 'node:test';
import assert from 'node:assert/strict';
import {createB7SmallCoreR3} from '../src/analysis/b7-small-core-r3.mjs';
const S=900000,zone={id:'support',lower:95,upper:96},resistance={id:'resistance',lower:108,upper:110};
const range={support:zone,resistance};
const event=(i,side='LONG')=>({event_id:'event-'+i+'-'+side,event_type:side==='LONG'?'BULLISH_CHOCH':'BEARISH_CHOCH',direction:side==='LONG'?'BULLISH':'BEARISH',available_at_ms:i*S+500,breaking_candle_close_time_ms:i*S,confirmation_method:'CLOSED_CANDLE_CLOSE'});
function mk(i,o,h,l,c,opts={}){
 const at=i*S+1000,global=opts.global??'UP',parent=opts.parent??'UP',local=opts.local??'DOWN';
 return {scope:opts.scope??'BTC',at,status:'VALID',bar:{open:o,high:h,low:l,close:c,open_time_ms:(i-1)*S,close_time_ms:i*S,closed_state:'CONFIRMED'},global,phase:opts.phase??'WITH_DAILY',range:opts.range??null,views:{'1d':{structure:global,closedAt:Math.floor(i*S/86400000)*86400000},'4h':{structure:parent,closedAt:Math.floor(i*S/14400000)*14400000},'1h':{structure:opts.hour??'DOWN',closedAt:Math.floor(i*S/3600000)*3600000,nearestSupport:zone,nearestResistance:resistance},'15m':{structure:local,closedAt:i*S}},events:opts.events??[],candleFeatures:{status:'VALID',...(opts.pattern??{})}};
}
function formed(e,scope='BTC'){e.observe(mk(1,100,101,99,100,{scope}));const a=e.observe(mk(2,100,101,95,96,{scope}));assert.equal(a.born[0].family,'PULLBACK');assert.equal(a.active[0].status,'WATCHING');return e.observe(mk(3,96,99,95.5,98,{scope,events:[event(3)],local:'UP'}));}

test('wick recovery before readiness; frozen stop never moves and wins after readiness',()=>{
 const e=createB7SmallCoreR3({expandedFamilies:false});formed(e);
 let r=e.observe(mk(4,98,103,94,102,{local:'UP'}));assert.equal(r.ended.length,0);assert.equal(r.active[0].suspended,true);assert.equal(r.active[0].invalidation.price,95);assert.equal(r.selected,null);
 r=e.observe(mk(5,102,105,100,104,{local:'UP'}));assert.equal(r.active[0].suspended,false);assert.equal(r.selected,null);
 r=e.observe(mk(6,104,106,103,105,{local:'UP'}));assert.equal(r.active[0].status,'CANDIDATE');
 r=e.observe(mk(7,105,107,104,106,{local:'UP'}));assert.equal(r.selected.everReady,true);assert.equal(r.selected.invalidation.price,95);
 r=e.observe(mk(8,106,108,94,107,{local:'UP'}));assert.equal(r.ended[0].trace.at(-1).reason,'FROZEN_BOUNDARY_TOUCHED');assert.equal(r.selected,null);
});
test('close through boundary always invalidates before readiness',()=>{
 const e=createB7SmallCoreR3({expandedFamilies:false});formed(e);assert.equal(e.observe(mk(4,98,101,93,94)).ended[0].trace.at(-1).reason,'FROZEN_BOUNDARY_TOUCHED');
});
test('alternative causal readiness with two aligned closes; no authority',()=>{
 const e=createB7SmallCoreR3({expandedFamilies:false});e.observe(mk(1,100,101,99,100));e.observe(mk(2,100,101,95,96));e.observe(mk(3,96,99,95.5,98));e.observe(mk(4,98,102,97,101,{local:'UP'}));const r=e.observe(mk(5,101,104,100,103,{local:'UP'}));assert.equal(r.selected.trace.at(-2).reason,'TWO_ALIGNED_CLOSED_BARS');assert.equal(r.decision,'WAIT');assert.equal(r.decision_authority,'NONE');assert.equal(r.selected.diagnostics.risk.roomR,5/8);
});
test('quality, gaps and revision remain hard gates',()=>{
 const e=createB7SmallCoreR3();formed(e);const b=mk(4,98,102,97,101,{local:'UP'});e.observe(b);assert.equal(e.observe({...b,at:b.at+1000,bar:{...b.bar,high:103}}).reason,'CLOSED_CONTEXT_REVISION');
 const g=createB7SmallCoreR3();formed(g);assert.equal(g.observe(mk(5,98,102,97,101)).ended[0].trace.at(-1).reason,'OBSERVATION_GAP');
});
test('new breakout and local reversal families use prior geometry and fresh event',()=>{
 const e=createB7SmallCoreR3(),opts={phase:'BOUNDED_RANGE_CANDIDATE',range,parent:'UNESTABLISHED'};
 e.observe(mk(1,107,108,106,107,opts));const r=e.observe(mk(2,107,112,106,111,opts));assert.ok(r.born.some(h=>h.family==='RANGE_BREAKOUT'&&h.side==='LONG'));
 const f=createB7SmallCoreR3();f.observe(mk(1,100,101,99,100));const q=f.observe(mk(2,100,101,95,97,{events:[event(2)],local:'UP'}));assert.ok(q.born.some(h=>h.family==='LOCAL_REVERSAL'));
});
test('unknown parent pauses, opposite confirmed parent invalidates',()=>{
 const e=createB7SmallCoreR3({expandedFamilies:false});formed(e);let r=e.observe(mk(4,98,102,97,101,{parent:'UNESTABLISHED'}));assert.equal(r.active[0].suspended,true);r=e.observe(mk(5,101,104,100,103,{parent:'DOWN'}));assert.equal(r.ended[0].trace.at(-1).reason,'PARENT_STRUCTURE_CHANGED');
});

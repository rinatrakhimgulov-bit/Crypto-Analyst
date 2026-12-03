import test from 'node:test';
import assert from 'node:assert/strict';
import {createB7SmallCore} from '../src/analysis/b7-small-core.mjs';
const S=900000,zone={id:'support',lower:95,upper:96},resistance={id:'resistance',lower:108,upper:110};
const range={support:zone,resistance};
const event=(i,side='LONG')=>({event_id:'event-'+i+'-'+side,event_type:side==='LONG'?'BULLISH_CHOCH':'BEARISH_CHOCH',direction:side==='LONG'?'BULLISH':'BEARISH',available_at_ms:i*S+500,breaking_candle_close_time_ms:i*S,confirmation_method:'CLOSED_CANDLE_CLOSE'});
function mk(i,o,h,l,c,opts={}){
 const at=i*S+1000,global=opts.global??'UP',parent=opts.parent??'UP',local=opts.local??'DOWN';
 return {scope:opts.scope??'BTC',at,status:'VALID',bar:{open:o,high:h,low:l,close:c,open_time_ms:(i-1)*S,close_time_ms:i*S,closed_state:'CONFIRMED'},global,phase:opts.phase??'WITH_DAILY',range:opts.range??null,views:{'1d':{structure:global,closedAt:Math.floor(i*S/86400000)*86400000},'4h':{structure:parent,closedAt:Math.floor(i*S/14400000)*14400000},'1h':{structure:opts.hour??'DOWN',closedAt:Math.floor(i*S/3600000)*3600000,nearestSupport:zone,nearestResistance:resistance},'15m':{structure:local,closedAt:i*S}},events:opts.events??[],candleFeatures:{status:'VALID',...(opts.pattern??{})}};
}
function formed(e,scope='BTC'){e.observe(mk(1,100,101,99,100,{scope}));const a=e.observe(mk(2,100,101,95,96,{scope}));assert.equal(a.born[0].family,'PULLBACK');assert.equal(a.active[0].status,'WATCHING');return e.observe(mk(3,96,99,95.5,98,{scope,events:[event(3)],local:'UP'}));}
test('distinct lifecycle, event memory, frozen invalidation, no order authority, report only once',()=>{
 const e=createB7SmallCore(),a=formed(e);assert.equal(a.active[0].status,'FORMING');assert.equal(a.assessment,'INSUFFICIENT');
 const b=e.observe(mk(4,98,102,97,101,{local:'UP'}));assert.equal(b.active[0].status,'CANDIDATE');assert.equal(b.selected,null);
 const c=mk(5,101,104,100,103,{local:'UP'}),r=e.observe(c);assert.equal(r.assessment,'DOMINANT');assert.equal(r.selected.invalidation.price,95);assert.equal(r.newSelection,true);assert.equal(r.decision,'WAIT');assert.equal(r.decision_authority,'NONE');assert.equal(r.selected.evidence.filter(x=>x.source==='B2C_15M').length,1);
 assert.deepEqual(r.selected.trace.filter(t=>t.reason!=='FIRST_RESEARCH_SELECTION').map(t=>t.status),['WATCHING','FORMING','CANDIDATE','READY']);
 assert.equal(e.observe({...c,at:c.at+1000}).newSelection,false);assert.equal(e.observe(mk(6,103,105,102,104,{local:'UP'})).newSelection,false);
 r.selected.invalidation.price=1;assert.equal(e.snapshot('BTC').active[0].invalidation.price,95);
});
test('stop touch wins even when close confirms; retain terminal trace',()=>{
 const e=createB7SmallCore();formed(e);const r=e.observe(mk(4,98,103,94,102,{local:'UP',events:[event(4)]}));assert.equal(r.selected,null);assert.equal(r.ended[0].trace.at(-1).reason,'FROZEN_BOUNDARY_TOUCHED');assert.equal(e.snapshot('BTC').archive.length,1);
});
test('no structural event no readiness; parent change invalidates',()=>{
 const e=createB7SmallCore();e.observe(mk(1,100,101,99,100));e.observe(mk(2,100,101,95,96));e.observe(mk(3,96,99,95.5,98));e.observe(mk(4,98,102,97,101,{local:'UP'}));const r=e.observe(mk(5,101,104,100,103,{local:'UP'}));assert.equal(r.active[0].status,'CANDIDATE');
 assert.equal(e.observe(mk(6,103,105,102,104,{parent:'DOWN'})).ended[0].trace.at(-1).reason,'PARENT_STRUCTURE_CHANGED');
});
test('repeated cutoff does not advance; revisions, gaps, future events, blocked quality fail closed',()=>{
 const e=createB7SmallCore();formed(e);const b=mk(4,98,102,97,101,{local:'UP'});e.observe(b);
 assert.equal(e.observe({...b,at:b.at+1000}).active[0].status,'CANDIDATE');
 const r=e.observe({...b,at:b.at+2000,bar:{...b.bar,high:103}});assert.equal(r.reason,'CLOSED_CONTEXT_REVISION');assert.equal(r.ended.length,1);assert.equal(e.observe({...b,at:b.at+3000}).reason,'AWAIT_NEW_CLOSED_BAR');
 const f=createB7SmallCore();formed(f);assert.equal(f.observe(mk(5,98,102,97,101)).ended[0].trace.at(-1).reason,'OBSERVATION_GAP');
 const g=createB7SmallCore();formed(g);assert.equal(g.observe(mk(4,98,102,97,101,{events:[{...event(4),available_at_ms:999999999}]})).assessment,'BLOCKED');assert.equal(g.snapshot('BTC').archive.length,1);
 const q=createB7SmallCore();formed(q);assert.equal(q.block('BTC','TRANSPORT_FAILURE',4*S+1000).ended.length,1);
});
test('separate scope memory and independent directional context',()=>{
 const e=createB7SmallCore();formed(e);e.observe(mk(1,100,101,99,100,{scope:'ETH'}));assert.equal(e.snapshot('BTC').active[0].status,'FORMING');assert.equal(e.snapshot('ETH').active.length,0);
 assert.equal(e.observe(mk(4,98,102,97,101,{local:'UP'})).active[0].status,'CANDIDATE');
});
test('range is separately managed; lost range invalidates; no arbitrary winner among same-side ready hypotheses',()=>{
 const e=createB7SmallCore(),opts={phase:'BOUNDED_RANGE_CANDIDATE',range,local:'UP'};
 e.observe(mk(1,100,101,99,100,opts));const a=e.observe(mk(2,100,101,95,96,opts));assert.deepEqual(a.born.map(h=>h.family).sort(),['PULLBACK','RANGE_REJECTION']);
 e.observe(mk(3,96,99,95.5,98,{...opts,events:[event(3)]}));e.observe(mk(4,98,102,97,101,opts));const r=e.observe(mk(5,101,104,100,103,opts));assert.equal(r.assessment,'CONFLICT');assert.equal(r.reason,'MULTIPLE_READY_NO_RANKING');assert.equal(r.selected,null);
 const z=e.observe(mk(6,103,105,102,104,{local:'UP'}));assert.equal(z.ended.find(h=>h.family==='RANGE_REJECTION').trace.at(-1).reason,'RANGE_CONTEXT_LOST_OR_CHANGED');assert.equal(z.selected.family,'PULLBACK');
});
test('opposing progressed range hypotheses conflict; watching alone does not rank',()=>{
 const e=createB7SmallCore(),opts={phase:'BOUNDED_RANGE_CANDIDATE',range,parent:'UNESTABLISHED',local:'DOWN'};
 e.observe(mk(1,100,101,99,100,opts));e.observe(mk(2,100,101,95,96,opts));e.observe(mk(3,96,99,95.5,98,opts));
 e.observe(mk(4,98,109,97,108.5,opts));const r=e.observe(mk(5,108.5,109.5,106,107,opts));
 assert.equal(r.assessment,'CONFLICT');assert.equal(r.reason,'OPPOSING_PROGRESSED_HYPOTHESES');assert.equal(r.selected,null);
});
test('short direction mirrors long; candle pattern remains evidence, not a gate',()=>{
 const e=createB7SmallCore();
 const m=(i,o,h,l,c,extra={})=>mk(i,200-o,200-l,200-h,200-c,{global:'DOWN',parent:'DOWN',hour:'UP',local:'DOWN',...extra});
 // Resistance is 108–110, so use mirrored support at 104–105 via explicit fixture.
 const adjust=x=>({...x,views:{...x.views,'1h':{...x.views['1h'],nearestResistance:{id:'r',lower:104,upper:105}}}});
 e.observe(adjust(m(1,100,101,99,100)));e.observe(adjust(m(2,100,101,95,96)));e.observe(adjust(m(3,96,99,95.5,98,{events:[event(3,'SHORT')]})));e.observe(adjust(m(4,98,102,97,101)));const r=e.observe(adjust(m(5,101,104,100,103,{pattern:{bearish_engulfing:true}})));assert.equal(r.selected.side,'SHORT');assert.equal(r.selected.invalidation.price,105);assert.equal(r.selected.trace.find(x=>x.status==='READY').evidence.candleTag,'WITH');
});

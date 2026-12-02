'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),p=require('./analysis-esm-parity-helper.cjs').compareEngine('../src/analysis/stage-b-zone-relevance.mjs', '../src/analysis/stage-b-zone-relevance.js', 'StageBZoneRelevance');
assert.ok(fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8').includes(fs.readFileSync('src/analysis/stage-b-zone-relevance.js','utf8').trim()));
const step=3600000,base=1700000000000,asOf=base+40*step+500;
const candles=Array.from({length:40},(_,i)=>({open_time_ms:base+i*step,close_time_ms:base+(i+1)*step,close:i===35?95:110,closed_state:'CONFIRMED'}));
const snap={snapshot_id:'id',canonical_symbol:'BTC/USDT',analysis_as_of_ms:asOf,candles_by_timeframe:{'1h':candles}};
function zone(id,lo,hi,indices,role='SUPPORT'){
 const touches=indices.map(i=>({source_time_ms:base+i*step,available_at_ms:base+(i+3)*step+500}));
 return {zone_id:id,role,lower_bound:lo,upper_bound:hi,touches,available_at_ms:touches.at(-1).available_at_ms,first_visible_at_ms:touches.at(-1).available_at_ms,projection_visible_from_ms:asOf};
}
const ctx={status:'VALID',engine_version:'1.0.0-b2d-zone-context',policy_version:'b2d-zone-context-v1',snapshot_id:'id',symbol:'BTC/USDT',timeframe:'1h',analysis_as_of_ms:asOf,atr:5,current_close:110,
 zones:[zone('good',90,91,[25,29,33]),zone('dup',91.1,91.2,[29,33]),zone('broken',100,101,[25,30]),zone('clustered',89,90,[32,33]),zone('wrong',112,113,[29,33]),zone('resistance',120,121,[29,33],'RESISTANCE')]};
const r=p.analyze(ctx,snap);assert.equal(r.status,'VALID');assert.deepEqual(r.selected.map(z=>z.zone_id),['good','resistance']);
assert.ok(r.evaluated.find(z=>z.zone_id==='dup').reasons.includes('NEAR_DUPLICATE_DISPLAY'));
assert.ok(r.evaluated.find(z=>z.zone_id==='broken').reasons.includes('CLOSE_THROUGH_SINCE_RECONSTRUCTED_VISIBILITY'));
assert.ok(r.evaluated.find(z=>z.zone_id==='clustered').reasons.includes('TOUCH_EPISODES_INSUFFICIENT'));
assert.ok(r.evaluated.find(z=>z.zone_id==='wrong').reasons.includes('WRONG_SIDE'));
assert.equal(p.analyze({...ctx,snapshot_id:'other'},snap).status,'BLOCKED');
const bad=structuredClone(snap);bad.candles_by_timeframe['1h'].at(-1).close_time_ms+=step;assert.equal(p.analyze(ctx,bad).status,'BLOCKED');
const future=structuredClone(ctx);future.zones[0].first_visible_at_ms=asOf+1;assert.equal(p.analyze(future,snap).status,'BLOCKED');
assert.equal(r.authority,'DISPLAY_ONLY');
console.log('Zone relevance: independent touches, current role, close-through, deduplication, identity, future rejection, source parity PASS');

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const current=require('../src/analysis/stage-b-multiscale-swings.mjs').default;
assert.equal(Object.hasOwn(globalThis,'StageBMultiScaleSwings'),false);
const legacy=require('../src/analysis/stage-b-multiscale-swings.js');
const analyze=(input,callback)=>{const copy=structuredClone(input),result=current.analyze(input,callback);assert.deepEqual(result,legacy.analyze(copy,callback));return result;};
const {analyze:analyzeA}=require('./analysis-esm-parity-helper.cjs').compareEngine('../src/analysis/b2-causal-swing-engine.mjs','../src/analysis/b2-causal-swing-engine.js','B2CausalSwingEngine');
assert.ok(fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8').includes(fs.readFileSync('src/analysis/stage-b-multiscale-swings.js','utf8').trim()));
const step=3600000,lag=500,base=Math.floor(1700000000000/step)*step;
const policy={version:'b2a-causal-swing-v1',b1_contract_version:'1.1.0',b1_validator_version:'1.1.0',b1_quality_policy_version:'b1-quality-policy-2026-11-27-v1',finality_safety_lag_ms:lag,price_equality_policy:'EXACT_PRICE_V1'};
function input(n){
 const candles=Array.from({length:n},(_,i)=>({open_time_ms:base+i*step,close_time_ms:base+(i+1)*step,open:100,close:100,high:i===20?150:101+(i%3)*0.1,low:98-(i%3)*0.1,closed_state:'TIME_DERIVED',canonical_symbol:'BTC/USDT',market_type:'linear_perpetual',timeframe:'1h'}));
 const asOf=candles.at(-1).close_time_ms+lag,id='fixture:'+n;
 const snapshot={contract_version:'1.1.0',snapshot_id:id,canonical_symbol:'BTC/USDT',market_type:'linear_perpetual',analysis_as_of_ms:asOf,provider_server_time_ms:asOf,provider_metadata:{time_source:'provider'},candles_by_timeframe:{'1h':candles},forming_candle_by_timeframe:{'1h':null},unclassified_candles_by_timeframe:{'1h':[]}};
 const quality_report={status:'VALID',snapshot_id:id,symbol:'BTC/USDT',timeframe:'1h',analysis_as_of_ms:asOf,validator_version:'1.1.0',policy_version:policy.b1_quality_policy_version,checked_at_ms:asOf,valid_count:n,closed_count:n};
 return {snapshot,quality_report,timeframe:'1h',analysis_as_of_ms:asOf,policy};
}
const run=n=>analyze(input(n),analyzeA),peak=r=>r.pivots.find(p=>p.price===150&&p.type==='SWING_HIGH');
const early=run(23),middle=run(26),late=run(29);
assert.equal(early.status,'VALID');assert.equal(peak(early).classification,'LOCAL');
assert.equal(peak(middle).classification,'INTERMEDIATE');assert.equal(peak(late).classification,'MAJOR');
assert.equal(peak(late).confirmations[0].available_at_ms,peak(early).local_available_at_ms);
assert.equal(peak(late).classification_available_at_ms,base+29*step+lag);
assert.deepEqual(peak(late).confirmations.filter(c=>c.available_at_ms<=middle.analysis_as_of_ms),peak(middle).confirmations);
const bad=input(30);bad.quality_report.status='STALE';assert.equal(analyze(bad,analyzeA).status,'BLOCKED');
const future=input(30);future.snapshot.analysis_as_of_ms-=step;future.analysis_as_of_ms-=step;future.snapshot.provider_server_time_ms-=step;future.quality_report.analysis_as_of_ms-=step;assert.equal(analyze(future,analyzeA).status,'BLOCKED');
assert.equal(late.authority,'DISPLAY_ONLY');
console.log('Multiscale pivots: nested 2/5/8, causal promotion, no backdating, quality gate, source parity PASS');

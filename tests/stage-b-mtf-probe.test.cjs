'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const p=require('../src/analysis/stage-b-mtf-probe.mjs').default;
assert.equal(Object.hasOwn(globalThis,'StageBMtfProbe'),false);
const legacy=require('../src/analysis/stage-b-mtf-probe.js');
assert.ok(fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8').includes(fs.readFileSync('src/analysis/stage-b-mtf-probe.js','utf8').trim()));
const tf=['1d','4h','1h'],states=['UP','DOWN','DOWN'];
let calls=0,structureCalls=0,confluenceCalls=0;
const opts={symbol:'BTCUSDT',fetchMtf:async(s,signal,policy)=>{
  assert.equal(policy.maxProviderTimeSpreadMs,2000);assert.equal(policy.closedCandleCount,260);
  calls++;if(calls===2)return {status:'INVALID',provider_time_spread_ms:2500,reasons:[{code:'MTF_PROVIDER_TIME_SPREAD_EXCEEDED'}]};
  if(calls===3)throw Error('HTTP 403');
  return {status:'VALID',directional_allowed:true,symbol:s,analysis_as_of_ms:1000,provider_time_spread_ms:200,timeframes:Object.fromEntries(tf.map((t,i)=>[t,{provider_time_ms:1000+100*i}]))};
},analyzeStructure:(entry,t,cutoff)=>{structureCalls++;assert.equal(cutoff,1000);return {structure_state:states[tf.indexOf(t)]};},
analyzeConfluence:(mtf,byTf,spread)=>{confluenceCalls++;assert.equal(spread,2000);return {status:'VALID',alignment_status:'MIXED',hierarchical_interpretation:'4H_1H_COUNTERTREND_BEARISH_VS_1D',timeframes:byTf};}};
async function exercise(p){
 calls=0;structureCalls=0;confluenceCalls=0;
 const r=await p.run(opts);assert.equal(r.valid,1);assert.equal(r.measured,2);assert.equal(r.maxObservedSpreadMs,2500);
 assert.equal(structureCalls,3);assert.equal(confluenceCalls,1);assert.equal(r.samples[0].states['1d'],'UP');
 assert.equal(r.samples[1].reasons[0],'MTF_PROVIDER_TIME_SPREAD_EXCEEDED');assert.equal(r.samples[2].status,'TRANSPORT_OR_RUNTIME_ERROR');
 assert.equal(r.authority,'DIAGNOSTIC_ONLY');assert.equal(r.policyStatus,'EXPLORATORY_NOT_CALIBRATED');
 const controller=new AbortController();controller.abort();await assert.rejects(p.run({...opts,signal:controller.signal}),/Aborted/);
 const mismatch=await p.run({...opts,rounds:1,fetchMtf:async()=>({status:'VALID',directional_allowed:true,symbol:'ETHUSDT'})});
 assert.equal(mismatch.valid,0);assert.equal(mismatch.samples[0].status,'TRANSPORT_OR_RUNTIME_ERROR');
 console.log('MTF diagnostic: mixed states, spread block, transport failure, cancellation, symbol guard, source parity PASS');
 return {r,mismatch,calls,structureCalls,confluenceCalls};
}
(async()=>{assert.deepEqual(await exercise(p),await exercise(legacy));})().catch(e=>{console.error(e);process.exitCode=1;});

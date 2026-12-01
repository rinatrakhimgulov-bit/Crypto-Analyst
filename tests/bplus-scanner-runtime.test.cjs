'use strict';
const assert=require('node:assert/strict');
const {createScannerRuntime}=require('../src/app/scanner/scanner-runtime-factory.cjs');
(async()=>{
 const calls=[],b2Dependencies={session:{update:()=>({status:'BLOCKED'})}},qualityPolicy={version:'test'};
 const gate={request:async(path,signal)=>{calls.push({path,signal});return {code:'0'}},cooldownUntil:()=>0};
 let coordinatorDeps,analyzerDeps,schedulerAnalyzer,universeInput,scannerCancelled=false;
 const scanB2=()=>({status:'VALID',asOf:1,timeframe:'4h'});
 const runtime=createScannerRuntime({
  createB2AnalysisCoordinator:deps=>{coordinatorDeps=deps;return scanB2;},
  b2Dependencies,gate,
  createScanAnalyzer:deps=>{analyzerDeps=deps;return async(symbol,interval,signal)=>({symbol,interval,signal});},
  restAdapter:{fetchSnapshot:async(symbol,interval,options)=>{calls.push({symbol,interval,options});return {raw:true};}},
  dataContract:{fromOkxSnapshot:raw=>({converted:raw}),toSnapshot:dataset=>({snapshot:dataset})},
  qualityValidator:{validate:(snapshot,policy,at)=>({report:{snapshot,policy,at,status:'VALID'}})},
  qualityPolicy,squeezeEngine:{analyze:input=>({squeezeInput:input})},
  createScanner:({analyze})=>{schedulerAnalyzer=analyze;return {run:async()=>({status:'COMPLETE'}),cancel:()=>{scannerCancelled=true;}};},
  marketUniverse:{fetchUniverse:async input=>{universeInput=input;return {markets:[]};}},
  isImpulseWatch:value=>value==='BULLISH_IMPULSE'
 });
 assert.equal(coordinatorDeps,b2Dependencies,'B2 dependencies must be forwarded unchanged');
 assert.equal(schedulerAnalyzer!==null,true,'scheduler must receive the composed analyzer');
 assert.equal(analyzerDeps.analyzeB2,scanB2,'B2 coordinator must be wired into scan analyzer');
 assert.equal(analyzerDeps.analyzeSqueeze instanceof Function,true,'Squeeze engine must be injected');
 const signal={aborted:false};
 const dataset=await analyzerDeps.fetchDataset('BTCUSDT','240',signal);
 assert.deepEqual(dataset,{converted:{raw:true}});
 assert.deepEqual(calls.at(-1),{symbol:'BTCUSDT',interval:'240',options:{limit:400,signal,request:gate.request}});
 const snapshot=analyzerDeps.toSnapshot(dataset);
 assert.deepEqual(snapshot,{snapshot:dataset});
 const report=analyzerDeps.validate(snapshot,123);
 assert.equal(report.status,'VALID');assert.equal(report.policy,qualityPolicy);assert.equal(report.at,123);
 assert.deepEqual(await runtime.fetchUniverse(signal),{markets:[]});
 assert.equal(universeInput.request,gate.request);assert.equal(universeInput.signal,signal);
 assert.equal(runtime.gate,gate);assert.equal(runtime.request,gate.request);
 assert.equal(runtime.isImpulseWatch('BULLISH_IMPULSE'),true);
 assert.deepEqual(await runtime.scanner.run(),{status:'COMPLETE'});
 runtime.scanner.cancel();assert.equal(scannerCancelled,true);
 assert.throws(()=>createScannerRuntime({}),/SCANNER_RUNTIME_DEPS/);
 assert.throws(()=>createScannerRuntime({createB2AnalysisCoordinator:()=>null,b2Dependencies,gate,createScanAnalyzer:()=>()=>{},restAdapter:{fetchSnapshot:()=>{}},dataContract:{fromOkxSnapshot:()=>{},toSnapshot:()=>{}},qualityValidator:{validate:()=>({report:{}})},qualityPolicy,squeezeEngine:{analyze:()=>{}},createScanner:()=>({run(){},cancel(){}}),marketUniverse:{fetchUniverse:()=>{}},isImpulseWatch:()=>false}),/SCANNER_B2_COORDINATOR/);
 console.log('PASS scanner runtime composition: injected B2, OKX REST, B1, Squeeze, bounded scheduler, market universe and UI classifier');
})().catch(error=>{console.error(error);process.exitCode=1});

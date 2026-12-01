(function initScannerRuntime(){
 'use strict';
 // The scanner uses the same B2 factory, but explicitly omits mutable chart AVWAP session.
 const scanB2=createB2AnalysisCoordinator({@@SCAN_B2_DEPENDENCIES@@});
 let nextRequestAt=0,blockedUntil=0;
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function request(path,signal){
  if(Date.now()<blockedUntil)throw Error('SCAN_RATE_LIMIT_COOLDOWN');
  const scheduled=Math.max(Date.now(),nextRequestAt);nextRequestAt=scheduled+300;
  if(scheduled>Date.now())await wait(scheduled-Date.now());
  if(signal?.aborted)throw signal.reason||Error('ABORTED');
  const timeout=AbortSignal.timeout(12000);
  const response=await fetch('https://www.okx.com'+path,{cache:'no-store',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(response.status===429){blockedUntil=Date.now()+60000;throw Error('OKX_HTTP_429')}
  if(!response.ok)throw Error('OKX_HTTP_'+response.status);
  const j=await response.json();if(j?.code==='50011'){blockedUntil=Date.now()+60000;throw Error('OKX_API_50011')}
  return j;
 }
 const analyze=createScanAnalyzer({fetchDataset:async(symbol,interval,signal)=>B1DataContract.fromOkxSnapshot(await OkxRestAdapter.fetchSnapshot(symbol,interval,{limit:400,signal,request})),toSnapshot:B1DataContract.toSnapshot,validate:(snapshot,at)=>B1QualityValidator.validate(snapshot,B1_QUALITY_POLICY,at).report,analyzeB2:scanB2,analyzeSqueeze:SqueezeEngine.analyze});
 const scanner=createScanner({analyze});
 // Test-only access. No user-triggered scan until UI, shared pacing and lifecycle gates are complete.
 if(new URLSearchParams(location.search).get('test')==='1'&&window.__CryptoAnalystTestHooks){
  window.__BplusScannerTestHooks=Object.freeze({scan:(markets,interval,options)=>scanner.run(markets,interval,options),cancel:scanner.cancel,universe:signal=>OkxMarketUniverse.fetchUniverse({request,signal})});
 }
})();

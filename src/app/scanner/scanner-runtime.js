(function initScannerRuntime(){
 'use strict';
 // The scanner uses the same B2 factory, but explicitly omits mutable chart AVWAP session.
 const scanB2=createB2AnalysisCoordinator({@@SCAN_B2_DEPENDENCIES@@});
 const gate=window.__BplusOkxRequestGate,request=gate.request;
 const analyze=createScanAnalyzer({fetchDataset:async(symbol,interval,signal)=>B1DataContract.fromOkxSnapshot(await OkxRestAdapter.fetchSnapshot(symbol,interval,{limit:400,signal,request})),toSnapshot:B1DataContract.toSnapshot,validate:(snapshot,at)=>B1QualityValidator.validate(snapshot,B1_QUALITY_POLICY,at).report,analyzeB2:scanB2,analyzeSqueeze:SqueezeEngine.analyze});
 const scanner=createScanner({analyze});
 if(OKX_PREVIEW)mountScannerUI({scanner,request,gate});
 // Test-only access for the independent pipeline.
 if(new URLSearchParams(location.search).get('test')==='1'&&window.__CryptoAnalystTestHooks){
  window.__BplusScannerTestHooks=Object.freeze({scan:(markets,interval,options)=>scanner.run(markets,interval,options),cancel:scanner.cancel,universe:signal=>OkxMarketUniverse.fetchUniverse({request,signal})});
 }
})();

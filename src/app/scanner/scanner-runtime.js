(function initScannerRuntime(){
 'use strict';
 // The scanner shares the Stage B coordinator but owns no chart or journal state.
 const runtime=createScannerRuntime({
  createB2AnalysisCoordinator,
  b2Dependencies:{@@SCAN_B2_DEPENDENCIES@@},
  gate:window.__BplusOkxRequestGate,
  createScanAnalyzer,
  restAdapter:OkxRestAdapter,
  dataContract:B1DataContract,
  qualityValidator:B1QualityValidator,
  qualityPolicy:B1_QUALITY_POLICY,
  squeezeEngine:SqueezeEngine,
  createScanner,
  marketUniverse:OkxMarketUniverse,
  isImpulseWatch
 });
 window.__BplusScannerRuntime=Object.freeze({...runtime,uiEnabled:OKX_PREVIEW});
 // Test-only access for the independent pipeline.
 if(new URLSearchParams(location.search).get('test')==='1'&&window.__CryptoAnalystTestHooks){
  window.__BplusScannerTestHooks=Object.freeze({
   scan:(markets,interval,options)=>runtime.scanner.run(markets,interval,options),
   cancel:()=>runtime.scanner.cancel(),
   universe:runtime.fetchUniverse
  });
 }
})();

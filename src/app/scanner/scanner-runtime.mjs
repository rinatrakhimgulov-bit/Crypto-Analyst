export function initScannerRuntime(deps){
 'use strict';
 const {window,location,URLSearchParams,gate,createScannerRuntime,createB2AnalysisCoordinator,b2Dependencies,createScanAnalyzer,OkxRestAdapter,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,SqueezeEngine,createScanner,OkxMarketUniverse,isImpulseWatch,OKX_PREVIEW}=deps;
 // The scanner shares the Stage B coordinator but owns no chart or journal state.
 const runtime=createScannerRuntime({
  createB2AnalysisCoordinator,
  b2Dependencies,
  gate,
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
 const composed=Object.freeze({...runtime,uiEnabled:OKX_PREVIEW});
 window.__BplusScannerRuntime=composed;
 // Test-only access for the independent pipeline.
 if(new URLSearchParams(location.search).get('test')==='1'&&window.__CryptoAnalystTestHooks){
  window.__BplusScannerTestHooks=Object.freeze({
   scan:(markets,interval,options)=>runtime.scanner.run(markets,interval,options),
   cancel:()=>runtime.scanner.cancel(),
   universe:runtime.fetchUniverse
  });
 }
 return composed;
}

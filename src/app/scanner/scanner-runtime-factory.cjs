'use strict';

// Composition boundary for the read-only market scanner. All provider, analysis,
// scheduling and UI dependencies are supplied by the browser host.
function createScannerRuntime(deps={}){
 const {createB2AnalysisCoordinator,b2Dependencies,gate,createScanAnalyzer,restAdapter,dataContract,qualityValidator,qualityPolicy,squeezeEngine,createScanner,marketUniverse,isImpulseWatch}=deps;
 if(typeof createB2AnalysisCoordinator!=='function'||!b2Dependencies||typeof b2Dependencies!=='object'||
    !gate||typeof gate.request!=='function'||typeof gate.cooldownUntil!=='function'||
    typeof createScanAnalyzer!=='function'||!restAdapter||typeof restAdapter.fetchSnapshot!=='function'||
    !dataContract||typeof dataContract.fromOkxSnapshot!=='function'||typeof dataContract.toSnapshot!=='function'||
    !qualityValidator||typeof qualityValidator.validate!=='function'||!qualityPolicy||
    !squeezeEngine||typeof squeezeEngine.analyze!=='function'||typeof createScanner!=='function'||
    !marketUniverse||typeof marketUniverse.fetchUniverse!=='function'||typeof isImpulseWatch!=='function'){
  throw Error('SCANNER_RUNTIME_DEPS');
 }
 const scanB2=createB2AnalysisCoordinator(b2Dependencies);
 if(typeof scanB2!=='function')throw Error('SCANNER_B2_COORDINATOR');
 const request=gate.request;
 const analyze=createScanAnalyzer({
  fetchDataset:async(symbol,interval,signal)=>dataContract.fromOkxSnapshot(await restAdapter.fetchSnapshot(symbol,interval,{limit:400,signal,request})),
  toSnapshot:dataContract.toSnapshot,
  validate:(snapshot,at)=>qualityValidator.validate(snapshot,qualityPolicy,at).report,
  analyzeB2:scanB2,
  analyzeSqueeze:squeezeEngine.analyze
 });
 if(typeof analyze!=='function')throw Error('SCANNER_ANALYZER_FACTORY');
 const scanner=createScanner({analyze});
 if(!scanner||typeof scanner.run!=='function'||typeof scanner.cancel!=='function')throw Error('SCANNER_SCHEDULER_FACTORY');
 const fetchUniverse=signal=>marketUniverse.fetchUniverse({request,signal});
 return Object.freeze({scanner,analyze,request,gate,fetchUniverse,isImpulseWatch});
}
if(typeof module==='object'&&module.exports)module.exports={createScannerRuntime};

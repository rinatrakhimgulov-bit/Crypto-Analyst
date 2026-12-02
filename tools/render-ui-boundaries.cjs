'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const BOOTSTRAPS=[
  {
    "old": "src/app/bootstrap/dashboard-bootstrap.js",
    "next": "src/app/bootstrap/dashboard-bootstrap.mjs",
    "name": "rebuildDashboardShell",
    "params": "document,window,Event,setTimeout",
    "call": "document,window,Event,setTimeout",
    "blob": "ea02d914eeef820bbe02f2cfbe09ca282a85c7a6"
  },
  {
    "old": "src/app/bootstrap/tabs-bootstrap.js",
    "next": "src/app/bootstrap/tabs-bootstrap.mjs",
    "name": "initAppTabs",
    "params": "document,window,Event",
    "call": "document,window,Event",
    "blob": "524e9ea28cbebae516a6792dcc13acced3637c04"
  },
  {
    "old": "src/app/scanner/scanner-runtime.js",
    "next": "src/app/scanner/scanner-runtime.mjs",
    "name": "initScannerRuntime",
    "params": "window,location,URLSearchParams,gate,createScannerRuntime,createB2AnalysisCoordinator,b2Dependencies,createScanAnalyzer,OkxRestAdapter,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,SqueezeEngine,createScanner,OkxMarketUniverse,isImpulseWatch,OKX_PREVIEW",
    "call": "window,location,URLSearchParams,gate:window.__BplusOkxRequestGate,createScannerRuntime,createB2AnalysisCoordinator,b2Dependencies:{@@SCAN_B2_DEPENDENCIES@@},createScanAnalyzer,OkxRestAdapter,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,SqueezeEngine,createScanner,OkxMarketUniverse,isImpulseWatch,OKX_PREVIEW",
    "blob": "780a7dcf9a8f7f9fa237d5446a1a9d5b4ba64f61"
  }
];
function renderUiBoundary(root,part,source,scannerDeps){
 const d=BOOTSTRAPS.find(e=>e.old===part.path);
 if(!d)return undefined;
 assert.equal(gitBlob(source),d.blob,'bootstrap fingerprint: '+d.old);
 const old=source.trim(),start=old.indexOf('{'),end=old.lastIndexOf('})();');
 assert.ok(start>=0&&end>start,'bootstrap wrapper');
 const body=old.slice(start+1,end).replace('b2Dependencies:{@@SCAN_B2_DEPENDENCIES@@}','b2Dependencies');
 let expected=d.name==='initScannerRuntime'
  ?'export function '+d.name+'(deps){\n \'use strict\';\n const {'+d.params+'}=deps;'+body.slice("\n 'use strict';".length)+'}\n'
  :'export function '+d.name+'({'+d.params+'}){'+body+'}\n';
 // Approved adapter-only differences: the scanner receives its gate and returns
 // its composed runtime; the compatibility host still supplies the legacy bridge.
 if(d.name==='initScannerRuntime'){
   const adapt=(from,to)=>{assert.equal(expected.split(from).length,2,'scanner adapter parity boundary');expected=expected.replace(from,()=>to);};
   adapt('gate:window.__BplusOkxRequestGate,','gate,');
   adapt('window.__BplusScannerRuntime=Object.freeze({...runtime,uiEnabled:OKX_PREVIEW});','const composed=Object.freeze({...runtime,uiEnabled:OKX_PREVIEW});\n window.__BplusScannerRuntime=composed;');
   adapt('\n }\n}\n','\n }\n return composed;\n}\n');
 }
 const moduleSource=fs.readFileSync(path.resolve(root,d.next),'utf8');
 assert.equal(moduleSource,expected,'bootstrap boundary drift: '+d.next);
 let call=d.call;
 if(call.includes('@@SCAN_B2_DEPENDENCIES@@')){
   assert.ok(typeof scannerDeps==='string'&&scannerDeps.length,'scanner dependency composition');
   call=call.replace('@@SCAN_B2_DEPENDENCIES@@',()=>scannerDeps);
 }
 return '\n'+moduleSource.slice('export '.length)+'\n'+d.name+'({'+call+'});\n';
}
module.exports={BOOTSTRAPS,renderUiBoundary};

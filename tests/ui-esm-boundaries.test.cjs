'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),{BOOTSTRAPS,renderUiBoundary}=require('../tools/render-ui-boundaries.cjs');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
for(const d of BOOTSTRAPS){
 assert.equal(typeof require('../'+d.next)[d.name],'function');
 const source=read(d.old);
 assert.throws(()=>renderUiBoundary(root,{path:d.old},source+' ','x'),/fingerprint/);
 const script=renderUiBoundary(root,{path:d.old},source,'example:null');
 new vm.Script(script);
}
require('../src/app/bootstrap/dashboard-bootstrap.mjs').rebuildDashboardShell({document:{querySelector:()=>null},window:{},Event:function(){},setTimeout(){}});
const scanner=require('../src/app/scanner/scanner-runtime.mjs').initScannerRuntime;
const runtime={scanner:{run(){},cancel(){}},fetchUniverse(){}},window={__BplusOkxRequestGate:{},__CryptoAnalystTestHooks:{}};
const gate=Object.freeze({explicit:true});
const composed=scanner({window,location:{search:'?test=1'},URLSearchParams,gate,createScannerRuntime:deps=>{assert.equal(deps.gate,gate);assert.notEqual(deps.gate,window.__BplusOkxRequestGate);assert.deepEqual(deps.b2Dependencies,{test:true});return runtime},b2Dependencies:{test:true},OKX_PREVIEW:true});
assert.equal(composed,window.__BplusScannerRuntime);
assert.equal(window.__BplusScannerRuntime.uiEnabled,true);assert.equal(typeof window.__BplusScannerTestHooks.scan,'function');
assert.equal(window.__BplusScannerRuntime.scanner,runtime.scanner);
console.log('PASS UI bootstrap ESM source parity and scanner host composition');

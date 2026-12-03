'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const PINS={
  "src/app/legacy/fragment-009.jsfrag": "909168b7ce75bf681261337f3d59560851f879d2",
  "src/app/legacy/fragment-010.jsfrag": "e240eca9cbbbaca10d00675b89cdfa5a98e075a9",
  "src/app/legacy/fragment-011.jsfrag": "fc8d3a7cf521d445b8617a634c28c0e07a37e227",
  "src/app/legacy/fragment-012.jsfrag": "20b138106378b39ba217f16bda0b0f6a2ca32a51",
  "src/app/legacy/fragment-013.jsfrag": "b95b57ce8eb0246328651c4d8729c91ebbd4e170",
  "src/app/legacy/fragment-014.jsfrag": "d5dcefd09dc805ee63662818161d11c7bb17dc45",
  "src/app/legacy/fragment-015.jsfrag": "431285c1f1f0e95fb4f10fafd3281440297a4d65",
  "src/app/legacy/fragment-016.jsfrag": "551cc7edfe64a5f2ef92ba62cb96ee48a9c2d853",
  "src/app/legacy/fragment-022-before-state.jsfrag": "320154abf8a4f165b8e606d46a9b179a5791b947",
  "src/app/legacy/fragment-022-after-state.jsfrag": "d91a26bb835f8e56603f879a5ebf5be310cda183",
  "src/app/legacy/fragment-021.jsfrag": "8bae155d143f9b3baa3e79909f2f5dc93c149fc5"
};
const MODULES=[
  {
    "id": "ui.connection-view",
    "file": "src/app/ui/connection-view.mjs",
    "name": "createConnectionView",
    "args": "document,OKX_PREVIEW,okxTicker,BybitWsClient",
    "methods": "setStatusText,renderConnStatus,setRestStatus,renderKvRows,renderReasonList,resetMetricsUi",
    "dependencies": [
      "data.okx-live-ticker",
      "data.bybit-websocket-client"
    ]
  },
  {
    "id": "ui.mtf-read-only-controller",
    "file": "src/app/ui/mtf-read-only-controller.mjs",
    "name": "createMtfReadOnlyController",
    "args": "document,state,B1MtfEngine,selectedMarketAdapter,MtfReadOnlyContext,renderKvRows,fmtPrice,fmtUtc,setTimeout,clearTimeout",
    "methods": "resetMtfReadOnly,runMtfReadOnlyObservation,attach,detach",
    "dependencies": [
      "data.b1-mtf-engine",
      "analysis.mtf-read-only-context",
      "application.application-state",
      "application.market-data-runtime",
      "ui.connection-view",
      "core.market-format"
    ]
  }
];
const MTF_EXTRA="\n    let attachedButton=null;\n    function attach(){\n      if(attachedButton)return false;\n      const button=document.getElementById('mtfReadOnlyBtn');\n      if(!button)return false;\n      button.addEventListener('click',runMtfReadOnlyObservation);\n      attachedButton=button;\n      return true;\n    }\n    function detach(){\n      if(!attachedButton)return false;\n      attachedButton.removeEventListener('click',runMtfReadOnlyObservation);\n      attachedButton=null;\n      resetMtfReadOnly();\n      return true;\n    }\n";

const BEFORE='src/app/legacy/fragment-022-before-state.jsfrag';
const AFTER='src/app/legacy/fragment-022-after-state.jsfrag';
const LISTENER="    document.getElementById('mtfReadOnlyBtn')?.addEventListener('click',runMtfReadOnlyObservation);";
function createRuntimeBoundaryRenderer(root){
  function read(p){return fs.readFileSync(path.resolve(root,p),'utf8');}
  const originals=new Map(Object.entries(PINS).map(([p,sha])=>{
    const source=read(p);assert.equal(gitBlob(source),sha,'runtime boundary fingerprint '+p);return [p,source];
  }));
  function factory(d,body,extra=''){
    const source=read(d.file);
    const frozen='export function '+d.name+'({'+d.args+'}){\n'+body+extra+'\n    return Object.freeze({'+d.methods+'});\n}\n';
    if(d.id==='ui.mtf-read-only-controller'){
      // Stage F native ESM extension. The frozen compatibility artifact deliberately retains the exact legacy implementation.
      assert.equal(gitBlob(source),'999eaf793be791999058de08fb7d49436b606073','reviewed Stage F MTF controller + read-only B7 R1/R2 source fingerprint');
      return frozen.slice('export '.length);
    }
    assert.equal(source,frozen,'runtime body parity '+d.file);
    return source.slice('export '.length);
  }
  const connection=MODULES[0],mtf=MODULES[1],before=originals.get(BEFORE),after=originals.get(AFTER);
  const cStart=before.indexOf('    function setStatusText('),mEnd=after.indexOf('    // Единственное место создания 30-секундного REST-polling.');
  assert.ok(cStart>=0&&mEnd>0,'runtime extraction boundaries');
  const rawMtf=after.slice(0,mEnd);
  assert.equal(rawMtf.split(LISTENER).length,2,'MTF event boundary');
  const connectionCode=factory(connection,before.slice(cStart))+
    'const connectionView=createConnectionView({'+connection.args+'});\n'+
    'const {'+connection.methods+'}=connectionView;\n';
  const mtfCode=factory(mtf,rawMtf.replace(LISTENER,''),MTF_EXTRA)+
    'const mtfReadOnlyController=createMtfReadOnlyController({'+mtf.args+'});\n'+
    'const {resetMtfReadOnly,runMtfReadOnlyObservation}=mtfReadOnlyController;\n'+
    'mtfReadOnlyController.attach();\n';
  return Object.freeze({
    verify(part,source){if(originals.has(part.path))assert.equal(source,originals.get(part.path),'runtime fragment drift '+part.path);},
    comment(part,source){if(!/fragment-0(?:09|10|11|12|13|14|15|16)\.jsfrag$/.test(part.path))return undefined;assert.ok(/^\s*\/\*[^]*?\*\/\s*$/.test(source),'comment-only fragment changed');return '\n';},
    connection(source){const i=source.indexOf('    function setStatusText(');assert.ok(i>=0);assert.equal(source.slice(i),before.slice(cStart));return source.slice(0,i)+connectionCode;},
    mtf(source){const i=source.indexOf('    // Единственное место создания 30-секундного REST-polling.');assert.ok(i>0);assert.equal(source.slice(0,i),rawMtf);return mtfCode+source.slice(i);}
  });
}
module.exports={createRuntimeBoundaryRenderer,MODULES,PINS};

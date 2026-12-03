'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const C={
  "aPath": "src/app/legacy/fragment-023-after-journal.jsfrag",
  "bPath": "src/app/legacy/fragment-024-before-load.jsfrag",
  "pins": [
    "0770e57b8747616d6444532359a58d8c125f3cf5",
    "adc9e913b3cb07cd7d482d64f5d55f2247380744"
  ],
  "tf": "    function tfLabel(interval) {",
  "reset": "    function resetB7Panel(",
  "mtf": "    let stageBMtfController=null,stageBMtfGeneration=0;",
  "panel": "    function renderStageBAvwap(result){",
  "market": "    function renderSuccess(dataset, analysis) {",
  "hooks": "    if (new URLSearchParams(window.location.search).get('test') === '1') {",
  "block": "      let b2Result;\n      try {\n        b2Result = runB2Analysis(dataset);\n      } catch (error) {\n        b2Result = { status: 'BLOCKED', stage: 'B2-runtime', reasons: [error && error.message ? error.message : 'B2_RUNTIME_ERROR'] };\n      }\n",
  "panelDeps": "document,fmtPrice,fmtUtc,renderKvRows,Date",
  "panelMethods": "resetB7Panel,resetTechnicalVisionPanel,renderStageBAvwap,renderStageBHeatmap,resetB2Panel,renderAvwapPanel,renderB2Panel,renderB7Panel,describeTechnicalVisionContext,describeTechnicalVisionScenario,renderTechnicalVisionPanel,resetAdvancedAnalyticsPanel,renderAdvancedAnalyticsPanel",
  "viewDeps": "document,Date,fmtPrice,fmtUtc,clearLiveDataState,avwapChartSession,resetMtfReadOnly,resetMetricsUi,resetB2Panel,resetB7Panel,setRestStatus,renderReasonList,chart,journalUpdateCaptureAvailability,renderKvRows,freshLiveTicker,renderB2Panel,renderAvwapPanel,renderB7Panel,renderTechnicalVisionPanel,renderAdvancedAnalyticsPanel,reapplyLiveKlineAfterRest,OKX_PREVIEW,okxApplyFormingTicker,state,renderLivePrice,renderLiveDiagnostics,makeKey,B1QualityValidator,B1_QUALITY_POLICY,BasicAnalyticsEngine,renderSuccess,selectedMarketAdapter",
  "viewMethods": "tfLabel,setStaleBanner,clearDisplayForNewInstrument,renderMarketView,renderError",
  "panelPath": "src/app/ui/analysis-panels.mjs",
  "viewPath": "src/app/ui/market-view.mjs"
};

function createPresentationBoundaryRenderer(root){
  const read=p=>fs.readFileSync(path.resolve(root,p),'utf8');
  const a=read(C.aPath),b=read(C.bPath);
  assert.equal(gitBlob(a),C.pins[0],'presentation fingerprint A');
  assert.equal(gitBlob(b),C.pins[1],'presentation fingerprint B');
  const index=(s,m)=>{const i=s.indexOf(m);assert.ok(i>=0,'presentation boundary '+m);return i;};
  const once=(s,x,y)=>{assert.equal(s.split(x).length,2,'presentation replacement '+x);return s.replace(x,()=>y);};
  const panelBody=a.slice(index(a,C.reset),index(a,C.mtf))+a.slice(index(a,C.panel))+b.slice(0,index(b,C.market));
  const viewBody=once(a.slice(index(a,C.tf),index(a,C.reset)),"      if (interval === '60') return '1H';","      if (interval === '15') return '15M';\n      if (interval === '60') return '1H';")+once(once(b.slice(index(b,C.market)),'function renderSuccess(dataset, analysis) {','function renderMarketView({dataset,analysis,b2Result}) {'),C.block,'');
  function emit(file,name,deps,methods,body){
    const src=read(file);
    const frozen='export function '+name+'({'+deps+'}){\n'+body+'\n    return Object.freeze({'+methods+'});\n}\n';
    const expected=file===C.viewPath?once(frozen,"      if (interval === '15') return '15M';","      if (interval === '5') return '5M';\n      if (interval === '15') return '15M';"):frozen;
    assert.equal(src,expected,'presentation body parity '+file);
    return frozen.slice('export '.length);
  }
  const panel=emit(C.panelPath,'createAnalysisPanels',C.panelDeps,C.panelMethods,panelBody);
  const view=emit(C.viewPath,'createMarketView',C.viewDeps,C.viewMethods,viewBody);
  const bindings=C.viewDeps.split(',').map(d=>d==='renderSuccess'?'renderSuccess:(...args)=>renderSuccess(...args)':d==='okxApplyFormingTicker'?'okxApplyFormingTicker:tick=>okxLiveTickController?.applyFormingTicker(tick)??false':d).join(',');
  const hooks=a.slice(index(a,C.hooks),index(a,C.tf));
  return Object.freeze({
    verify(part,source){if(part.path===C.aPath)assert.equal(source,a);if(part.path===C.bPath)assert.equal(source,b);},
    render(presentationFactory,source){
      assert.equal(source,b,'market presentation source');
      return '\n'+panel+'const analysisPanels=createAnalysisPanels({'+C.panelDeps+'});\nconst {'+C.panelMethods+'}=analysisPanels;\n'+
        view+'const marketView=createMarketView({'+bindings+'});\nconst {'+C.viewMethods+'}=marketView;\n'+
        presentationFactory+'\nconst renderSuccess=createMarketPresentationCoordinator({runB2Analysis,present:renderMarketView});\n'+hooks;
    }
  });
}
module.exports={createPresentationBoundaryRenderer};

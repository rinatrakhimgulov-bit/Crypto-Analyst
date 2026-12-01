'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const {render,gitBlob}=require('./build-stage-b-compat.cjs');
const {validateRepository}=require('./validate-module-architecture.cjs');
const bindings={
  "src/app/analysis/b2-analysis-coordinator.cjs": "const runB2Analysis=createB2AnalysisCoordinator({B2CausalSwingEngine, StageBMultiScaleSwings, B2BSwingSequenceEngine, B2HTrendlineEngine, B2CSwingStructureEngine, B2DSupportResistanceEngine, B2EBreakoutRetestEngine, B2DZoneContextEngine, StageBZoneRelevance, StageBLevelHeatmap, StageBAnchoredVwap, B2EBreakoutQualityEngine, MarketRegimeEngine, MarketImpulseEventEngine, B2GChartProjectionEngine, B7ExplainableSetupEngine, ShadowDecisionEngine, EntryReadinessEngine, CausalEvidencePipeline, TechnicalVisionEngine, B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B2_POLICY_D, B2_POLICY_E, B2D_ZONE_CONTEXT_POLICY, B1_QUALITY_POLICY, B2E_BREAKOUT_QUALITY_POLICY, MARKET_REGIME_POLICY, MARKET_IMPULSE_POLICY, B2_POLICY_G, B7_POLICY, B1_FINALITY_SAFETY_LAG_MS, medianB2, avwapChartSession});",
  "src/app/analysis/basic-analytics-engine.cjs": "const BasicAnalyticsEngine=createBasicAnalyticsEngine({B1QualityValidator,B1_QUALITY_POLICY,fmtPrice});",
  "src/app/chart/candle-chart.cjs": "const CandleChart=createCandleChartClass({window,ResizeObserver:window.ResizeObserver,fmtPrice});",
  "src/app/runtime/application-state.cjs": "const state=createApplicationState();",
  "src/app/journal/journal-service.cjs": "const journalService=createJournalService({window,JournalLocalArchive,journalUpdateCaptureAvailability,journalRender,cloudPushSchedule});\nconst journalState=journalService.state;\nconst {JOURNAL_STORAGE_KEY,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,JOURNAL_RECORD_SCHEMA_VERSION,JOURNAL_MAX_OBSERVATIONS,JOURNAL_MAX_FOLLOWUPS,JOURNAL_MAX_TRADES,JOURNAL_MAX_CANDLES}=journalService.constants;\nconst journalInitialize=journalService.initialize,journalWriteEnvelope=journalService.write,journalValidateEnvelope=journalService.validate,journalFreezeEnvelope=journalService.freeze,journalEmptyEnvelope=journalService.empty,journalSameRecord=journalService.same,journalId=journalService.id,journalClone=journalService.clone,journalCanonical=journalService.canonical,journalDeepFreeze=journalService.deepFreeze;",
  "src/app/runtime/load-and-analyze.cjs": "const loadAndAnalyze=createLoadAndAnalyze({state, AbortController, makeKey, BybitWsClient, clearDisplayForNewInstrument, setRestStatus, selectedMarketAdapter, B1DataContract, B1QualityValidator, B1_QUALITY_POLICY, Date, BasicAnalyticsEngine, renderSuccess, journalAutoCaptureObservation, renderError});"
};
function modularRender(rootDir=root){
  validateRepository(rootDir);
  const used=new Set();
  const result=render(rootDir,{transformPart(part,text){
    if(part.path==='src/app/legacy/fragment-021.jsfrag'){
      const adapterPath='src/app/runtime/market-adapter-selection.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,adapterPath),'utf8');
      const footer=/\\nmodule\\.exports\\s*=\\s*\\{[^}]+\\};\\s*$/;
      assert.ok(footer.test(code),'missing market adapter selection export');
      const factory=code.replace(footer,'').replace(/^'use strict';\\s*/,'');
      const from="    const OKX_PREVIEW = new URLSearchParams(window.location.search).get('venue') === 'okx';";
      const to="\n    // BEGIN EMBEDDED OKX LIVE TICKER";
      const start=text.indexOf(from),end=text.indexOf(to,start);
      assert.ok(start>=0&&end>start,'market adapter source boundary changed');
      const originalBody=text.slice(start,end);
      const compat=code.match(/\\/\\/ @ca-compat-body:start\\n([\\s\\S]*?)\\n\\s*\\/\\/ @ca-compat-body:end/);
      assert.ok(compat,'missing market adapter compatibility body');
      assert.equal(originalBody.trim(),compat[1].trim(),'market adapter body drifted from legacy source');
      const binding=[
        'const marketAdapterSelection=createMarketAdapterSelection({window,URLSearchParams,OkxRestAdapter,B1DataContract,BybitAdapter});',
        'const {OKX_PREVIEW,OkxPreviewAdapter,selectedMarketAdapter}=marketAdapterSelection;'
      ].join(String.fromCharCode(10));
      const output=text.slice(0,start)+factory+'\\n'+binding+text.slice(end);
      used.add(adapterPath);
      return output;
    }
    if(part.path==='src/app/legacy/fragment-022-after-state.jsfrag'){
      const lifecyclePath='src/app/runtime/live-data-lifecycle.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,lifecyclePath),'utf8');
      const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing live lifecycle export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      const from='    const LIVE_TICKER_STALE_MS = 10000;';
      const to="\n\n    const chart = new CandleChart(document.getElementById('chartCanvas'));";
      const start=text.indexOf(from),end=text.indexOf(to,start);
      assert.ok(start>=0&&end>start,'live lifecycle source boundary changed');
      const originalBody=text.slice(start,end);
      const compat=code.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
      assert.ok(compat,'missing live lifecycle compatibility body');
      assert.equal(originalBody.trim(),compat[1].trim(),'live lifecycle body drifted from legacy source');
      const binding=[
        "const liveDataLifecycle=createLiveDataLifecycle({",
        "  state,makeKey,document,OKX_PREVIEW,okxTicker,BybitWsClient,fmtPrice,",
        "  B1_FINALITY_SAFETY_LAG_MS,POLL_INTERVAL_MS,",
        "  loadAndAnalyze:(...args)=>loadAndAnalyze(...args),BybitAdapter,",
        "  Date,setTimeout,clearTimeout,setInterval,clearInterval,console",
        "});",
        "const {",
        "  LIVE_TICKER_STALE_MS,LIVE_KLINE_STALE_MS,LIVE_CONFIRM_RECONCILE_DELAY_MS,",
        "  clearLiveDataState,renderLiveDiagnostics,freshLiveTicker,isOlderProviderEvent,",
        "  renderLivePrice,scheduleLiveRestReconciliation,handleLiveTicker,freshLiveKline,",
        "  reapplyLiveKlineAfterRest,handleLiveKline,startPeriodicPoll,stopPeriodicPoll",
        "}=liveDataLifecycle;"
      ].join(String.fromCharCode(10));
      let output=text.slice(0,start)+factory+'\n'+binding+text.slice(end);
      const chartLine="    const chart = new CandleChart(document.getElementById('chartCanvas'));";
      assert.equal(output.split(chartLine).length,2,'chart attach point changed');
      output=output.replace(chartLine,chartLine+'\n    liveDataLifecycle.setChart(chart);');
      const controlsPath='src/app/ui/chart-controls.cjs';
      const controlsCode=fs.readFileSync(path.resolve(rootDir,controlsPath),'utf8');
      const controlsFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(controlsFooter.test(controlsCode),'missing chart controls export');
      const controlsFactory=controlsCode.replace(controlsFooter,'').replace(/^'use strict';\s*/,'');
      const controlsFrom='    // Compact TradingView-style chart controls.';
      const controlsEndMarker='    syncChartDisplayControls();';
      const controlsStart=output.indexOf(controlsFrom),controlsEnd=output.lastIndexOf(controlsEndMarker)+controlsEndMarker.length;
      assert.ok(controlsStart>=0&&controlsEnd>controlsStart,'chart controls source boundary changed');
      const originalControls=output.slice(controlsStart,controlsEnd);
      const controlsCompat=controlsCode.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
      assert.ok(controlsCompat,'missing chart controls compatibility body');
      assert.equal(originalControls.trim(),controlsCompat[1].trim(),'chart controls body drifted from legacy source');
      const controlsBinding=[
        'const chartControls=createChartControls({document,chart});',
        'const {syncChartDisplayControls}=chartControls;'
      ].join(String.fromCharCode(10));
      output=output.slice(0,controlsStart)+controlsFactory+'\n'+controlsBinding+output.slice(controlsEnd);
      used.add(lifecyclePath);
      used.add(controlsPath);
      return output;
    }
    if(part.path==='src/app/legacy/fragment-024-before-load.jsfrag'){
      const presentationPath='src/app/runtime/market-presentation.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,presentationPath),'utf8');
      const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing presentation export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      const header="function renderSuccess(dataset, analysis) {", block="      let b2Result;\n      try {\n        b2Result = runB2Analysis(dataset);\n      } catch (error) {\n        b2Result = { status: 'BLOCKED', stage: 'B2-runtime', reasons: [error && error.message ? error.message : 'B2_RUNTIME_ERROR'] };\n      }\n";
      assert.equal(text.split(header).length,2,'renderSuccess boundary changed');
      assert.equal(text.split(block).length,2,'embedded analysis boundary changed');
      const declaration='\n'+factory+'\nconst renderSuccess=createMarketPresentationCoordinator({runB2Analysis,present:renderMarketView});\nfunction renderMarketView({dataset,analysis,b2Result}) {';
      const result=text.replace(header,()=>declaration).replace(block,'');
      used.add(presentationPath);
      return result;
    }
    if(part.mode!=='compat-body')return undefined;
    const binding=bindings[part.path];assert.ok(binding,'missing binding '+part.path);
    assert.ok(!used.has(part.path),'duplicate factory '+part.path);used.add(part.path);
    const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
    assert.ok(footer.test(text),'unexpected export '+part.path);
    return '\n'+text.replace(footer,'').replace(/^'use strict';\s*/,'')+'\n'+binding+'\n';
  }});
  assert.equal(used.size,Object.keys(bindings).length+4,'missing runtime factory');
  let html=result.html;
  for(const [from,to] of [
    ["const tx=journalDb.transaction('journal','readonly')","const tx=journalService.getDatabase().transaction('journal','readonly')"],
    ["const tx=journalDb.transaction('journal','readwrite')","const tx=journalService.getDatabase().transaction('journal','readwrite')"],
    ["},journalDb&&window.crypto?.subtle?cloudReceipts:null);","},journalService.getDatabase()&&window.crypto?.subtle?cloudReceipts:null);"],
    ['<meta name="crypto-analyst-build" content="stage-b-okx-ws-preview-2026-12-01" />','<meta name="crypto-analyst-build" content="bplus-modular-runtime-candidate" />']
  ]){assert.equal(html.split(from).length,2,'unexpected binding '+from);html=html.replace(from,to);}
  return {html,factories:[...used]};
}
if(require.main===module){
  const result=modularRender(),out=path.join(root,'dist','bplus-modular.html');
  fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,result.html,'utf8');
  console.log(JSON.stringify({output:'dist/bplus-modular.html',bytes:Buffer.byteLength(result.html),git_blob:gitBlob(result.html),factories:result.factories}));
}
module.exports={modularRender};

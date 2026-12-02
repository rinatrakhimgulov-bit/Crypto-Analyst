'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const {render,gitBlob}=require('./build-stage-b-compat.cjs');
const {validateRepository}=require('./validate-module-architecture.cjs');
const {ENGINES,renderAnalysisModule}=require('./render-analysis-esm.cjs');
const {createLegacyBoundaryRenderer}=require('./render-legacy-boundaries.cjs');
const {renderUiBoundary}=require('./render-ui-boundaries.cjs');
const {createRuntimeBoundaryRenderer}=require('./render-runtime-boundaries.cjs');
const {createPresentationBoundaryRenderer}=require('./render-presentation-boundaries.cjs');
const {createStageABoundary}=require('./render-stage-a-boundary.cjs');
const {createHostCompositionRenderer}=require('./render-host-composition.cjs');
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
  const used=new Set(), analysisModules=new Set();
  const renderLegacyBoundary=createLegacyBoundaryRenderer(rootDir);
  const runtimeBoundaries=createRuntimeBoundaryRenderer(rootDir);
  const presentationBoundaries=createPresentationBoundaryRenderer(rootDir);
  const stageA=createStageABoundary(rootDir);
  const hostComposition=createHostCompositionRenderer(rootDir,used);
  const result=render(rootDir,{transformPart(part,text){
    runtimeBoundaries.verify(part,text);
    presentationBoundaries.verify(part,text);
    const stageAPart=stageA.part(part,text);
    if(stageAPart!==undefined){if(part.path==='src/app/legacy/fragment-034.jsfrag')text=stageAPart;else return stageAPart;}
    const comment=runtimeBoundaries.comment(part,text);
    if(comment!==undefined)return comment;
    const analysis=renderAnalysisModule(rootDir,part,text);
    if(analysis!==undefined){assert.ok(!analysisModules.has(part.path),'duplicate analytical module '+part.path);analysisModules.add(part.path);return analysis;}
    const uiBoundary=renderUiBoundary(rootDir,part,text);
    if(uiBoundary!==undefined)return uiBoundary;
    const boundary=renderLegacyBoundary(part,text);
    if(boundary!==undefined)return boundary;
    if(part.path==='src/app/legacy/fragment-005.jsfrag'){
      const clientPath='src/data/bybit-websocket-client.cjs';
      const clientCode=fs.readFileSync(path.resolve(rootDir,clientPath),'utf8');
      const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(footer.test(clientCode),'missing Bybit WebSocket client export');
      const clientFactory=clientCode.replace(footer,'').replace(/^'use strict';\s*/,'');
      const clientStart="    const BybitWsClient = {";
      const clientEnd="\n\n\n    // B2-A..B2-G research engines are inlined for the single-file iPhone prototype.";
      const clientI=text.indexOf(clientStart),clientJ=text.indexOf(clientEnd,clientI);
      assert.ok(clientI>=0&&clientJ>clientI,'Bybit WebSocket client boundary changed');
      const compat=clientCode.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
      assert.ok(compat,'missing Bybit WebSocket client parity markers');
      assert.equal(compat[1].trim(),text.slice(clientI,clientJ).trim(),'Bybit WebSocket client must remain byte-equivalent to legacy body');
      const binding=[
        stageA.host,
        clientFactory,
        "const BybitWsClient=createBybitWebSocketClient({window,document,navigator,Date,console,...browserTransportHost});"
      ].join('\n')+'\n';
      used.add(clientPath);
      return text.slice(0,clientI)+binding+text.slice(clientJ);
    }
    const finalHost=hostComposition.render(part,text);
    if(finalHost!==undefined)return finalHost;
    if(part.path==='src/app/legacy/fragment-021.jsfrag'){
      const dataPath='src/app/data/market-data-runtime.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,dataPath),'utf8');
      const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing market data runtime export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      const start="    const OKX_PREVIEW = new URLSearchParams(window.location.search).get('venue') === 'okx';";
      const end="    const selectedMarketAdapter=OKX_PREVIEW?OkxPreviewAdapter:BybitAdapter;";
      const i=text.indexOf(start),j=text.indexOf(end,i);
      assert.ok(i>=0&&j>=i&&text.indexOf(start,i+1)===-1,'provider selection boundary changed');
      const binding=[
        "const marketDataRuntime=createMarketDataRuntime({window,BybitAdapter,OkxRestAdapter,B1DataContract});",
        "const OKX_PREVIEW=marketDataRuntime.isOkxPreview;",
        "const selectedMarketAdapter=marketDataRuntime.selectedMarketAdapter;",
        "const makeKey=marketDataRuntime.makeKey;"
      ].join('\n')+'\n';
      used.add(dataPath);
      return text.slice(0,i)+factory+'\n'+binding+text.slice(j+end.length);
    }
    if(part.path==='src/app/legacy/fragment-022-before-state.jsfrag'){
      const start="    const okxTicker = OKX_PREVIEW ? OkxLiveTicker.create({";
      const end="    function setStatusText(el, text, cls) {";
      const i=text.indexOf(start),j=text.indexOf(end,i);
      assert.ok(i>=0&&j>i&&text.indexOf(start,i+1)===-1,'OKX tick callback boundary changed');
      const original=text.slice(i,j);
      assert.ok(original.includes('function okxApplyFormingTicker(tick)')&&original.includes('function handleOkxTick(tick)')&&original.includes('function makeKey(symbol, interval)'),'legacy live-tick functions changed');
      const replacement=[
        "    let okxLiveTickController=null;",
        "    const okxTicker = OKX_PREVIEW ? OkxLiveTicker.create({",
        "      onTick:handleOkxTick,onStatus:()=>{renderConnStatus();renderLivePrice();renderLiveDiagnostics();}",
        "    }) : null;",
        "    function handleOkxTick(tick){",
        "      if(okxLiveTickController)okxLiveTickController.handleTick(tick);",
        "    }",
        ""
      ].join('\n')+'\n';
      return runtimeBoundaries.connection(text.slice(0,i)+replacement+text.slice(j));
    }
    if(part.path==='src/app/legacy/fragment-022-after-state.jsfrag'){
      const lifecyclePath='src/app/runtime/live-data-lifecycle.cjs';
      const lifecycleCode=fs.readFileSync(path.resolve(rootDir,lifecyclePath),'utf8');
      const lifecycleFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(lifecycleFooter.test(lifecycleCode),'missing live data lifecycle export');
      const lifecycleFactory=lifecycleCode.replace(lifecycleFooter,'').replace(/^'use strict';\s*/,'');
      const lifecycleStart="    const LIVE_TICKER_STALE_MS = 10000;";
      const lifecycleEnd="\n\n    const chart = new CandleChart(document.getElementById('chartCanvas'));";
      const lifecycleI=text.indexOf(lifecycleStart),lifecycleJ=text.indexOf(lifecycleEnd,lifecycleI);
      assert.ok(lifecycleI>=0&&lifecycleJ>lifecycleI,'live data lifecycle boundary changed');
      const compat=lifecycleCode.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
      assert.ok(compat,'missing live data lifecycle parity markers');
      assert.equal(compat[1].trim(),text.slice(lifecycleI,lifecycleJ).trim(),'live data lifecycle must remain byte-equivalent to legacy body');
      const lifecycleBinding=[
        lifecycleFactory,
        "    const liveDataLifecycle=createLiveDataLifecycle({",
        "      state,makeKey,document,OKX_PREVIEW,okxTicker,BybitWsClient,fmtPrice,",
        "      B1_FINALITY_SAFETY_LAG_MS,POLL_INTERVAL_MS,Date,console,...browserTransportHost,",
        "      loadAndAnalyze:(...args)=>loadAndAnalyze(...args),BybitAdapter",
        "    });",
        "    const {LIVE_TICKER_STALE_MS,LIVE_KLINE_STALE_MS,LIVE_CONFIRM_RECONCILE_DELAY_MS,",
        "      clearLiveDataState,renderLiveDiagnostics,freshLiveTicker,isOlderProviderEvent,",
        "      renderLivePrice,scheduleLiveRestReconciliation,handleLiveTicker,freshLiveKline,",
        "      reapplyLiveKlineAfterRest,handleLiveKline,startPeriodicPoll,stopPeriodicPoll",
        "    }=liveDataLifecycle;"
      ].join('\n')+'\n';
      let transformed=text.slice(0,lifecycleI)+lifecycleBinding+text.slice(lifecycleJ);
      const chartDeclaration="    const chart = new CandleChart(document.getElementById('chartCanvas'));";
      assert.equal(transformed.split(chartDeclaration).length,2,'chart instance declaration changed');
      transformed=transformed.replace(chartDeclaration,chartDeclaration+"\n    liveDataLifecycle.setChart(chart);");
      const chartStart="    // Compact TradingView-style chart controls.";
      const chartEnd="    syncChartDisplayControls();";
      const chartI=transformed.indexOf(chartStart),chartJ=transformed.lastIndexOf(chartEnd);
      assert.ok(chartI>=0&&chartJ>chartI,'chart controls boundary changed');
      const chartBlock=transformed.slice(chartI,chartJ+chartEnd.length);
      assert.ok(chartBlock.includes("data-ca-chart-action")&&chartBlock.includes("data-chart-mode")&&chartBlock.includes("data-chart-layer"),'chart controls handlers changed');
      const chartReplacement=[
        "    let applicationBootstrap=null;",
        "    function syncChartDisplayControls(){if(applicationBootstrap)applicationBootstrap.chartControlsController.sync();}",
        ""
      ].join('\n')+'\n';
      used.add(lifecyclePath);
      return runtimeBoundaries.mtf(transformed.slice(0,chartI)+chartReplacement+transformed.slice(chartJ+chartEnd.length));
    }
    if(part.path==='src/app/legacy/fragment-023-after-journal.jsfrag'){
      const viewPath='src/app/journal/journal-view-controller.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,viewPath),'utf8');
      const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing journal view controller export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      const selectorsStart="    function journalRenderSelectors() {";
      const addFollowupStart="    async function journalAddFollowup(input) {";
      const selectorsI=text.indexOf(selectorsStart),selectorsJ=text.indexOf(addFollowupStart,selectorsI);
      assert.ok(selectorsI>=0&&selectorsJ>selectorsI,'journal selector boundary changed');
      const withoutSelectors=text.slice(0,selectorsI)+text.slice(selectorsJ);
      const statusStart="    function journalSetStatus(message, kind = '') {";
      const captureStart="    function journalCanCapture() {";
      const statusI=withoutSelectors.indexOf(statusStart),captureI=withoutSelectors.indexOf(captureStart,statusI);
      assert.ok(statusI>=0&&captureI>statusI,'journal view boundary changed');
      const original=withoutSelectors.slice(statusI,captureI);
      assert.ok(original.includes('function journalRender() {'),'journal render function missing');
      const replacement=[
        factory,
        'var journalViewController=null;',
        "function journalSetStatus(message,kind=''){if(journalViewController)return journalViewController.setStatus(message,kind);}",
        'function journalRender(){if(journalViewController)return journalViewController.render();}',
        'function journalRenderSelectors(){if(journalViewController)return journalViewController.renderSelectors();}',
        'journalViewController=createJournalViewController({document,journalState,fmtPrice,Date});'
      ].join('\n')+'\n';
      used.add(viewPath);
      const withView=withoutSelectors.slice(0,statusI)+replacement+withoutSelectors.slice(captureI);
      const operationsPath='src/app/journal/journal-operations-controller.cjs';
      const operationsCode=fs.readFileSync(path.resolve(rootDir,operationsPath),'utf8');
      const operationsFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(operationsFooter.test(operationsCode),'missing journal operations controller export');
      const operationsFactory=operationsCode.replace(operationsFooter,'').replace(/^'use strict';\s*/,'');
      const canStart="    function journalCanCapture() {";
      const updateStart="    function journalUpdateCaptureAvailability() {";
      const canI=withView.indexOf(canStart),updateI=withView.indexOf(updateStart,canI);
      assert.ok(canI>=0&&updateI>canI,'journal capture admission boundary changed');
      const canBlock=withView.slice(canI,updateI);
      assert.ok(canBlock.includes('JOURNAL_MAX_OBSERVATIONS'),'journal capture gate body changed');
      const withCan=withView.slice(0,canI)+
        'function journalCanCapture(){return journalOperationsController?journalOperationsController.canCapture():false;}\n'+
        withView.slice(updateI);
      const operationStart="    function journalCaptureKey(dataset, analysis, report) {";
      const tfStart="    function tfLabel(interval) {";
      const hooksStart="    if (new URLSearchParams(window.location.search).get('test') === '1') {";
      const operationI=withCan.indexOf(operationStart);
      const hooksI=withCan.indexOf(hooksStart,operationI),tfI=withCan.indexOf(tfStart,hooksI);
      assert.ok(operationI>=0&&hooksI>operationI&&tfI>hooksI,'journal operation/test-hook boundary changed');
      const operationBlock=withCan.slice(operationI,hooksI);
      const testHooksBlock=withCan.slice(hooksI,tfI);
      assert.ok(testHooksBlock.includes('window.__CryptoAnalystTestHooks = Object.freeze('),'journal test hooks missing');

      assert.ok(operationBlock.includes('async function journalCaptureObservation')&&
        operationBlock.includes('async function journalAddActualTrade'),'journal operations are incomplete');
      const operationBinding=[
        operationsFactory,
        'var journalOperationsController=null;',
        'function journalCaptureKey(...args){return journalOperationsController.captureKey(...args);}',
        'async function journalCaptureObservation(...args){return journalOperationsController.captureObservation(...args);}',
        'async function journalAutoCaptureObservation(){return journalOperationsController.autoCaptureObservation();}',
        'function journalExport(){return journalOperationsController.exportJournal();}',
        'async function journalImportEnvelope(...args){return journalOperationsController.importEnvelope(...args);}',
        'async function journalImportFile(...args){return journalOperationsController.importFile(...args);}',
        'async function journalAddFollowup(...args){return journalOperationsController.addFollowup(...args);}',
        'async function journalAddActualTrade(...args){return journalOperationsController.addActualTrade(...args);}',
        'journalOperationsController=createJournalOperationsController({document,window,state,makeKey,journalState,JOURNAL_MAX_OBSERVATIONS,JOURNAL_MAX_CANDLES,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,JOURNAL_RECORD_SCHEMA_VERSION,journalWriteEnvelope,journalValidateEnvelope,journalId,journalClone,journalSameRecord,JournalCapturePolicy,fmtPrice,freshLiveTicker,runB2Analysis,OKX_PREVIEW,Blob,URL,setStatus:journalSetStatus,Date});'
      ].join('\n')+'\n';
      used.add(operationsPath);
      const mtfPath='src/app/runtime/stage-b-mtf-controller.cjs';
      const mtfCode=fs.readFileSync(path.resolve(rootDir,mtfPath),'utf8');
      const mtfFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(mtfFooter.test(mtfCode),'missing Stage B MTF controller export');
      const mtfFactory=mtfCode.replace(mtfFooter,'').replace(/^'use strict';\s*/,'');
      const result=withCan.slice(0,operationI)+operationBinding+testHooksBlock+withCan.slice(tfI);
      const mtfStart="    let stageBMtfController=null,stageBMtfGeneration=0;";
      const mtfEnd="    function renderStageBAvwap(result){";
      const mtfI=result.indexOf(mtfStart),mtfJ=result.indexOf(mtfEnd,mtfI);
      assert.ok(mtfI>=0&&mtfJ>mtfI,'Stage B MTF probe boundary changed');
      const originalMtf=result.slice(mtfI,mtfJ);
      assert.ok(originalMtf.includes('async function runStageBMtf()')&&originalMtf.includes('StageBMtfProbe.run(')&&originalMtf.includes('B2FMtfStructureConfluenceEngine.analyze('),'Stage B MTF probe implementation changed');
      const mtfBinding=[
        mtfFactory,
        "const stageBMtfController=createStageBMtfController({document,state,AbortController,StageBMtfProbe,B1MtfEngine,selectedMarketAdapter,B2CausalSwingEngine,B2BSwingSequenceEngine,B2CSwingStructureEngine,B2FMtfStructureConfluenceEngine,B2_POLICY_A,B2_POLICY_B,B2_POLICY_C,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,B1_FINALITY_SAFETY_LAG_MS,renderKvRows,Date});"
      ].join('\n')+'\n';
      used.add(mtfPath);
      return withCan.slice(0,operationI)+operationBinding+mtfBinding;
    }
    if(part.path==='src/app/legacy/fragment-024-before-load.jsfrag'){
      const presentationPath='src/app/runtime/market-presentation.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,presentationPath),'utf8');
      const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing presentation export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      used.add(presentationPath);
      return presentationBoundaries.render(factory,text);
    }
    if(part.mode!=='compat-body')return undefined;
    const binding=bindings[part.path];assert.ok(binding,'missing binding '+part.path);
    assert.ok(!used.has(part.path),'duplicate factory '+part.path);used.add(part.path);
    const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
    assert.ok(footer.test(text),'unexpected export '+part.path);
    return '\n'+text.replace(footer,'').replace(/^'use strict';\s*/,'')+'\n'+binding+'\n';
  }});
  assert.equal(used.size,Object.keys(bindings).length+19,'missing runtime factories');
  assert.equal(analysisModules.size,ENGINES.filter(e=>!e.standalone).length,'missing manifest ESM module');
  let html=result.html;
  for(const [from,to] of [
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

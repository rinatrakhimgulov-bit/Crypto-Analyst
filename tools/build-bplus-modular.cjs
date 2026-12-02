'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const {render,gitBlob}=require('./build-stage-b-compat.cjs');
const {validateRepository}=require('./validate-module-architecture.cjs');
const {ENGINES,renderAnalysisModule}=require('./render-analysis-esm.cjs');
const {createLegacyBoundaryRenderer}=require('./render-legacy-boundaries.cjs');
const {renderUiBoundary}=require('./render-ui-boundaries.cjs');
const {createRuntimeBoundaryRenderer}=require('./render-runtime-boundaries.cjs');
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
  const result=render(rootDir,{transformPart(part,text){
    runtimeBoundaries.verify(part,text);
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
        clientFactory,
        "const BybitWsClient=createBybitWebSocketClient({window,document,navigator,WebSocket,Date,console,setTimeout,clearTimeout,setInterval,clearInterval});"
      ].join('\n')+'\n';
      used.add(clientPath);
      return text.slice(0,clientI)+binding+text.slice(clientJ);
    }
    if(part.path==='src/app/legacy/fragment-034.jsfrag'){

      const header="    document.querySelectorAll('#symbolSeg button').forEach(btn => {";
      const end="    document.getElementById('stageBMtfBtn').addEventListener('click',runStageBMtf);";
      const start=text.indexOf(header),finish=text.indexOf(end,start);
      assert.ok(start>=0&&finish>start,'market selection event boundary changed');
      const original=text.slice(start,finish);
      assert.ok(original.includes("document.querySelectorAll('#tfSeg button')"),'timeframe handler boundary changed');
      let transformed=text.slice(0,start)+'    // Market selection bindings are attached by applicationBootstrap.\\n'+text.slice(finish);
      assert.equal(transformed.split("    document.getElementById('stageBMtfBtn').addEventListener('click',runStageBMtf);").length,2,'Stage B MTF action binding changed');
      transformed=transformed.replace("    document.getElementById('stageBMtfBtn').addEventListener('click',runStageBMtf);",'');
      const journalStart="    document.getElementById('journalSaveBtn').addEventListener('click', async () => {";
      const journalEnd="    const GOOGLE_DRIVE_API_KEY =";
      const journalI=transformed.indexOf(journalStart),journalJ=transformed.indexOf(journalEnd,journalI);
      assert.ok(journalI>=0&&journalJ>journalI,'journal UI event boundary changed');
      const journalBlock=transformed.slice(journalI,journalJ);
      for(const id of ['journalSaveBtn','journalExportBtn','journalImportBtn','journalImportInput','journalAddFollowup','journalAddTrade']) {
        assert.ok(journalBlock.includes(id),'journal UI binding missing '+id);
      }
      const uiPath='src/app/journal/journal-ui-controller.cjs';
      const uiCode=fs.readFileSync(path.resolve(rootDir,uiPath),'utf8');
      const uiFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(uiFooter.test(uiCode),'missing journal UI controller export');
      const uiFactory=uiCode.replace(uiFooter,'').replace(/^'use strict';\s*/,'');
      used.add(uiPath);
      const uiBinding=[
        uiFactory,
        "const journalUiController=createJournalUiController({document,captureObservation:journalCaptureObservation,exportJournal:journalExport,importFile:journalImportFile,addFollowup:journalAddFollowup,addActualTrade:journalAddActualTrade,setStatus:journalSetStatus});",
        "journalUiController.attach();"
      ].join('\n')+'\n';
      const withJournal=transformed.slice(0,journalI)+uiBinding+transformed.slice(journalJ);
      const drivePath='src/app/journal/google-drive-backup-controller.cjs';
      const driveCode=fs.readFileSync(path.resolve(rootDir,drivePath),'utf8');
      const driveFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(driveFooter.test(driveCode),'missing Google Drive backup controller export');
      const driveFactory=driveCode.replace(driveFooter,'').replace(/^'use strict';\s*/,'');
      const driveStart="    const GOOGLE_DRIVE_API_KEY =";
      const driveI=withJournal.indexOf(driveStart);
      assert.ok(driveI>=0,'Google Drive backup boundary changed');
      const driveCompat=driveCode.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
      assert.ok(driveCompat,'missing Google Drive backup parity markers');
      assert.equal(driveCompat[1].trim(),withJournal.slice(driveI).trim(),'Google Drive backup implementation must remain byte-equivalent to legacy body');
      const driveBinding=[
        driveFactory,
        "const googleDriveBackupController=createGoogleDriveBackupController({window,document,journalState,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,journalValidateEnvelope,fetch,Blob,Date,google:window.google,gapi:window.gapi});"
      ].join('\n')+'\n';
      used.add(drivePath);
      return withJournal.slice(0,driveI)+driveBinding;
    }
    if(part.path==='src/app/legacy/fragment-035.jsfrag'){
      const readFactory=(factoryPath,conditional=false)=>{
        const code=fs.readFileSync(path.resolve(rootDir,factoryPath),'utf8');
        const footer=conditional
          ? /\nif\(typeof module==='object'&&module\.exports\)module\.exports=\{[^}]+\};\s*$/
          : /\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
        assert.ok(footer.test(code),'missing factory export: '+factoryPath);
        used.add(factoryPath);
        return code.replace(footer,'').replace(/^'use strict';\s*/,'');
      };
      const receiptFactory=readFactory('src/app/journal/journal-cloud-receipt-store.cjs');
      const receiptStart="    const cloudReceipts={";
      const receiptEnd="    function cloudPushStatus(message,kind='')";
      const ri=text.indexOf(receiptStart),rj=text.indexOf(receiptEnd,ri);
      assert.ok(ri>=0&&rj>ri,'cloud receipt boundary changed');
      const receiptBlock=text.slice(ri,rj);
      assert.ok(receiptBlock.includes("journalDb.transaction('journal','readonly')")&&receiptBlock.includes("journalDb.transaction('journal','readwrite')"),'cloud receipt IndexedDB operations changed');
      const receiptBinding="const cloudReceipts=createJournalCloudReceiptStore({window,getDatabase:()=>journalService.getDatabase(),canonical:journalService.canonical});";
      let transformed=text.slice(0,ri)+receiptFactory+'\n'+receiptBinding+'\n'+text.slice(rj);
      const syncFactory=readFactory('src/app/journal/journal-cloud-sync-controller.cjs');
      const authFactory=readFactory('src/app/journal/journal-auth-controller.cjs');
      const pushStart="    function cloudPushStatus(message,kind=''){";
      const authStart="    function cloudAuthSetStatus(message, kind = '') {";
      const pushI=transformed.indexOf(pushStart),pushJ=transformed.indexOf(authStart,pushI);
      assert.ok(pushI>=0&&pushJ>pushI,'cloud sync orchestration boundary changed');
      const pushBlock=transformed.slice(pushI,pushJ);
      assert.ok(pushBlock.includes('async function cloudPushRun(manual)'),'cloud push runner missing');
      const syncBinding=[
        syncFactory,
        "const cloudPushController=createJournalCloudSyncController({document,window,journalState,journalClone,journalValidateEnvelope,JournalCloudPush,cloudReceipts,getClient:()=>journalAuthController.getClient(),getDatabase:()=>journalService.getDatabase(),Date});",
        "function cloudPushStatus(message,kind=''){return cloudPushController.setStatus(message,kind);}",
        "function cloudPushButtons(){return cloudPushController.renderButtons();}",
        "function cloudPushSchedule(delay=1500){return cloudPushController.schedule(delay);}",
        "function cloudPushRun(manual){return cloudPushController.run(manual);}"
      ].join('\n')+'\n';
      transformed=transformed.slice(0,pushI)+syncBinding+transformed.slice(pushJ);
      const authStateDeclaration="    let cloudSupabaseClient = null;\n    let cloudAuthBusy = false;";
      assert.ok(transformed.includes(authStateDeclaration),'journal auth state declaration changed');
      transformed=transformed.replace(authStateDeclaration,'');
      const stateDeclaration="    let cloudPushOwner = null, cloudPushBusy = false, cloudPushTimer = null, cloudPushConsent = null, cloudPushPending = false;";
      assert.ok(transformed.includes(stateDeclaration),'cloud sync state declaration changed');
      transformed=transformed.replace(stateDeclaration,'');
      const ownerBlock="      if(nextOwner!==cloudPushOwner){cloudPushConsent=null;clearTimeout(cloudPushTimer);cloudPushStatus(nextOwner?'Нажмите «Сохранить журнал в Supabase», чтобы включить автоотправку на эту сессию.':'Войдите для облачной отправки.');}\n      cloudPushOwner=nextOwner;cloudPushButtons();";
      assert.ok(transformed.includes(ownerBlock),'cloud auth owner binding changed');
      transformed=transformed.replace(ownerBlock,"      cloudPushController.setOwner(nextOwner);\n      cloudPushButtons();");
      const pauseBlock="        document.getElementById('cloudPauseBtn').addEventListener('click',()=>{\n          cloudPushConsent=null;clearTimeout(cloudPushTimer);cloudPushButtons();cloudPushStatus('Автоотправка остановлена. Локальные данные сохранены.');\n        });";
      assert.ok(transformed.includes(pauseBlock),'cloud pause binding changed');
      transformed=transformed.replace(pauseBlock,"        document.getElementById('cloudPauseBtn').addEventListener('click',()=>cloudPushController.pause());");


      const authBoundaryStart="    function cloudAuthSetStatus(message, kind = '') {";
      const authBoundaryEnd="    document.getElementById('driveChooseFolderBtn').addEventListener('click', async () => {";
      const authI=transformed.indexOf(authBoundaryStart),authJ=transformed.indexOf(authBoundaryEnd,authI);
      assert.ok(authI>=0&&authJ>authI,'journal authentication boundary changed');
      const authBlock=transformed.slice(authI,authJ);
      assert.ok(authBlock.includes('async function cloudAuthInitialize()')&&authBlock.includes('auth.onAuthStateChange'),'journal authentication flow changed');
      const authBinding=[
        authFactory,
        "const journalAuthController=createJournalAuthController({document,window,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,getCloudPushController:()=>cloudPushController});"
      ].join('\n')+'\n';
      transformed=transformed.slice(0,authI)+authBinding+transformed.slice(authJ);
      const authInitCall="    cloudAuthInitialize();";
      assert.equal(transformed.split(authInitCall).length,2,'journal auth initialization call changed');
      transformed=transformed.replace(authInitCall,"    journalAuthController.initialize();");
      const driveEventStart="    document.getElementById('driveChooseFolderBtn').addEventListener('click', async () => {";
      const driveEventEnd="    driveInitialize();";
      const driveI=transformed.indexOf(driveEventStart),driveJ=transformed.indexOf(driveEventEnd,driveI);
      assert.ok(driveI>=0&&driveJ>driveI,'Google Drive UI binding boundary changed');
      const driveBlock=transformed.slice(driveI,driveJ+driveEventEnd.length);
      assert.ok(driveBlock.includes('driveChooseFolder()')&&driveBlock.includes('driveUploadBackup()'),'Google Drive UI handlers changed');
      transformed=transformed.slice(0,driveI)+"    googleDriveBackupController.attach();\n"+transformed.slice(driveJ+driveEventEnd.length);
      assert.ok(transformed.includes("    document.getElementById('refreshBtn').addEventListener('click', () => loadAndAnalyze(false));\n    document.getElementById('resetViewBtn').addEventListener('click', () => chart.resetView());"),'chart refresh/reset binding block changed');
      transformed=transformed.replace("    document.getElementById('refreshBtn').addEventListener('click', () => loadAndAnalyze(false));\n    document.getElementById('resetViewBtn').addEventListener('click', () => chart.resetView());",'');
      const startupFactory=readFactory('src/app/runtime/application-startup-controller.cjs');
      const appAuthInitCall="    journalAuthController.initialize();";
      const appJournalInitCall="    journalInitialize().catch(error=>journalSetStatus(error?.message||String(error),'error'));";
      assert.equal(transformed.split(appAuthInitCall).length,2,'journal auth initialization boundary changed');
      assert.equal(transformed.split(appJournalInitCall).length,2,'journal initialization boundary changed');
      transformed=transformed.replace(appAuthInitCall,'').replace(appJournalInitCall,'');
      const bybitHooksFactory=readFactory('src/app/runtime/bybit-live-hooks-controller.cjs');
      const selectionFactory=readFactory('src/app/runtime/market-selection-controller.cjs',true);
      const lifecycleFactory=readFactory('src/app/runtime/market-lifecycle-controller.cjs',true);
      const tickFactory=readFactory('src/app/runtime/okx-live-tick-controller.cjs');
      const chartFactory=readFactory('src/app/ui/chart-controls-controller.cjs');
      const bootstrapFactory=readFactory('src/app/bootstrap/application-bootstrap.cjs');
      assert.ok(transformed.includes("    BybitWsClient.hooks.onStatus = () => { renderConnStatus(); renderLivePrice(); };\n    BybitWsClient.hooks.onRecovered = (_reason, syncMeta) => loadAndAnalyze(false, syncMeta);\n    BybitWsClient.hooks.onTicker = handleLiveTicker;\n    BybitWsClient.hooks.onKline = handleLiveKline;"),'Bybit live hook binding block changed');
      transformed=transformed.replace("    BybitWsClient.hooks.onStatus = () => { renderConnStatus(); renderLivePrice(); };\n    BybitWsClient.hooks.onRecovered = (_reason, syncMeta) => loadAndAnalyze(false, syncMeta);\n    BybitWsClient.hooks.onTicker = handleLiveTicker;\n    BybitWsClient.hooks.onKline = handleLiveKline;",'');
      const header="    if (!OKX_PREVIEW) BybitWsClient.attachLifecycle();\n    else {\n      document.addEventListener('visibilitychange',()=>{";
      const start=transformed.indexOf(header);
      const endMarker="    }\n\n    loadAndAnalyze(true);";
      const finish=transformed.indexOf(endMarker,start);
      assert.ok(start>=0&&finish>start,'application lifecycle composition boundary changed');
      const original=transformed.slice(start,finish);
      assert.ok(original.includes("window.addEventListener('pagehide'")&&original.includes("window.addEventListener('pageshow'"),'page lifecycle boundary changed');
      const compositionBinding=[
        startupFactory,
        bybitHooksFactory,
        "applicationBootstrap=createApplicationBootstrap({",
        "  document,window,state,chart,makeKey,okxPreview:OKX_PREVIEW,okxTicker,bybitWsClient:BybitWsClient,",
        "  stageBMtfController,loadAndAnalyze,freshLiveTicker,renderLivePrice,scheduleLiveRestReconciliation,",
        "  intervalToMs:(interval)=>BybitAdapter.intervalToMs(interval),",
        "  createMarketSelectionController,createMarketLifecycleController,createBybitLiveHooksController,bybitHooks:{onStatus:()=>{renderConnStatus();renderLivePrice();},onRecovered:(_reason,syncMeta)=>loadAndAnalyze(false,syncMeta),onTicker:handleLiveTicker,onKline:handleLiveKline},",
        "  createApplicationStartupController,initializeAuth:()=>journalAuthController.initialize(),initializeJournal:journalInitialize,onJournalError:error=>journalSetStatus(error?.message||String(error),'error'),startPeriodicPoll,stopPeriodicPoll,",
        "  createOkxLiveTickController,createChartControlsController",
        "});",
        "okxLiveTickController=applicationBootstrap.okxLiveTickController;",
        "applicationBootstrap.initialize();",
        "applicationBootstrap.attach();"
      ].join('\n');
      const replacement='\n'+selectionFactory+'\n'+lifecycleFactory+'\n'+tickFactory+'\n'+chartFactory+'\n'+bootstrapFactory+'\n'+compositionBinding+'\n\n';
      const keepStart=finish+"    }\n\n".length;
      const marketStartI=transformed.indexOf("    loadAndAnalyze(true);\n    startPeriodicPoll();\n    if (!OKX_PREVIEW) BybitWsClient.start(state.symbol, state.interval);\n    else okxTicker.start(state.symbol,state.interval);",keepStart);
      assert.ok(marketStartI>=keepStart,'market startup call block changed');
      const marketStartJ=marketStartI+"    loadAndAnalyze(true);\n    startPeriodicPoll();\n    if (!OKX_PREVIEW) BybitWsClient.start(state.symbol, state.interval);\n    else okxTicker.start(state.symbol,state.interval);".length;
      return transformed.slice(0,start)+replacement+'\napplicationBootstrap.start();\n'+transformed.slice(keepStart,marketStartI)+transformed.slice(marketStartJ);
    }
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
        "      B1_FINALITY_SAFETY_LAG_MS,POLL_INTERVAL_MS,",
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
      return result.slice(0,mtfI)+mtfBinding+result.slice(mtfJ);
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

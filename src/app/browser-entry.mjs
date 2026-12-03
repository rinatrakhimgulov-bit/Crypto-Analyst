import MarketRegimeEngine from '../analysis/market-regime-engine.mjs';
import MarketImpulseEventEngine from '../analysis/market-impulse-event-engine.mjs';
import SqueezeEngine from '../analysis/squeeze-engine.mjs';
import B2CausalSwingEngine from '../analysis/b2-causal-swing-engine.mjs';
import B2BSwingSequenceEngine from '../analysis/b2b-swing-sequence-engine.mjs';
import B2CSwingStructureEngine from '../analysis/b2c-swing-structure-engine.mjs';
import B2DSupportResistanceEngine from '../analysis/b2d-support-resistance-engine.mjs';
import B2EBreakoutRetestEngine from '../analysis/b2e-breakout-retest-engine.mjs';
import B2DZoneContextEngine from '../analysis/b2d-zone-context-engine.mjs';
import B2EBreakoutQualityEngine from '../analysis/b2e-breakout-quality-engine.mjs';
import B2FMtfStructureConfluenceEngine from '../analysis/b2f-mtf-structure-confluence-engine.mjs';
import B2GChartProjectionEngine from '../analysis/b2g-chart-projection-engine.mjs';
import B2HTrendlineEngine from '../analysis/b2h-trendline-engine.mjs';
import B7ExplainableSetupEngine from '../analysis/b7-explainable-setup-engine.mjs';
import ShadowDecisionEngine from '../analysis/shadow-decision-engine.mjs';
import EntryReadinessEngine from '../analysis/entry-readiness-engine.mjs';
import TechnicalVisionEngine from '../analysis/technical-vision-engine.mjs';
import CausalEvidencePipeline from '../analysis/causal-evidence-pipeline.mjs';
import B2IChartPatternEngine from '../analysis/b2i-chart-pattern-engine.mjs';
import StageBAnchoredVwap from '../analysis/stage-b-anchored-vwap.mjs';
import StageBLevelHeatmap from '../analysis/stage-b-level-heatmap.mjs';
import StageBZoneRelevance from '../analysis/stage-b-zone-relevance.mjs';
import VolumeContextEngine from '../analysis/volume-context-engine.mjs';
import StageBMultiScaleSwings from '../analysis/stage-b-multiscale-swings.mjs';
import StageBMtfProbe from '../analysis/stage-b-mtf-probe.mjs';
import ExpandedContextEngine from '../analysis/expanded-context-engine.mjs';
import AnchoredVwapEngine from '../analysis/anchored-vwap-engine.mjs';
import FrozenZoneRetest from '../analysis/frozen-zone-retest-engine.mjs';
import StageBContextAdapter from '../analysis/stage-b-context-adapter.mjs';
import EventAnchoredProfileEngine from '../analysis/event-anchored-profile-engine.mjs';
import AnchoredVwapOrchestrator from '../analysis/anchored-vwap-orchestrator.mjs';
import AnchoredVwapSession from '../analysis/anchored-vwap-session.mjs';
import AnchoredVwapCheckpointStore from '../analysis/anchored-vwap-checkpoint-store.mjs';
import MtfReadOnlyContext from '../analysis/mtf-read-only-context.mjs';
import OkxRestApi from '../data/okx-rest-adapter.mjs';
import OkxLiveTicker from '../data/okx-live-ticker.mjs';
import OkxMarketUniverse from '../data/okx-market-universe.mjs';
import JournalCapturePolicy from '../journal/journal-capture-policy.mjs';
import JournalCloudPush from '../journal/journal-cloud-push.mjs';
import JournalLocalArchive from '../journal/journal-local-archive.mjs';
import { BybitAdapter, B1_FINALITY_SAFETY_LAG_MS } from '../data/bybit-rest-adapter.mjs';
import { B1DataContract } from '../data/b1-data-contract.mjs';
import { B1QualityValidator, B1_QUALITY_POLICY } from '../data/b1-quality-validator.mjs';
import { B1MtfEngine } from '../data/b1-mtf-engine.mjs';
import { installB1SelfTests } from '../research/b1-self-tests.mjs';
import { B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B2_POLICY_D, B2_POLICY_E, B7_POLICY, B2_POLICY_G, medianB2, MARKET_REGIME_POLICY, B2D_ZONE_CONTEXT_POLICY, B2E_BREAKOUT_QUALITY_POLICY, MARKET_IMPULSE_POLICY } from './analysis/b2-policies.mjs';
import { mountManualRiskPlanner } from './ui/manual-risk-planner.mjs';
import { fmtPrice, fmtUtc } from '../core/market-format.mjs';
import { createBrowserTransportHost } from './runtime/browser-transport-host.mjs';
import { createConnectionView } from './ui/connection-view.mjs';
import { createMtfReadOnlyController } from './ui/mtf-read-only-controller.mjs';
import { createAnalysisPanels } from './ui/analysis-panels.mjs';
import { createMarketView } from './ui/market-view.mjs';
import { createStageASelfTest } from './runtime/stage-a-self-test.mjs';
import { createApplicationHost } from './bootstrap/host-composition.mjs';
import { initAppTabs } from './bootstrap/tabs-bootstrap.mjs';
import { rebuildDashboardShell } from './bootstrap/dashboard-bootstrap.mjs';
import { attachManifest } from './bootstrap/pwa-manifest.mjs';
import { initScannerRuntime } from './scanner/scanner-runtime.mjs';
import factoryModule0 from '../data/bybit-websocket-client.cjs';
const { createBybitWebSocketClient } = factoryModule0;
import factoryModule1 from './analysis/b2-analysis-coordinator.cjs';
const { createB2AnalysisCoordinator } = factoryModule1;
import factoryModule2 from './analysis/basic-analytics-engine.cjs';
const { createBasicAnalyticsEngine } = factoryModule2;
import factoryModule3 from './chart/candle-chart.cjs';
const { createCandleChartClass } = factoryModule3;
import factoryModule4 from './data/market-data-runtime.cjs';
const { createMarketDataRuntime } = factoryModule4;
import factoryModule5 from './runtime/application-state.cjs';
const { createApplicationState } = factoryModule5;
import factoryModule6 from './runtime/live-data-lifecycle.cjs';
const { createLiveDataLifecycle } = factoryModule6;
import factoryModule7 from './journal/journal-service.cjs';
const { createJournalService } = factoryModule7;
import factoryModule8 from './journal/journal-view-controller.cjs';
const { createJournalViewController } = factoryModule8;
import factoryModule9 from './journal/journal-operations-controller.cjs';
const { createJournalOperationsController } = factoryModule9;
import factoryModule10 from './runtime/stage-b-mtf-controller.cjs';
const { createStageBMtfController } = factoryModule10;
import factoryModule11 from './runtime/market-presentation.cjs';
const { createMarketPresentationCoordinator } = factoryModule11;
import factoryModule12 from './runtime/load-and-analyze.cjs';
const { createLoadAndAnalyze } = factoryModule12;
import factoryModule13 from './ui/future-workspace-controller.cjs';
const { createFutureWorkspaceController } = factoryModule13;
import factoryModule14 from './scanner/okx-request-gate.cjs';
const { createOkxRequestGate } = factoryModule14;
import factoryModule15 from './scanner/scan-scheduler.cjs';
const { createScanner } = factoryModule15;
import factoryModule16 from './scanner/scan-analyzer.cjs';
const { createScanAnalyzer, isImpulseWatch } = factoryModule16;
import factoryModule17 from './scanner/scanner-runtime-factory.cjs';
const { createScannerRuntime } = factoryModule17;
import factoryModule18 from './scanner/scanner-ui-controller.cjs';
const { createScannerUiController } = factoryModule18;
import starterMarkets from './scanner/starter-markets.json';

// Canonical browser composition. All calculation, transport, storage and UI
// implementations are imported from their owning source modules.
export function startBrowserApp(window, options){
  const {document,navigator,Date,console,Event,DOMException,AbortController,Blob,URL,URLSearchParams,location}=window;
  const fetch=window.fetch.bind(window);
  const browserTransportHost=createBrowserTransportHost(window);
  const {setTimeout,clearTimeout}=browserTransportHost;
  attachManifest(document,Blob,URL);
  initAppTabs({document,window,Event});
  installB1SelfTests(window);
  const BybitWsClient=createBybitWebSocketClient({window,document,navigator,Date,console,...browserTransportHost});
  const gate=options.scanner?createOkxRequestGate({fetchImpl:fetch}):null;
  if(gate)window.__BplusOkxRequestGate=gate;
  const OkxRestAdapter=gate?Object.freeze({...OkxRestApi,fetchSnapshot:(symbol,interval,opts={})=>OkxRestApi.fetchSnapshot(symbol,interval,{...opts,request:opts.request||gate.request})}):OkxRestApi;
  const avwapChartSession=AnchoredVwapCheckpointStore.create(()=>window.localStorage);
  const b2Dependencies={B2CausalSwingEngine, StageBMultiScaleSwings, B2BSwingSequenceEngine, B2HTrendlineEngine, B2CSwingStructureEngine, B2DSupportResistanceEngine, B2EBreakoutRetestEngine, B2DZoneContextEngine, StageBZoneRelevance, StageBLevelHeatmap, StageBAnchoredVwap, B2EBreakoutQualityEngine, MarketRegimeEngine, MarketImpulseEventEngine, B2GChartProjectionEngine, B7ExplainableSetupEngine, ShadowDecisionEngine, EntryReadinessEngine, CausalEvidencePipeline, TechnicalVisionEngine, B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B2_POLICY_D, B2_POLICY_E, B2D_ZONE_CONTEXT_POLICY, B1_QUALITY_POLICY, B2E_BREAKOUT_QUALITY_POLICY, MARKET_REGIME_POLICY, MARKET_IMPULSE_POLICY, B2_POLICY_G, B7_POLICY, B1_FINALITY_SAFETY_LAG_MS, medianB2};
  const runB2Analysis=createB2AnalysisCoordinator({...b2Dependencies,avwapChartSession});
  const BasicAnalyticsEngine=createBasicAnalyticsEngine({B1QualityValidator,B1_QUALITY_POLICY,fmtPrice});
  const CandleChart=createCandleChartClass({window,ResizeObserver:window.ResizeObserver,fmtPrice});
  const marketDataRuntime=createMarketDataRuntime({window:options.scanner?{location:{search:'?venue=okx'}}:window,BybitAdapter,OkxRestAdapter,B1DataContract});
  const {isOkxPreview:OKX_PREVIEW,selectedMarketAdapter,makeKey}=marketDataRuntime;
  if(!OKX_PREVIEW)for(const tf of ['5','15'])document.querySelector('#tfSeg button[data-tf="'+tf+'"]')?.remove();
  let okxLiveTickController=null,applicationBootstrap=null;
  const okxTicker=OKX_PREVIEW?OkxLiveTicker.create({onTick:handleOkxTick,onStatus:()=>{renderConnStatus();renderLivePrice();renderLiveDiagnostics();}}):null;
  function handleOkxTick(tick){if(okxLiveTickController)okxLiveTickController.handleTick(tick);}
  const connectionView=createConnectionView({document,OKX_PREVIEW,okxTicker,BybitWsClient});
  const {setStatusText,renderConnStatus,setRestStatus,renderKvRows,renderReasonList,resetMetricsUi}=connectionView;
  const state=createApplicationState();
  let receiveRiskScenario=null;
  const mtfReadOnlyController=createMtfReadOnlyController({document,state,onScenarioDraft:options.isolated?draft=>receiveRiskScenario?.(draft):undefined,fetchFiveMinute:options.isolated&&OKX_PREVIEW?(symbol,signal)=>OkxRestAdapter.fetchSnapshot(symbol,'5',{limit:260,signal}):undefined,B1MtfEngine,selectedMarketAdapter,MtfReadOnlyContext,renderKvRows,fmtPrice,fmtUtc,setTimeout,clearTimeout,include15m:OKX_PREVIEW,profileEngine:EventAnchoredProfileEngine,regimePolicy:MARKET_REGIME_POLICY,analyzeFrame:dataset=>createB2AnalysisCoordinator({...b2Dependencies,avwapChartSession:AnchoredVwapSession.create()})(dataset)});
  const {resetMtfReadOnly,runMtfReadOnlyObservation}=mtfReadOnlyController;
  mtfReadOnlyController.attach();
  const POLL_INTERVAL_MS=30000;
  const liveDataLifecycle=createLiveDataLifecycle({state,makeKey,document,OKX_PREVIEW,okxTicker,BybitWsClient,fmtPrice,B1_FINALITY_SAFETY_LAG_MS,POLL_INTERVAL_MS,Date,console,...browserTransportHost,loadAndAnalyze:(...args)=>loadAndAnalyze(...args),BybitAdapter});
  const {LIVE_TICKER_STALE_MS,LIVE_KLINE_STALE_MS,LIVE_CONFIRM_RECONCILE_DELAY_MS,clearLiveDataState,renderLiveDiagnostics,freshLiveTicker,isOlderProviderEvent,renderLivePrice,scheduleLiveRestReconciliation,handleLiveTicker,freshLiveKline,reapplyLiveKlineAfterRest,handleLiveKline,startPeriodicPoll,stopPeriodicPoll}=liveDataLifecycle;
  const chart=new CandleChart(document.getElementById('chartCanvas'));
  liveDataLifecycle.setChart(chart);
  function syncChartDisplayControls(){if(applicationBootstrap)applicationBootstrap.chartControlsController.sync();}
  let journalViewController=null,journalOperationsController=null,hostComposition=null;
  function journalSetStatus(message,kind=''){if(journalViewController)return journalViewController.setStatus(message,kind);}
  function journalRender(){if(journalViewController)return journalViewController.render();}
  function journalRenderSelectors(){if(journalViewController)return journalViewController.renderSelectors();}
  function journalCanCapture(){return journalOperationsController?journalOperationsController.canCapture():false;}
  function journalUpdateCaptureAvailability(){const button=document.getElementById('journalSaveBtn');if(button)button.disabled=!journalCanCapture();}
  function cloudPushSchedule(delay=1500){if(hostComposition)return hostComposition.cloudPushController.schedule(delay);}
  const journalService=createJournalService({window,JournalLocalArchive,journalUpdateCaptureAvailability,journalRender,cloudPushSchedule});
  const journalState=journalService.state;
  const {JOURNAL_STORAGE_KEY,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,JOURNAL_RECORD_SCHEMA_VERSION,JOURNAL_MAX_OBSERVATIONS,JOURNAL_MAX_FOLLOWUPS,JOURNAL_MAX_TRADES,JOURNAL_MAX_CANDLES}=journalService.constants;
  const journalInitialize=journalService.initialize,journalWriteEnvelope=journalService.write,journalValidateEnvelope=journalService.validate,journalFreezeEnvelope=journalService.freeze,journalEmptyEnvelope=journalService.empty,journalSameRecord=journalService.same,journalId=journalService.id,journalClone=journalService.clone,journalCanonical=journalService.canonical,journalDeepFreeze=journalService.deepFreeze;
  journalViewController=createJournalViewController({document,journalState,fmtPrice,Date});
  function journalCaptureKey(...args){return journalOperationsController.captureKey(...args);}
  async function journalCaptureObservation(...args){return journalOperationsController.captureObservation(...args);}
  async function journalAutoCaptureObservation(){return journalOperationsController.autoCaptureObservation();}
  function journalExport(){return journalOperationsController.exportJournal();}
  async function journalImportEnvelope(...args){return journalOperationsController.importEnvelope(...args);}
  async function journalImportFile(...args){return journalOperationsController.importFile(...args);}
  async function journalAddFollowup(...args){return journalOperationsController.addFollowup(...args);}
  async function journalAddActualTrade(...args){return journalOperationsController.addActualTrade(...args);}
  journalOperationsController=createJournalOperationsController({document,window,state,makeKey,journalState,JOURNAL_MAX_OBSERVATIONS,JOURNAL_MAX_CANDLES,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,JOURNAL_RECORD_SCHEMA_VERSION,journalWriteEnvelope,journalValidateEnvelope,journalId,journalClone,journalSameRecord,JournalCapturePolicy,fmtPrice,freshLiveTicker,runB2Analysis,OKX_PREVIEW,Blob,URL,setStatus:journalSetStatus,Date});
  const stageBMtfController=createStageBMtfController({document,state,AbortController,StageBMtfProbe,B1MtfEngine,selectedMarketAdapter,B2CausalSwingEngine,B2BSwingSequenceEngine,B2CSwingStructureEngine,B2FMtfStructureConfluenceEngine,B2_POLICY_A,B2_POLICY_B,B2_POLICY_C,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,B1_FINALITY_SAFETY_LAG_MS,renderKvRows,Date});
  const analysisPanels=createAnalysisPanels({document,fmtPrice,fmtUtc,renderKvRows,Date});
  const {resetB7Panel,resetTechnicalVisionPanel,renderStageBAvwap,renderStageBHeatmap,resetB2Panel,renderAvwapPanel,renderB2Panel,renderB7Panel,describeTechnicalVisionContext,describeTechnicalVisionScenario,renderTechnicalVisionPanel,resetAdvancedAnalyticsPanel,renderAdvancedAnalyticsPanel}=analysisPanels;
  const marketView=createMarketView({document,Date,fmtPrice,fmtUtc,clearLiveDataState,avwapChartSession,resetMtfReadOnly,resetMetricsUi,resetB2Panel,resetB7Panel,setRestStatus,renderReasonList,chart,journalUpdateCaptureAvailability,renderKvRows,freshLiveTicker,renderB2Panel,renderAvwapPanel,renderB7Panel,renderTechnicalVisionPanel,renderAdvancedAnalyticsPanel,reapplyLiveKlineAfterRest,OKX_PREVIEW,okxApplyFormingTicker:tick=>okxLiveTickController?.applyFormingTicker(tick)??false,state,renderLivePrice,renderLiveDiagnostics,makeKey,B1QualityValidator,B1_QUALITY_POLICY,BasicAnalyticsEngine,renderSuccess:(...args)=>renderSuccess(...args),selectedMarketAdapter});
  const {tfLabel,setStaleBanner,clearDisplayForNewInstrument,renderMarketView,renderError}=marketView;
  const renderSuccess=createMarketPresentationCoordinator({runB2Analysis,present:renderMarketView});
  const loadAndAnalyze=createLoadAndAnalyze({state,AbortController,makeKey,BybitWsClient,clearDisplayForNewInstrument,setRestStatus,selectedMarketAdapter,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,Date,BasicAnalyticsEngine,renderSuccess,journalAutoCaptureObservation,renderError});
  if(new URLSearchParams(location.search).get('test')==='1'){
    // Preserve the established fixture interfaces, but only on the explicit test URL.
    Object.assign(window,{BybitAdapter,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,B1MtfEngine,B1_FINALITY_SAFETY_LAG_MS,BasicAnalyticsEngine,fmtPrice,fmtUtc,MarketRegimeEngine,MarketImpulseEventEngine,SqueezeEngine,B2CausalSwingEngine,B2BSwingSequenceEngine,B2CSwingStructureEngine,B2DSupportResistanceEngine,B2EBreakoutRetestEngine,B2DZoneContextEngine,B2EBreakoutQualityEngine,B2FMtfStructureConfluenceEngine,B2GChartProjectionEngine,B2HTrendlineEngine,B7ExplainableSetupEngine,ShadowDecisionEngine,EntryReadinessEngine,TechnicalVisionEngine,CausalEvidencePipeline,B2IChartPatternEngine,StageBAnchoredVwap,StageBLevelHeatmap,StageBZoneRelevance,VolumeContextEngine,StageBMultiScaleSwings,StageBMtfProbe,ExpandedContextEngine,AnchoredVwapEngine,FrozenZoneRetest,StageBContextAdapter,EventAnchoredProfileEngine,AnchoredVwapOrchestrator,AnchoredVwapSession,AnchoredVwapCheckpointStore,MtfReadOnlyContext,OkxRestAdapter,OkxLiveTicker,OkxMarketUniverse,JournalCapturePolicy,JournalCloudPush,JournalLocalArchive,B2_POLICY_A,B2_POLICY_B,B2_POLICY_C,B2_POLICY_D,B2_POLICY_E,B7_POLICY,B2_POLICY_G,renderAvwapPanel});
    window.__CryptoAnalystTestHooks=Object.freeze({
      chart,handleLiveTicker,handleLiveKline,clearLiveDataState,state,BybitWsClient,runB2Analysis,renderB2Panel,CausalEvidencePipeline,TechnicalVisionEngine,renderTechnicalVisionPanel,renderAdvancedAnalyticsPanel,B7ExplainableSetupEngine,renderB7Panel,
      journal:Object.freeze({state:journalState,initialize:journalInitialize,render:journalRender,canCapture:journalCanCapture,capture:journalCaptureObservation,autoCapture:journalAutoCaptureObservation,export:journalExport,importEnvelope:journalImportEnvelope,validateEnvelope:journalValidateEnvelope,addFollowup:journalAddFollowup,addActualTrade:journalAddActualTrade})
    });
  }
  window.StageASelfTest=createStageASelfTest({window,document,navigator,Date,console,Event,DOMException,BybitAdapter,BybitWsClient,state,chart,stopPeriodicPoll,startPeriodicPoll,renderConnStatus,loadAndAnalyze,renderLivePrice,freshLiveTicker,freshLiveKline,handleLiveTicker,handleLiveKline,reapplyLiveKlineAfterRest,LIVE_TICKER_STALE_MS,LIVE_KLINE_STALE_MS,makeKey,fmtPrice,OKX_PREVIEW});
  hostComposition=createApplicationHost({window,document,journalState,journalCaptureObservation,journalExport,journalImportFile,journalAddFollowup,journalAddActualTrade,journalSetStatus,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,journalValidateEnvelope,fetch,Blob,Date,journalService,journalClone,JournalCloudPush,state,chart,makeKey,OKX_PREVIEW,okxTicker,BybitWsClient,stageBMtfController,loadAndAnalyze,freshLiveTicker,renderLivePrice,scheduleLiveRestReconciliation,BybitAdapter,renderConnStatus,handleLiveTicker,handleLiveKline,journalInitialize,startPeriodicPoll,stopPeriodicPoll});
  applicationBootstrap=hostComposition.applicationBootstrap;
  okxLiveTickController=applicationBootstrap.okxLiveTickController;
  applicationBootstrap.initialize();
  applicationBootstrap.attach();
  applicationBootstrap.start();
  rebuildDashboardShell({document,window,Event,setTimeout});
  if(options.visual){
    const controller=createFutureWorkspaceController({window,document,journalState,Event:window.Event,MutationObserver:window.MutationObserver,Date,requestAnimationFrame:window.requestAnimationFrame.bind(window),scannerConfig:options.scanner?{okxPreview:OKX_PREVIEW,starterMarkets,getSymbol:()=>state.symbol,selectMarket:applicationBootstrap.selectChartMarket}:null});
    controller.mount();
    window.__BplusFutureWorkspaceController=controller;
  }
  if(options.scanner){
    const runtime=initScannerRuntime({window,location,URLSearchParams,gate,createScannerRuntime,createB2AnalysisCoordinator,b2Dependencies:{...b2Dependencies,avwapChartSession:{update:()=>({status:'BLOCKED',reason:'SCAN_SESSION_NOT_USED'})}},createScanAnalyzer,OkxRestAdapter,B1DataContract,B1QualityValidator,B1_QUALITY_POLICY,SqueezeEngine,createScanner,OkxMarketUniverse,isImpulseWatch,OKX_PREVIEW});
    if(runtime?.uiEnabled===true){
      const scannerUiController=createScannerUiController({document,window,AbortController,MutationObserver:window.MutationObserver,CustomEvent:window.CustomEvent,Date,setInterval:window.setInterval.bind(window),clearInterval:window.clearInterval.bind(window)});
      window.__BplusScannerUiController=scannerUiController;
      scannerUiController.mount({scanner:runtime.scanner,gate:runtime.gate,fetchUniverse:runtime.fetchUniverse,isImpulseWatch:runtime.isImpulseWatch});
    }
  }
  if(options.isolated){
    mountManualRiskPlanner(document,{registerScenarioReceiver:fn=>{receiveRiskScenario=fn;},getCurrentSymbol:()=>state.symbol,now:()=>Date.now()});
    const badge=document.querySelector('.ca-brandbar .badge');if(badge)badge.textContent='ТЕСТОВАЯ ВЕРСИЯ · ОТДЕЛЬНЫЙ ЖУРНАЛ';
    const note=document.createElement('p');note.className='note-box';note.textContent=options.driveOnly?'Журнал сохраняется на устройстве. Google Drive — единственное подключаемое облако. Старые локальные записи не изменяются.':'Журнал сохраняется отдельно на устройстве. Supabase подключается только по вашему выбору. Старые локальные записи не изменяются.';
    document.getElementById('journalCard').prepend(note);
    const cloudPanel=document.getElementById('cloudAuthPanel');
    const drivePanel=document.getElementById('driveBackupPanel');
    if(cloudPanel&&!options.driveOnly){
      const label=document.createElement('label');label.className='note-box';label.style.display='flex';label.style.alignItems='center';label.style.gap='8px';
      const check=document.createElement('input');check.type='checkbox';check.id='previewCloudConsent';check.disabled=true;check.autocomplete='off';
      label.append(check,document.createTextNode('Разрешаю отправку существующих и новых локальных записей в текущий облачный аккаунт (на эту сессию).'));
      cloudPanel.insertBefore(label,cloudPanel.querySelector('.cloud-auth-actions'));
      const meta=cloudPanel.querySelector('.meta');if(meta)meta.textContent='Отметьте согласие и нажмите «Сохранить журнал в Supabase». Локальные записи сохраняются. Автоотправка работает при открытом приложении.';
    }
    for(const panel of [cloudPanel,...(options.drive?[]:[drivePanel])]){if(panel){panel.style.display='none';panel.setAttribute('aria-hidden','true');}}
    const hint=document.createElement('p');hint.id='previewJournalLocalHint';hint.className='note-box';hint.textContent=options.driveOnly?'Google Drive: включите автоархив; при необходимости проверьте и восстановите записи из архива.':options.drive?'Google Drive: выберите папку, разрешите автоархив или перенос. Старые файлы и локальные записи не удаляются.':'Резервная копия: сохраните наблюдение, затем нажмите «Экспорт JSON» в журнале. Google Drive в этой версии отключён.';
    note.after(hint);
    if(options.driveOnly){if(cloudPanel)cloudPanel.remove();}
    else {
    const enable=document.createElement('button');enable.type='button';enable.id='previewCloudEnableBtn';enable.className='btn';enable.textContent='Подключить Supabase';hint.after(enable);
    const status=document.createElement('p');status.id='previewCloudConnectStatus';status.className='note-box';status.textContent='Облачная отправка выключена, пока вы не подключите её.';enable.after(status);
    const optInKey='bplus-preview:cloudEnabled.v1';
    let authStarted=false,loading=false;
    async function enableCloud(){
      if(loading||authStarted)return;
      if(window.location.protocol!=='https:'){status.textContent='Для Supabase откройте приложение по HTTPS в Safari.';return;}
      try{window.localStorage.setItem(optInKey,'1');}catch(error){status.textContent='Не удалось сохранить выбор подключения: '+(error?.message||String(error));return;}
      loading=true;enable.disabled=true;status.textContent='Подключение библиотеки Supabase…';
      try{
        if(!window.supabase?.createClient)await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js';
          script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('Библиотека Supabase не загрузилась'));};
          document.head.appendChild(script);
        });
        if(!window.supabase?.createClient)throw new Error('SDK недоступен');
        if(cloudPanel){cloudPanel.style.display='';cloudPanel.removeAttribute('aria-hidden');const group=cloudPanel.closest('details');if(group)group.open=true;}
        authStarted=true;
        const ok=await hostComposition.journalAuthController.initialize();
        if(ok!==true){status.textContent='Авторизация не инициализирована. Проверьте сообщение ниже и обновите страницу.';return;}
        enable.hidden=true;
        status.textContent='Supabase подключён. Отправка начинается только после входа и явного согласия на сохранение журнала.';
      }catch(error){status.textContent='Не удалось подключить Supabase: '+(error?.message||String(error));}
      finally{loading=false;enable.disabled=authStarted;}
    }
    enable.addEventListener('click',()=>{void enableCloud();});
    // Resume OAuth/PKCE only if this separate preview was explicitly enabled.
    try{if(window.localStorage.getItem(optInKey)==='1')void enableCloud();}catch(_){status.textContent='Хранилище браузера недоступно; облако не подключено.';}
    }
  }
  return Object.freeze({applicationBootstrap,chart,state,journalState});
}
startBrowserApp(window,{visual:__CA_VISUAL__,scanner:__CA_SCANNER__,isolated:__CA_ISOLATED__,drive:__CA_DRIVE__,driveOnly:__CA_DRIVE_ONLY__});

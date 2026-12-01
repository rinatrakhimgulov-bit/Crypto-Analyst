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
    if(part.path==='src/app/legacy/fragment-034.jsfrag'){
      const selectionPath='src/app/runtime/market-selection-controller.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,selectionPath),'utf8');
      const footer=/\nif\(typeof module==='object'&&module\.exports\)module\.exports=\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing market selection export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      const header="    document.querySelectorAll('#symbolSeg button').forEach(btn => {";
      const end="    document.getElementById('stageBMtfBtn').addEventListener('click',runStageBMtf);";
      const start=text.indexOf(header),finish=text.indexOf(end,start);
      assert.ok(start>=0&&finish>start,'market selection event boundary changed');
      const original=text.slice(start,finish);
      assert.ok(original.includes("document.querySelectorAll('#tfSeg button')"),'timeframe handler boundary changed');
      const replacement='\n'+factory+'\n'+[
        "    const marketSelectionController=createMarketSelectionController({state,chart,resetStageBMtf,loadAndAnalyze,okxPreview:OKX_PREVIEW,okxTicker,bybitWsClient:BybitWsClient});",
        "    function selectChartMarket(nextSymbol,nextTf){",
        "      const symbolButtons=[...document.querySelectorAll('#symbolSeg button')],tfButtons=[...document.querySelectorAll('#tfSeg button')];",
        "      const symbolBtn=symbolButtons.find(b=>b.dataset.symbol===nextSymbol),tfBtn=tfButtons.find(b=>b.dataset.tf===nextTf);",
        "      if(!symbolBtn||!tfBtn)return false;",
        "      const changed=marketSelectionController.select(nextSymbol,nextTf);",
        "      if(!changed)return false;",
        "      symbolButtons.forEach(b=>b.classList.toggle('active',b===symbolBtn));",
        "      tfButtons.forEach(b=>b.classList.toggle('active',b===tfBtn));",
        "      return true;",
        "    }",
        "    window.__BplusSelectChartMarket=selectChartMarket;",
        "    document.getElementById('symbolSeg').addEventListener('click',event=>{",
        "      const btn=event.target.closest('button[data-symbol]');if(btn)selectChartMarket(btn.dataset.symbol,state.interval);",
        "    });",
        "    document.getElementById('tfSeg').addEventListener('click',event=>{",
        "      const btn=event.target.closest('button[data-tf]');if(btn)selectChartMarket(state.symbol,btn.dataset.tf);",
        "    });"
      ].join('\n')+'\n';
      used.add(selectionPath);
      return text.slice(0,start)+replacement+text.slice(finish);
    }
    if(part.path==='src/app/legacy/fragment-035.jsfrag'){
      const receiptPath='src/app/journal/journal-cloud-receipt-store.cjs';
      const receiptCode=fs.readFileSync(path.resolve(rootDir,receiptPath),'utf8');
      const receiptFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(receiptFooter.test(receiptCode),'missing journal cloud receipt store export');
      const receiptFactory=receiptCode.replace(receiptFooter,'').replace(/^'use strict';\s*/,'');
      const receiptStart="    const cloudReceipts={";
      const receiptEnd="    function cloudPushStatus(message,kind='')";
      const ri=text.indexOf(receiptStart),rj=text.indexOf(receiptEnd,ri);
      assert.ok(ri>=0&&rj>ri,'cloud receipt boundary changed');
      const receiptBlock=text.slice(ri,rj);
      assert.ok(receiptBlock.includes("journalDb.transaction('journal','readonly')")&&receiptBlock.includes("journalDb.transaction('journal','readwrite')"),'cloud receipt IndexedDB operations changed');
      const receiptBinding="const cloudReceipts=createJournalCloudReceiptStore({window,getDatabase:()=>journalService.getDatabase(),canonical:journalService.canonical});";
      let transformed=text.slice(0,ri)+receiptFactory+'\n'+receiptBinding+'\n'+text.slice(rj);

      const lifecyclePath='src/app/runtime/market-lifecycle-controller.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,lifecyclePath),'utf8');
      const footer=/\nif\(typeof module==='object'&&module\.exports\)module\.exports=\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing market lifecycle export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      const header="    else {\n      document.addEventListener('visibilitychange',()=>{";
      const start=transformed.indexOf(header);
      const endMarker="    }\n\n    loadAndAnalyze(true);";
      const finish=transformed.indexOf(endMarker,start);
      assert.ok(start>=0&&finish>start,'OKX lifecycle listener boundary changed');
      const original=transformed.slice(start,finish);
      assert.ok(original.includes("window.addEventListener('pagehide'")&&original.includes("window.addEventListener('pageshow'"),'page lifecycle boundary changed');
      const replacement='\n    else {\n'+factory+'\n      const marketLifecycleController=createMarketLifecycleController({document,window,state,loadAndAnalyze,okxTicker});\n      marketLifecycleController.attach();\n    }\n\n';
      used.add(receiptPath);
      used.add(lifecyclePath);
      const keepStart=finish+"    }\n\n".length;
      return transformed.slice(0,start)+replacement+transformed.slice(keepStart);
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
      return text.slice(0,i)+replacement+text.slice(j);
    }
    if(part.path==='src/app/legacy/fragment-022-after-state.jsfrag'){
      const chartPath='src/app/ui/chart-controls-controller.cjs';
      const chartCode=fs.readFileSync(path.resolve(rootDir,chartPath),'utf8');
      const chartFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(chartFooter.test(chartCode),'missing chart controls export');
      const chartFactory=chartCode.replace(chartFooter,'').replace(/^'use strict';\s*/,'');
      const chartStart="    // Compact TradingView-style chart controls.";
      const chartEnd="    syncChartDisplayControls();";
      const chartI=text.indexOf(chartStart),chartJ=text.lastIndexOf(chartEnd);
      assert.ok(chartI>=0&&chartJ>chartI,'chart controls boundary changed');
      const chartBlock=text.slice(chartI,chartJ+chartEnd.length);
      assert.ok(chartBlock.includes("data-ca-chart-action")&&chartBlock.includes("data-chart-mode")&&chartBlock.includes("data-chart-layer"),'chart controls handlers changed');
      const chartBinding=[
        "const chartControlsController=createChartControlsController({document,chart});",
        "chartControlsController.attach();",
        "function syncChartDisplayControls(){chartControlsController.sync();}"
      ].join('\n');
      const transformed=text.slice(0,chartI)+chartFactory+'\n'+chartBinding+'\n'+text.slice(chartJ+chartEnd.length);

      const controllerPath='src/app/runtime/okx-live-tick-controller.cjs';
      const code=fs.readFileSync(path.resolve(rootDir,controllerPath),'utf8');
      const footer=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
      assert.ok(footer.test(code),'missing OKX live-tick controller export');
      const factory=code.replace(footer,'').replace(/^'use strict';\s*/,'');
      const binding=[
        "okxLiveTickController=createOkxLiveTickController({",
        "  state,chart,makeKey,intervalToMs:(interval)=>BybitAdapter.intervalToMs(interval),",
        "  freshLiveTicker,renderLivePrice,scheduleLiveRestReconciliation",
        "});"
      ].join('\n');
      used.add(chartPath);
      used.add(controllerPath);
      return transformed+'\n'+factory+'\n'+binding+'\n';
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
  assert.equal(used.size,Object.keys(bindings).length+7,'missing runtime factories');
  let html=result.html;
  for(const [from,to] of [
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

'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {renderVisual}=require('./build-bplus-visual.cjs');
const {ENGINES,renderAnalysisModule}=require('./render-analysis-esm.cjs');
const {renderUiBoundary}=require('./render-ui-boundaries.cjs');
const root=path.resolve(__dirname,'..');
function renderScannerCandidate(rootDir=root){
 const read=p=>fs.readFileSync(path.resolve(rootDir,p),'utf8');
 const binding=read('tools/build-bplus-modular.cjs').match(/const runB2Analysis=createB2AnalysisCoordinator\(\{([^\n]+?)\}\);/);
 assert.ok(binding&&binding[1].endsWith('avwapChartSession'),'B2 binding boundary');
 const deps=binding[1].replace(/avwapChartSession$/,'avwapChartSession:{update:()=>({status:"BLOCKED",reason:"SCAN_SESSION_NOT_USED"})}');
 const scannerUiSource=read('src/app/scanner/scanner-ui.js');
 const scannerUiBootstrap=read('src/app/scanner/scanner-ui-bootstrap.js');
 const scannerUiControllerSource=read('src/app/scanner/scanner-ui-controller.cjs');
 const {gitBlob}=require('./build-stage-b-compat.cjs');
 const uiSignature=scannerUiControllerSource.match(/const SCANNER_UI_COMPAT_BLOB = '([0-9a-f]{40})';/);
 const bootstrapSignature=scannerUiControllerSource.match(/const SCANNER_UI_BOOTSTRAP_COMPAT_BLOB = '([0-9a-f]{40})';/);
 assert.ok(uiSignature&&bootstrapSignature,'scanner UI compatibility fingerprints missing');
 assert.equal(gitBlob(scannerUiSource),uiSignature[1],'scanner UI source drifted from extracted controller');
 assert.equal(gitBlob(scannerUiBootstrap),bootstrapSignature[1],'scanner UI bootstrap source drifted from extracted controller');
 assert.ok(scannerUiBootstrap.includes('mountScannerUI('),'scanner UI compatibility bootstrap boundary changed');
 const uiFunction=scannerUiSource.match(/^function mountScannerUI\(\{[^}]+\}\)\{/);
 assert.ok(uiFunction,'scanner UI function boundary changed');
 const legacyBody=scannerUiSource.slice(uiFunction[0].length,scannerUiSource.lastIndexOf('}'));
 const bodyStart='      // @scanner-ui-body:start';
 const bodyEnd='      // @scanner-ui-body:end';
 const markerStart=scannerUiControllerSource.indexOf(bodyStart);
 const markerEnd=scannerUiControllerSource.indexOf(bodyEnd,markerStart);
 assert.ok(markerStart>=0&&markerEnd>markerStart,'scanner UI extracted body markers missing');
 const bodyContent=scannerUiControllerSource.slice(scannerUiControllerSource.indexOf('\n',markerStart)+1,markerEnd);
 assert.equal(bodyContent.trim(),legacyBody.trim(),'scanner UI controller must preserve the frozen UI body');
 const exportFooter='module.exports = { createScannerUiController };';
 assert.ok(scannerUiControllerSource.includes(exportFooter),'scanner UI controller export missing');
 const fingerprintBlock=scannerUiControllerSource.match(/^const SCANNER_UI_COMPAT_BLOB = '[0-9a-f]{40}';\nconst SCANNER_UI_BOOTSTRAP_COMPAT_BLOB = '[0-9a-f]{40}';\n/m);
 assert.ok(fingerprintBlock,'scanner UI fingerprint block missing');
 const scannerUiFactory=scannerUiControllerSource
  .replace("'use strict';\n",'')
  .replace(fingerprintBlock[0],'')
  .replace('\n'+exportFooter+'\n','')
  .replace(bodyStart+'\n','')
  .replace('\n'+bodyEnd,'');
 const scannerUiRuntime=[
  scannerUiFactory,
  '(function initScannerUi(){',
  "  'use strict';",
  '  const runtime=window.__BplusScannerRuntime;',
  '  if(!runtime||runtime.uiEnabled!==true)return;',
  '  const scannerUiController=createScannerUiController({document,window,AbortController:window.AbortController,MutationObserver:window.MutationObserver,CustomEvent:window.CustomEvent,Date:window.Date,setInterval:window.setInterval.bind(window),clearInterval:window.clearInterval.bind(window)});',
  '  window.__BplusScannerUiController=scannerUiController;',
  '  scannerUiController.mount({scanner:runtime.scanner,gate:runtime.gate,fetchUniverse:runtime.fetchUniverse,isImpulseWatch:runtime.isImpulseWatch});',
  '})();'
 ].join('\n');
 const universe=ENGINES.find(e=>e.name==='OkxMarketUniverse'&&e.standalone);
 assert.ok(universe,'market universe module descriptor missing');
 const universeCode=renderAnalysisModule(rootDir,{path:universe.old,baseline_blob:universe.blob},read(universe.old));
 assert.ok(universeCode&&!universeCode.includes('root.OkxMarketUniverse'),'market universe lexical binding required');
 const code=[universeCode,read('src/app/scanner/scan-scheduler.cjs'),read('src/app/scanner/scan-analyzer.cjs'),read('src/app/scanner/scanner-runtime-factory.cjs'),renderUiBoundary(rootDir,{path:'src/app/scanner/scanner-runtime.js'},read('src/app/scanner/scanner-runtime.js'),deps),scannerUiRuntime].join('\n');
 assert.ok(!/<\/script/i.test(code));let html=renderVisual(rootDir,{scannerWorkspace:true});
 assert.equal(html.split('</body>').length,2);
 const replaceOnce=(a,b)=>{assert.equal(html.split(a).length,2,'scanner candidate boundary');html=html.replace(a,()=>b)};
 replaceOnce(html.slice(start,end+endMarker.length),replacement);
 };
 replaceOnce("const marketDataRuntime=createMarketDataRuntime({window,BybitAdapter,OkxRestAdapter,B1DataContract});","const marketDataRuntime=createMarketDataRuntime({window:{location:{search:'?venue=okx'}},BybitAdapter,OkxRestAdapter,B1DataContract});");
 replaceOnce("        setStaleBanner(null);\n        resetMetricsUi();","        setStaleBanner('Нет данных для '+symbol+' ('+tfText+'): '+errorMsg+(/OKX_ROWS|OKX_STALE_OR_SHORT/.test(errorMsg)?'. Попробуйте меньший таймфрейм; анализ не допущен.':' . Проверьте соединение и источник данных.'));\n        resetMetricsUi();");
 replaceOnce("const transport=request||async function(path,signal){",'const transport=request||window.__BplusOkxRequestGate.request||async function(path,signal){');
 assert.ok(html.includes('window.__BplusSelectChartMarket=selectChartMarket;'),'market selection controller must be composed before scanner UI');


 replaceOnce('</head>','<script>'+read('src/app/scanner/okx-request-gate.cjs')+'\nwindow.__BplusOkxRequestGate=createOkxRequestGate();</script></head>');
 html=html.replace('</body>',()=>'<style>'+read('src/app/scanner/scanner.css')+'</style></body>');
 assert.ok(html.includes('scannerConfig:{okxPreview:OKX_PREVIEW'),'scanner candidate must compose the shared workspace controller');
 return html.replace('bplus-approved-visual-candidate','bplus-scanner-core-candidate').replace('</body>',()=>'<script>'+code+'</script></body>');
}
if(require.main===module){const out=path.join(root,'dist','bplus-scanner-core.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,renderScannerCandidate());console.log('Built isolated scanner core candidate');}
module.exports={renderScannerCandidate};

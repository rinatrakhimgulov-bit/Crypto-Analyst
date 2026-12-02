'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {modularRender}=require('./build-bplus-modular.cjs');
const root=path.resolve(__dirname,'..');
function renderVisual(rootDir=root,{scannerWorkspace=false}={}){
  const original=modularRender(rootDir).html;
  const read=p=>fs.readFileSync(path.resolve(rootDir,p),'utf8');
  const css=read('src/app/ui/future-workspace.css');
  const legacyJs=read('src/app/ui/future-workspace.js');
  const controllerSource=read('src/app/ui/future-workspace-controller.cjs');
  const {gitBlob}=require('./build-stage-b-compat.cjs');
  const signature=controllerSource.match(/const FUTURE_WORKSPACE_COMPAT_BLOB = '([0-9a-f]{40})';/);
  assert.ok(signature,'future workspace compatibility fingerprint missing');
  assert.equal(gitBlob(legacyJs),signature[1],'future workspace source drifted from extracted controller');
  const exportFooter=/\nmodule\.exports\s*=\s*\{[^}]+\};\s*$/;
  assert.ok(exportFooter.test(controllerSource),'future workspace controller export missing');
  const legacyStart=legacyJs.indexOf('(function initFutureWorkspace(){');
  const legacyEnd=legacyJs.lastIndexOf('})();');
  assert.ok(legacyStart>=0&&legacyEnd>legacyStart,'legacy workspace IIFE boundary');
  const legacyBody=legacyJs.slice(legacyJs.indexOf('\n',legacyStart)+1,legacyEnd).replace(/^\s*'use strict';\s*/,'');
  const expectedBody=legacyBody.replace("if(!main||!panel||!brand||document.body.classList.contains('ca-future'))return;","if(!main||!panel||!brand||document.body.classList.contains('ca-future'))return false;");
  const bodyMatch=controllerSource.match(/\/\/ @future-workspace-body:start\n([\s\S]*?)\n\s*\/\/ @future-workspace-body:end/);
  assert.ok(bodyMatch,'future workspace extracted body markers missing');
  const currentBody=bodyMatch[1];
  const before='  function makeSelect(';
  const after='  const timeframe=';
  const insert='  scanner.append(scannerMarkets);';
  const next="  menu.append(by('analysisDisclaimer'));";
  const commonChunks=body=>[body.slice(0,body.indexOf(before)),body.slice(body.indexOf(after),body.indexOf(insert)+insert.length),body.slice(body.indexOf(next))].map(x=>x.trim());
  assert.deepEqual(commonChunks(currentBody),commonChunks(expectedBody),'shared workspace source drift outside explicit scanner extension');
  const factory=controllerSource.replace(exportFooter,'').replace(/^'use strict';\s*/,'').replace(/^const FUTURE_WORKSPACE_COMPAT_BLOB = '[0-9a-f]{40}';\s*/m,'').replace(/\/\/ @future-workspace-body:start\n|\n\s*\/\/ @future-workspace-body:end/g,'');
  const scannerOptions=scannerWorkspace?',scannerConfig:{okxPreview:OKX_PREVIEW,starterMarkets:'+JSON.stringify(JSON.parse(read('src/app/scanner/starter-markets.json')))+',getSymbol:()=>state.symbol,selectMarket:(name,interval)=>window.__BplusSelectChartMarket?.(name,interval)}':'';
  const js=[factory,
    '/* @future-workspace-host:start */',
    '(function bootFutureWorkspace(){',
    '  const controller=createFutureWorkspaceController({window,document,journalState,Event:window.Event,MutationObserver:window.MutationObserver,Date:window.Date,requestAnimationFrame:window.requestAnimationFrame.bind(window)'+scannerOptions+'});',
    '  controller.mount();',
    '  window.__BplusFutureWorkspaceController=controller;',
    '})();',
    '/* @future-workspace-host:end */'
  ].join('\n');
  assert.equal(original.split('</body>').length,2);
  assert.ok(!/<\/script/i.test(js));assert.ok(!/<\/style/i.test(css));
  // Style-only replacement inside the generated CandleChart factory. Frozen source remains unchanged.
  const start=original.indexOf('    class CandleChart {'),end=original.indexOf('  return CandleChart;',start);
  assert.ok(start>=0&&end>start,'chart factory boundary');
  let chart=original.slice(start,end);
  for(const [from,to] of [
    ['rgba(56, 189, 248, 0.055)','rgba(38, 168, 121, 0.12)'],
    ['rgba(245, 158, 11, 0.055)','rgba(216, 78, 86, 0.12)'],
    ['rgba(56, 189, 248, 0.24)','rgba(38, 168, 121, 0.48)'],
    ['rgba(245, 158, 11, 0.24)','rgba(216, 78, 86, 0.48)'],
    ['rgba(125, 211, 252, 0.85)','rgba(112, 208, 165, 0.85)'],
    ['rgba(252, 211, 77, 0.85)','rgba(238, 136, 146, 0.85)']
  ]){assert.equal(chart.split(from).length,2,'zone palette '+from);chart=chart.replace(from,to)}
  const themed=original.slice(0,start)+chart+original.slice(end);
  return themed.replace('bplus-modular-runtime-candidate','bplus-approved-visual-candidate').replace('</body>',()=>'<style>'+css+'</style><script>'+js+'</script></body>');
}
if(require.main===module){const out=path.join(root,'dist','bplus-visual.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,renderVisual());console.log('Built dist/bplus-visual.html');}
module.exports={renderVisual};

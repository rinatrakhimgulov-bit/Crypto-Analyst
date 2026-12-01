'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {renderVisual}=require('./build-bplus-visual.cjs');
const root=path.resolve(__dirname,'..');
function renderScannerCandidate(rootDir=root){
 const read=p=>fs.readFileSync(path.resolve(rootDir,p),'utf8');
 const binding=read('tools/build-bplus-modular.cjs').match(/const runB2Analysis=createB2AnalysisCoordinator\(\{([^\n]+?)\}\);/);
 assert.ok(binding&&binding[1].endsWith('avwapChartSession'),'B2 binding boundary');
 const deps=binding[1].replace(/avwapChartSession$/,'avwapChartSession:{update:()=>({status:"BLOCKED",reason:"SCAN_SESSION_NOT_USED"})}');
 const code=[read('src/data/okx-market-universe.js'),read('src/app/scanner/scan-scheduler.cjs'),read('src/app/scanner/scan-analyzer.cjs'),read('src/app/scanner/scanner-runtime.js').replace('@@SCAN_B2_DEPENDENCIES@@',()=>deps)].join('\n');
 assert.ok(!/<\/script/i.test(code));let html=renderVisual(rootDir);
 assert.equal(html.split('</body>').length,2);
 return html.replace('bplus-approved-visual-candidate','bplus-scanner-core-candidate').replace('</body>',()=>'<script>'+code+'</script></body>');
}
if(require.main===module){const out=path.join(root,'dist','bplus-scanner-core.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,renderScannerCandidate());console.log('Built isolated scanner core candidate');}
module.exports={renderScannerCandidate};

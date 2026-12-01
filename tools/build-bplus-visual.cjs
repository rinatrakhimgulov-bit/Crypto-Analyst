'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {modularRender}=require('./build-bplus-modular.cjs');
const root=path.resolve(__dirname,'..');
function renderVisual(rootDir=root){
  const original=modularRender(rootDir).html;
  const read=p=>fs.readFileSync(path.resolve(rootDir,p),'utf8');
  const css=read('src/app/ui/future-workspace.css');
  const js=read('src/app/ui/future-workspace.js');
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
    ['rgba(245, 158, 11, 0.24)','rgba(216, 78, 86, 0.48)']
  ]){assert.equal(chart.split(from).length,2,'zone palette '+from);chart=chart.replace(from,to)}
  const themed=original.slice(0,start)+chart+original.slice(end);
  return themed.replace('bplus-modular-runtime-candidate','bplus-approved-visual-candidate').replace('</body>',()=>'<style>'+css+'</style><script>'+js+'</script></body>');
}
if(require.main===module){const out=path.join(root,'dist','bplus-visual.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,renderVisual());console.log('Built dist/bplus-visual.html');}
module.exports={renderVisual};

'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {modularRender}=require('./build-bplus-modular.cjs');
const root=path.resolve(__dirname,'..');
function renderVisual(rootDir=root){
  const original=modularRender(rootDir).html;
  const read=p=>fs.readFileSync(path.resolve(rootDir,p),'utf8');
  const css=read('src/app/ui/future-workspace.css')+read('src/app/ui/future-assets.css');
  const js=read('src/app/ui/future-workspace.js');
  assert.equal(original.split('</body>').length,2);
  assert.ok(!/<\/script/i.test(js));assert.ok(!/<\/style/i.test(css));
  return original.replace('bplus-modular-runtime-candidate','bplus-approved-visual-candidate').replace('</body>',()=>'<style>'+css+'</style><script>'+js+'</script></body>');
}
if(require.main===module){const out=path.join(root,'dist','bplus-visual.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,renderVisual());console.log('Built dist/bplus-visual.html');}
module.exports={renderVisual};

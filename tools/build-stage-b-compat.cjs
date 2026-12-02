'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const manifestPath = 'src/app/build-manifest.json';
function read(root, rel) {
  assert.equal(typeof rel, 'string');
  assert.ok(!path.isAbsolute(rel) && !rel.split(/[\\/]/).includes('..'), 'unsafe source path: '+rel);
  const target = path.resolve(root, rel);
  assert.ok(target.startsWith(root+path.sep), 'source escapes root');
  return fs.readFileSync(target, 'utf8');
}
function gitBlob(text) {
  const b = Buffer.from(text, 'utf8');
  return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
}
function render(rootDir=root,options={}) {
  rootDir=path.resolve(rootDir);
  const m=JSON.parse(read(rootDir,manifestPath));
  assert.equal(m.schema,1);
  const seen=new Set();
  const output=read(rootDir,m.template).replace(/@@CA_SLOT_([a-z-]+)@@/g,(_,key)=>{
    assert.ok(Object.hasOwn(m.slots,key) && !seen.has(key), 'unknown/duplicate slot '+key);
    seen.add(key);
    return m.slots[key].map(part=>{
      if(Object.hasOwn(part,'literal')) {assert.equal(typeof part.literal,'string');return part.literal;}
      const text=read(rootDir,part.path);
      if(options.transformPart){const transformed=options.transformPart(part,text);if(transformed!==undefined){assert.equal(typeof transformed,'string');return transformed;}}
      assert.ok(['trim','full','trim-indent4','compat-body'].includes(part.mode),'unknown mode');
      if(part.mode==='compat-body'){
        const start='// @ca-compat-body:start\n', end='// @ca-compat-body:end\n';
        const i=text.indexOf(start), j=text.indexOf(end);
        assert.ok(i>=0 && j>i && text.indexOf(start,i+start.length)===-1 && text.indexOf(end,j+end.length)===-1, 'invalid compatibility body markers '+part.path);
        let body=text.slice(i+start.length,j);
        // Preserve the frozen pre-15M compatibility snapshot; native modules own the extension.
        if(['src/app/analysis/basic-analytics-engine.cjs','src/app/analysis/b2-analysis-coordinator.cjs'].includes(part.path)){
          const map="({ '15': '15m', '60': '1h', '240': '4h', D: '1d' })";
          assert.equal(body.split(map).length,2,'15M compatibility map '+part.path);
          body=body.replace(map,"({ '60': '1h', '240': '4h', D: '1d' })");
          if(part.path.endsWith('basic-analytics-engine.cjs')){
            const guard="        if (timeframe === '15m') { decision = 'WAIT'; reasons.unshift('15M: исследовательский контекст, самостоятельный вход не разрешён.'); }\n";
            assert.equal(body.split(guard).length,2,'15M compatibility guard');body=body.replace(guard,'');
          }
        }
        return body;
      }
      if(part.mode==='trim-indent4')return text.trim().split('\n').map((line,i)=>i?'    '+line:line).join('\n');
      return part.mode==='trim'?text.trim():text;
    }).join('');
  });
  assert.equal(seen.size,Object.keys(m.slots).length,'missing slot');
  assert.ok(!/@@CA_SLOT_/.test(output),'unresolved slot');
  return {html:output,manifest:m};
}
function verifyBaseline(rootDir=root){
  const {html,manifest:m}=render(rootDir);
  const legacy=read(path.resolve(rootDir),'CryptoAnalyst_StageA_S6_updated.html');
  assert.equal(Buffer.byteLength(html),m.baseline_bytes,'baseline length mismatch');
  assert.equal(gitBlob(legacy),m.baseline_html_blob,'frozen input changed');
  assert.equal(gitBlob(html),m.baseline_html_blob,'assembled blob differs from baseline');
  assert.equal(html,legacy,'byte-for-byte comparison failed');
  return {html,manifest:m};
}
if(require.main===module){
  const mode=process.argv[2]||'--verify-baseline';
  assert.ok(['--verify-baseline','--build'].includes(mode),'unknown build mode');
  const result=mode==='--verify-baseline'?verifyBaseline():render();
  const out=path.join(root,'dist','stage-b-compat.html');
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.writeFileSync(out,result.html,'utf8');
  console.log(JSON.stringify({mode,output:path.relative(root,out),bytes:Buffer.byteLength(result.html),git_blob:gitBlob(result.html)}));
}
module.exports={render,verifyBaseline,gitBlob};

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {verifyEsmArtifact}=require('../tools/build-bplus-esm.cjs');
const root=path.resolve(__dirname,'..');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const core=path.join(root,'dist/bplus-esm-core.html'),phone=path.join(root,'dist/bplus-esm-phone.html');
const required=['src/app/browser-entry.mjs','src/data/okx-rest-adapter.mjs','src/analysis/b7-context-hypothesis-engine.mjs','src/analysis/b7-small-core.mjs','src/analysis/b7-small-core-policy.mjs'];
for(const profile of ['core','scanner','phone','phone-drive','phone-drive-migration']){
 const meta=verifyEsmArtifact(path.join(root,'dist/bplus-esm-'+profile+'.html'),required);
 assert.ok(meta.assemblyInputs['src/app/index.template.html']);
 assert.ok(meta.assemblyInputs['src/app/ui/workspace.css']);
 assert.ok(meta.assemblyInputs['package-lock.json']);
 assert.equal(Object.hasOwn(meta.assemblyInputs,'src/app/ui/future-workspace.css'),profile!=='core');
 assert.equal(Object.hasOwn(meta.assemblyInputs,'src/app/scanner/scanner.css'),profile!=='core');
}
const driveHtml=fs.readFileSync(path.join(root,'dist/bplus-esm-phone-drive.html'),'utf8');
for(const tf of ['5','15','60','240','D'])assert.ok(driveHtml.includes('data-tf="'+tf+'"'),'missing timeframe '+tf);
assert.ok(driveHtml.includes('<script src="https://accounts.google.com/gsi/client"></script>'));
assert.ok(driveHtml.includes('<script src="https://apis.google.com/js/api.js"></script>'));
assert.ok(!driveHtml.includes('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js"></script>'));
assert.ok(driveHtml.includes('bplus-preview:cryptoAnalyst.journalArchive.v1'));
const meta=verifyEsmArtifact(phone,required),html=fs.readFileSync(phone,'utf8');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ca-esm-artifact-'));
try{
 for(const file of new Set([...Object.keys(meta.inputs),...Object.keys(meta.assemblyInputs)])){
  const dest=path.join(tmp,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,file),dest);
 }
 const candidate=path.join(tmp,'candidate.html');
 const put=(h,m)=>{fs.writeFileSync(candidate,h);fs.writeFileSync(candidate+'.json',JSON.stringify(m));};
 put(html,meta);
 assert.equal(verifyEsmArtifact(candidate,required,tmp).htmlSha256,meta.htmlSha256);
 const css=path.join(tmp,'src/app/scanner/scanner.css'),original=fs.readFileSync(css);
 fs.appendFileSync(css,'\n/* changed after build */');
 assert.throws(()=>verifyEsmArtifact(candidate,required,tmp),/ESM assembly input hash src\/app\/scanner\/scanner.css/);
 fs.writeFileSync(css,original);
 const missing=JSON.parse(JSON.stringify(meta));delete missing.assemblyInputs['src/app/index.template.html'];put(html,missing);
 assert.throws(()=>verifyEsmArtifact(candidate,required,tmp),/ESM assembly input coverage/);
 const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].find(match=>digest(match[1])===meta.scriptSha256);
 assert.ok(script,'expected bundled script');
 const changed=html.replace(script[0],()=>'<script>'+script[1]+'\n/* changed script */</script>');
 put(changed,{...meta,htmlSha256:digest(changed)});
 assert.throws(()=>verifyEsmArtifact(candidate,required,tmp),/ESM inline script hash/);
 put(html,{...meta,schema:1});
 assert.throws(()=>verifyEsmArtifact(candidate,required,tmp),/ESM artifact metadata schema/);
 put(html,meta);
 assert.equal(verifyEsmArtifact(candidate,required,tmp).htmlSha256,meta.htmlSha256);
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
console.log('PASS native ESM artifact provenance, independent checkout, stale assets, incomplete metadata and script mismatch');

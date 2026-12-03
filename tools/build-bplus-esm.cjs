'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const esbuild=require('esbuild');
const {validateRepository}=require('./validate-module-architecture.cjs');
const root=path.resolve(__dirname,'..');
const profiles=Object.freeze({
 core:{visual:false,scanner:false,isolated:false},
 scanner:{visual:true,scanner:true,isolated:false},
 phone:{visual:true,scanner:true,isolated:true},
 'phone-drive':{visual:true,scanner:true,isolated:true,drive:true,driveOnly:true},
 'phone-drive-migration':{visual:true,scanner:true,isolated:true,drive:true}
});
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const normalize=p=>p.split(path.sep).join('/');
// The esbuild graph covers JavaScript imports, not the HTML assembly inputs.
function assemblyPaths(profile){
 assert.ok(Object.hasOwn(profiles,profile),'unknown build profile');
 const options=profiles[profile], files=[
  'src/app/index.template.html','src/app/ui/workspace.css',
  'src/app/module-registry.json','src/app/build-manifest.json',
  'src/core/module-contract.cjs','tools/validate-module-architecture.cjs',
  'tools/build-bplus-esm.cjs','package.json','package-lock.json'
 ];
 if(options.visual)files.push('src/app/ui/future-workspace.css');
 if(options.scanner)files.push('src/app/scanner/scanner.css');
 return files.sort();
}
function hashFiles(rootDir,files){
 return Object.fromEntries(files.map(file=>[file,digest(fs.readFileSync(path.join(rootDir,file)))]));
}
function buildTransforms(options){
 const replacements=new Map();
 function add(file,from,to){if(!replacements.has(file))replacements.set(file,[]);replacements.get(file).push([from,to]);}
 if(options.visual)for(const [from,to] of [
 ['rgba(56, 189, 248, 0.055)','rgba(38, 168, 121, 0.12)'],
 ['rgba(245, 158, 11, 0.055)','rgba(216, 78, 86, 0.12)'],
 ['rgba(56, 189, 248, 0.24)','rgba(38, 168, 121, 0.48)'],
 ['rgba(245, 158, 11, 0.24)','rgba(216, 78, 86, 0.48)'],
 ['rgba(125, 211, 252, 0.85)','rgba(112, 208, 165, 0.85)'],
 ['rgba(252, 211, 77, 0.85)','rgba(238, 136, 146, 0.85)']
 ])add('src/app/chart/candle-chart.cjs',from,to);
 if(options.scanner)add('src/app/ui/market-view.mjs',"        setStaleBanner(null);\n        resetMetricsUi();","        setStaleBanner('Нет данных для '+symbol+' ('+tfText+'): '+errorMsg+(/OKX_ROWS|OKX_STALE_OR_SHORT/.test(errorMsg)?'. Попробуйте меньший таймфрейм; анализ не допущен.':' . Проверьте соединение и источник данных.'));\n        resetMetricsUi();");
 if(options.isolated){
  for(const [file,key] of [
   ['src/app/journal/journal-service.cjs','cryptoAnalyst.marketJournal.v1'],
   ['src/journal/journal-local-archive.mjs','cryptoAnalyst.journalArchive.v1'],
   ['src/app/journal/google-drive-backup-controller.cjs','cryptoAnalyst.googleDriveBackupFolder.v1'],
   ['src/analysis/anchored-vwap-checkpoint-store.mjs','crypto-analyst:avwap:checkpoint:v1']
  ])add(file,"'"+key+"'","'bplus-preview:"+key+"'");
  if(!options.drive)add('src/app/journal/google-drive-backup-controller.cjs','    driveInitialize();','    document.getElementById("driveChooseFolderBtn").disabled=true;\n    driveSetStatus("Тестовая версия: Google Drive отключён.");');
  add('src/app/bootstrap/host-composition.mjs','initializeAuth:()=>journalAuthController.initialize()',options.driveOnly?'initializeAuth:()=>false':'initializeAuth:()=>journalAuthController.setStatus("Supabase подключается вручную в журнале.")');
  if(options.driveOnly){
   add('src/app/bootstrap/host-composition.mjs','journalExport,journalImportFile,journalAddFollowup','journalExport,journalImportFile,journalImportEnvelope,journalAddFollowup');
   add('src/app/bootstrap/host-composition.mjs','getSupabaseClient:()=>journalAuthController.getClient()','restoreEnvelope:journalImportEnvelope');
   add('src/app/bootstrap/host-composition.mjs','const cloudPushController=createJournalCloudSyncController({document,window,journalState,journalClone,journalValidateEnvelope,JournalCloudPush,cloudReceipts,getClient:()=>journalAuthController.getClient(),getDatabase:()=>journalService.getDatabase(),Date});','const cloudPushController=Object.freeze({schedule:()=>false});');
   add('src/app/bootstrap/host-composition.mjs','const journalAuthController=createJournalAuthController({document,window,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,getCloudPushController:()=>cloudPushController});','const journalAuthController=null;');
   add('src/app/browser-entry.mjs','journalExport,journalImportFile,journalAddFollowup','journalExport,journalImportFile,journalImportEnvelope,journalAddFollowup');
  }
  add("src/app/journal/journal-cloud-sync-controller.cjs","    if (pause) pause.disabled = !consent;","    if (pause) pause.disabled = !consent;\n    const check=document.getElementById('previewCloudConsent');\n    if(check){check.disabled=!owner||busy||consent===owner;if(consent===owner)check.checked=true;}");
  add("src/app/journal/journal-cloud-sync-controller.cjs","      consent = null;\n      if (timer !== null)","      consent = null;\n      const check=document.getElementById('previewCloudConsent');if(check)check.checked=false;\n      if (timer !== null)");
  add("src/app/journal/journal-cloud-sync-controller.cjs","Нажмите «Сохранить журнал в Supabase», чтобы включить автоотправку на эту сессию.","Отметьте согласие, затем нажмите «Сохранить журнал в Supabase».");
  add("src/app/journal/journal-cloud-sync-controller.cjs","    if (busy || !client || !owner) return false;","    if(busy){setStatus('Отправка уже выполняется.');return false;}\n    if(!client||!owner){setStatus('Нет активного облачного аккаунта. Выполните вход.','error');return false;}");
  add("src/app/journal/journal-cloud-sync-controller.cjs","      if (consent !== runOwner && !window.confirm('Разрешить отправку существующих и новых записей локального журнала в текущий облачный аккаунт?')) return false;","      if(consent!==runOwner && document.getElementById('previewCloudConsent')?.checked!==true){\n        setStatus('Отметьте согласие над кнопкой, затем повторите нажатие.','error');return false;\n      }");
  add("src/app/journal/journal-cloud-sync-controller.cjs","    busy = true;\n    pending = false;","    busy = true;\n    setStatus('Отправка журнала началась. Проверяем сессию и записи…');\n    pending = false;");
  add("src/app/journal/journal-cloud-sync-controller.cjs","  function pause() {\n    consent = null;","  function pause() {\n    consent = null;\n    const check=document.getElementById('previewCloudConsent');if(check)check.checked=false;");
  add('src/app/journal/journal-auth-controller.cjs',"auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }","auth: { storageKey: 'bplus-preview:supabase-auth.v1', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }");
 }
 return replacements;
}
function validateInputGraph(rootDir,metafile){
 const registry=JSON.parse(fs.readFileSync(path.join(rootDir,'src/app/module-registry.json'),'utf8'));
 const owners=new Map(registry.modules.flatMap(m=>m.files.map(p=>[p,m])));
 for(const [file,input] of Object.entries(metafile.inputs)){
  const owner=owners.get(normalize(file));
  assert.ok(owner,'unregistered bundled source: '+file);
  assert.ok(!['legacy','global-compat','build-only'].includes(owner.migrationState),'compatibility source included: '+file);
  for(const imported of input.imports){
   assert.equal(Boolean(imported.external),false,'external runtime import: '+imported.path);
   const target=owners.get(normalize(imported.path));assert.ok(target,'unregistered import '+imported.path);
   assert.ok(owner.id===target.id||owner.dependsOn.includes(target.id),'undeclared real import '+owner.id+' -> '+target.id);
  }
 }
}
async function renderEsm(profile,rootDir=root){
 assert.ok(Object.hasOwn(profiles,profile),'unknown build profile');
 const options=profiles[profile];
 validateRepository(rootDir);
 const read=p=>fs.readFileSync(path.join(rootDir,p),'utf8');
 const transforms=buildTransforms(options),applied=new Set();
 const result=await esbuild.build({absWorkingDir:rootDir,entryPoints:['src/app/browser-entry.mjs'],bundle:true,format:'iife',platform:'browser',target:['safari16','chrome110','firefox115'],charset:'utf8',write:false,metafile:true,minify:false,legalComments:'inline',define:{__CA_VISUAL__:String(options.visual),__CA_SCANNER__:String(options.scanner),__CA_ISOLATED__:String(options.isolated),__CA_DRIVE__:String(Boolean(options.drive)),__CA_DRIVE_ONLY__:String(Boolean(options.driveOnly))},plugins:[{name:'approved-profile-overrides',setup(build){build.onLoad({filter:/\.(?:mjs|cjs)$/},args=>{
   const relative=normalize(path.relative(rootDir,args.path)),rules=transforms.get(relative);if(!rules)return;
   let source=read(relative);for(const [from,to] of rules){assert.equal(source.split(from).length,2,'profile boundary '+relative);source=source.replace(from,()=>to);}
   applied.add(relative);return {contents:source,loader:'js',resolveDir:path.dirname(args.path)};
 });}}]});
 assert.equal(applied.size,transforms.size,'profile override not applied');
 validateInputGraph(rootDir,result.metafile);
 assert.equal(result.outputFiles.length,1);
 const js=result.outputFiles[0].text;assert.ok(!/<\/script/i.test(js),'unsafe inline script boundary');
 let html=read('src/app/index.template.html');
 const replace=(from,to)=>{assert.equal(html.split(from).length,2,'HTML assembly boundary '+from);html=html.replace(from,()=>to);};
 replace('<button type="button" data-tf="60">1H</button>','<button type="button" data-tf="5">5M</button>\n          <button type="button" data-tf="15">15M</button>\n          <button type="button" data-tf="60">1H</button>');
 for(const slot of ['pwa-manifest','tabs-bootstrap','dashboard-bootstrap'])replace('<script>@@CA_SLOT_'+slot+'@@</script>','');
 replace('@@CA_SLOT_workspace-style@@',read('src/app/ui/workspace.css'));
 replace('@@CA_SLOT_application@@',js);
 replace('content="stage-b-okx-ws-preview-2026-12-01"','content="bplus-esm-'+profile+'-candidate"');
 if(options.visual)replace('</body>','<style>'+read('src/app/ui/future-workspace.css')+(options.scanner?'\n'+read('src/app/scanner/scanner.css'):'')+'</style></body>');
 if(options.isolated)for(const tag of ['<script src="https://apis.google.com/js/api.js"></script>','<script src="https://accounts.google.com/gsi/client"></script>','<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js"></script>'])if(!options.drive||tag.includes('supabase'))replace(tag,'');
 if(options.driveOnly)replace('Google Drive сохраняет локальную копию. Облачная отправка Supabase выполняется отдельно; восстановление из облака пока не подключено.','Google Drive: автоархив каждые 15 минут при открытом приложении. Восстановление проверяет контрольные суммы и не заменяет существующие записи.');
 assert.ok(!html.includes('@@CA_SLOT_'));
 const inputs=hashFiles(rootDir,Object.keys(result.metafile.inputs).sort());
 const assemblyInputs=hashFiles(rootDir,assemblyPaths(profile));
 return {html,metadata:{schema:2,profile,bundler:esbuild.version,htmlSha256:digest(html),scriptSha256:digest(js),inputs,assemblyInputs,overriddenFiles:[...applied].sort(),graph:result.metafile}};
}
function verifyEsmArtifact(htmlPath,required=[],rootDir=root){
 const meta=JSON.parse(fs.readFileSync(htmlPath+'.json','utf8')),html=fs.readFileSync(htmlPath,'utf8');
 assert.equal(meta.schema,2,'ESM artifact metadata schema');
 assert.ok(Object.hasOwn(profiles,meta.profile),'unknown build profile');
 assert.equal(meta.bundler,esbuild.version,'ESM toolchain version');
 assert.equal(digest(html),meta.htmlSha256,'ESM artifact hash');
 assert.ok(html.includes('bplus-esm-'+meta.profile+'-candidate'));
 const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
 assert.equal(scripts.filter(match=>digest(match[1])===meta.scriptSha256).length,1,'ESM inline script hash');
 assert.deepEqual(Object.keys(meta.assemblyInputs||{}).sort(),assemblyPaths(meta.profile),'ESM assembly input coverage');
 for(const [file,sha] of Object.entries(meta.assemblyInputs))assert.equal(digest(fs.readFileSync(path.join(rootDir,file))),sha,'ESM assembly input hash '+file);
 validateInputGraph(rootDir,meta.graph);assert.deepEqual(Object.keys(meta.inputs).sort(),Object.keys(meta.graph.inputs).sort());
 for(const [file,sha] of Object.entries(meta.inputs))assert.equal(digest(fs.readFileSync(path.join(rootDir,file))),sha,'ESM source hash '+file);
 for(const file of required)assert.ok(meta.inputs[file],'required module absent: '+file);
 return meta;
}
async function main(){
 const selected=process.argv.slice(2);for(const profile of selected.length?selected:Object.keys(profiles)){
  const result=await renderEsm(profile);const out=path.join(root,'dist','bplus-esm-'+profile+'.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,result.html);fs.writeFileSync(out+'.json',JSON.stringify(result.metadata,null,2)+'\n');verifyEsmArtifact(out,['src/app/browser-entry.mjs','src/data/okx-rest-adapter.mjs','src/journal/journal-local-archive.mjs']);
  console.log('Built native source graph',profile,Object.keys(result.metadata.inputs).length,'inputs',result.metadata.htmlSha256);
 }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={renderEsm,verifyEsmArtifact,validateInputGraph};

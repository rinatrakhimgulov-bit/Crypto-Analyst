'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {validateModuleRegistry}=require('../src/core/module-contract.cjs');
const registry=JSON.parse(fs.readFileSync(path.join(__dirname,'../src/app/module-registry.json'),'utf8'));
const baseline=validateModuleRegistry(registry);
assert.equal(baseline.valid,true,JSON.stringify(baseline.errors));
assert.equal(baseline.topologicalOrder.length,registry.modules.length);
assert.ok(!registry.modules.some(m=>m.migrationState==='legacy'||m.migrationState==='global-compat'));
assert.ok(registry.modules.some(m=>m.id==='build.final-host-compat-fragments'&&m.files.length===2));
assert.ok(registry.modules.some(m=>m.id==='build.b1-policy-compat-fragments'&&m.files.length===7));
assert.ok(registry.modules.some(m=>m.id==='application.b2-analysis-coordinator'&&m.dependsOn.length>=15));
assert.ok(registry.modules.some(m=>m.id==='scanner.runtime'));
assert.ok(registry.modules.some(m=>m.id==='application.market-data-runtime'&&m.dependsOn.includes('data.okx-rest-adapter')));
assert.ok(registry.modules.some(m=>m.id==='build.bybit-compat-fragment'&&m.files.includes('src/app/legacy/fragment-005.jsfrag')));
assert.ok(registry.modules.some(m=>m.id==='application.bybit-live-hooks-controller'&&m.dependsOn.includes('data.bybit-websocket-client')));
assert.ok(registry.modules.some(m=>m.id==='application.startup-controller'&&m.dependsOn.includes('application.live-data-lifecycle')));
assert.ok(registry.modules.some(m=>m.id==='application.stage-b-mtf-controller'&&m.dependsOn.includes('analysis.stage-b-mtf-probe')));
assert.ok(registry.modules.find(m=>m.id==='ui.application-bootstrap').dependsOn.includes('application.stage-b-mtf-controller'));
assert.ok(!registry.modules.some(m=>m.migrationState==='legacy'&&m.files.includes('src/app/legacy/fragment-005.jsfrag')));
function expectCode(candidate,code){const r=validateModuleRegistry(candidate);assert.equal(r.valid,false,'expected invalid registry: '+code);assert.ok(r.errors.some(x=>x.code===code),JSON.stringify(r.errors));}
function clone(){return JSON.parse(JSON.stringify(registry));}
{const v=clone();v.modules.push({...v.modules[0],files:[...v.modules[0].files]});expectCode(v,'MODULE_ID_DUPLICATE');}
{const v=clone();v.modules[0].files.push(registry.modules[1].files[0]);expectCode(v,'MODULE_PATH_DUPLICATE');}
{const v=clone();v.modules[0].dependsOn=['missing.module'];expectCode(v,'DEPENDENCY_NOT_FOUND');}
{const v=clone();const a=v.modules.find(x=>x.id==='core.module-contract');const b={id:'core.cycle-probe',layer:'core',files:['src/core/cycle-probe.cjs'],format:'commonjs',migrationState:'isolated-factory',dependsOn:[a.id]};a.dependsOn=[b.id];v.modules.push(b);expectCode(v,'DEPENDENCY_CYCLE');}
{const v=clone();v.modules.find(x=>x.layer==='analysis').dependsOn=['ui.future-workspace'];expectCode(v,'LAYER_DEPENDENCY_FORBIDDEN');}
{const v=clone();v.modules[0].files=['../outside.js'];expectCode(v,'MODULE_PATH_INVALID');}
for (const sourcePath of ['src/data/bybit-websocket-client.cjs','src/app/runtime/stage-b-mtf-controller.cjs']) {
  const source = fs.readFileSync(path.join(__dirname, '..', sourcePath), 'utf8');
  assert.equal(source.includes('globalThis'), false, sourcePath + ' must use explicit injected browser/clock dependencies');
}
assert.ok(registry.modules.some(m=>m.id==='ui.future-workspace-controller'&&m.dependsOn.includes('ui.application-bootstrap')));
const workspaceControllerSource=fs.readFileSync(path.join(__dirname,'..','src/app/ui/future-workspace-controller.cjs'),'utf8');
assert.equal(workspaceControllerSource.includes('globalThis'),false,'future workspace controller must use injected browser dependencies');
const scannerUiCompat=registry.modules.find(m=>m.id==='ui.scanner');
assert.equal(scannerUiCompat.migrationState,'build-only','scanner UI browser scripts are retained only as parity sources');
assert.ok(scannerUiCompat.dependsOn.includes('ui.scanner-controller'));
const scannerUiModule=registry.modules.find(m=>m.id==='ui.scanner-controller');
assert.ok(scannerUiModule&&scannerUiModule.migrationState==='isolated-factory');
assert.ok(scannerUiModule.dependsOn.includes('scanner.runtime'));
const scannerUiControllerSource=fs.readFileSync(path.join(__dirname,'..','src/app/scanner/scanner-ui-controller.cjs'),'utf8');
assert.equal(scannerUiControllerSource.includes('globalThis'),false,'scanner UI controller must use injected browser dependencies');
assert.ok(scannerUiControllerSource.includes('function unmount()'),'scanner UI controller must expose lifecycle cleanup');
assert.equal(registry.modules.filter(m=>m.migrationState==='global-compat').length,0,'standalone UMD/browser-script entries migrated');
assert.equal(registry.modules.find(m=>m.id==='ui.future-workspace').migrationState,'build-only');
// Validate a separate checkout: inventory paths must be relative to the selected root.
{
  const os=require('node:os');
  const {validateRepository}=require('../tools/validate-module-architecture.cjs');
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ca-architecture-'));
  const put=(name,body)=>{const file=path.join(tmp,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body);};
  const fixture={schemaVersion:1,architecture:'modular-monolith',modules:[
    {id:'core.fixture',layer:'core',files:['src/core/fixture.mjs'],format:'esm',migrationState:'esm-module',dependsOn:[]},
    {id:'build.fixture',layer:'build',files:['src/app/module-registry.json','src/app/build-manifest.json'],format:'json',migrationState:'build-only',dependsOn:[]}
  ]};
  try {
    put('src/app/module-registry.json',JSON.stringify(fixture));
    put('src/app/build-manifest.json',JSON.stringify({slots:{}}));
    put('src/core/fixture.mjs','export const fixture=1;');
    assert.equal(validateRepository(tmp).valid,true,'independent checkout source inventory');
    put('src/core/unregistered.mjs','export const extra=1;');
    assert.throws(()=>validateRepository(tmp),err=>err.validation.errors.some(e=>e.code==='SOURCE_FILE_UNREGISTERED'&&e.detail==='src/core/unregistered.mjs'));
    fs.unlinkSync(path.join(tmp,'src/core/unregistered.mjs'));
    fs.unlinkSync(path.join(tmp,'src/core/fixture.mjs'));
    assert.throws(()=>validateRepository(tmp),err=>err.validation.errors.some(e=>e.code==='SOURCE_FILE_MISSING'&&e.detail==='core.fixture:src/core/fixture.mjs'));
  } finally {fs.rmSync(tmp,{recursive:true,force:true});}
}
console.log('PASS module registry schema, uniqueness, dependency existence, layer direction, DAG, safe paths and explicit dependency injection');

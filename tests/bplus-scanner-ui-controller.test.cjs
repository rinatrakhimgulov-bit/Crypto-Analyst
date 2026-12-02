'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createScannerUiController}=require('../src/app/scanner/scanner-ui-controller.cjs');

class FakeAbortController {
  constructor(){this.signal={aborted:false};}
  abort(){this.signal.aborted=true;}
}
class FakeMutationObserver {
  constructor(callback){this.callback=callback;this.disconnected=false;}
  observe(){}
  disconnect(){this.disconnected=true;}
}
class FakeCustomEvent {
  constructor(type,init={}){this.type=type;this.detail=init.detail;}
}
const document={getElementById:()=>null};
const window={addEventListener(){},removeEventListener(){},dispatchEvent(){return true;}};
const controller=createScannerUiController({
  document,window,AbortController:FakeAbortController,MutationObserver:FakeMutationObserver,
  CustomEvent:FakeCustomEvent,Date,setInterval:()=>1,clearInterval:()=>{}
});
assert.deepEqual(controller.getLifecycleState(),{mounted:false,listeners:0,observers:0,abortControllers:0,intervals:0});
assert.throws(()=>createScannerUiController({}),/SCANNER_UI_CONTROLLER_DEPS/);
assert.throws(()=>controller.mount({}),/SCANNER_UI_DEPS/);
const options={
  scanner:{run:async()=>({status:'COMPLETE'}),cancel(){}},
  gate:{cooldownUntil:()=>0},
  fetchUniverse:async()=>({markets:[],asOfMs:0,eligibleCount:0}),
  isImpulseWatch:()=>false
};
assert.equal(controller.mount(options),false,'missing scanner host must fail closed');
assert.equal(controller.isMounted(),false);
assert.equal(controller.unmount(),false);
assert.deepEqual(controller.getLifecycleState(),{mounted:false,listeners:0,observers:0,abortControllers:0,intervals:0});
const source=fs.readFileSync(path.join(__dirname,'../src/app/scanner/scanner-ui-controller.cjs'),'utf8');
assert.equal(source.includes('globalThis'),false,'controller must use injected browser dependencies');
assert.ok(source.includes('SCANNER_UI_COMPAT_BLOB'));
assert.ok(source.includes('SCANNER_UI_BOOTSTRAP_COMPAT_BLOB'));
assert.ok(source.includes('@scanner-ui-body:start')&&source.includes('@scanner-ui-body:end'));
console.log('PASS scanner UI controller: explicit dependencies, fail-closed mount and lifecycle surface');

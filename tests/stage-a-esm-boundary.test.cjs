'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const {createBrowserTransportHost}=require('../src/app/runtime/browser-transport-host.mjs');
const {createStageASelfTest}=require('../src/app/runtime/stage-a-self-test.mjs');
const {createStageABoundary}=require('../tools/render-stage-a-boundary.cjs');
class First{static OPEN=1;}
class Second{static OPEN=7;constructor(url){this.url=url;}}
const calls=[],window={WebSocket:First,setTimeout:()=>calls.push('first')};
const host=createBrowserTransportHost(window);
assert.equal(host.WebSocket.OPEN,1);host.setTimeout(()=>{},1);
window.WebSocket=Second;window.setTimeout=()=>calls.push('second');
assert.equal(host.WebSocket.OPEN,7);assert.ok(new host.WebSocket('fixture') instanceof Second);host.setTimeout(()=>{},1);
assert.deepEqual(calls,['first','second']);
const render=createStageABoundary(path.resolve(__dirname,'..'));new vm.Script(render.host);
(async()=>{
 const state={selfTestRunning:false};
 const suite=createStageASelfTest({window,BybitWsClient:{state:{}},state,OKX_PREVIEW:true});
 const rejected=await suite.runAll();assert.equal(rejected.rejected,true);assert.equal(state.selfTestRunning,false);
 const locked=createStageASelfTest({window,BybitWsClient:{state:{}},state:{selfTestRunning:true},OKX_PREVIEW:false});
 assert.equal((await locked.runAll()).rejected,true);
 console.log('PASS Stage A ESM source boundary, late-bound browser transport and diagnostic admission');
})().catch(e=>{console.error(e);process.exitCode=1;});

'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const C={
  "parts": [
    "src/app/legacy/fragment-025.jsfrag",
    "src/app/legacy/fragment-026.jsfrag",
    "src/app/legacy/fragment-027.jsfrag",
    "src/app/legacy/fragment-028.jsfrag",
    "src/app/legacy/fragment-029.jsfrag",
    "src/app/legacy/fragment-030.jsfrag",
    "src/app/legacy/fragment-031.jsfrag",
    "src/app/legacy/fragment-032.jsfrag",
    "src/app/legacy/fragment-033.jsfrag",
    "src/app/legacy/fragment-034.jsfrag"
  ],
  "pins": [
    "f815e42705c788436427b9ff402f7922d78be725",
    "959e3fc3fdb4ccc83461623c9fdb48ad311b4bac",
    "7c8a3895fd8375b95b7d1b73978623990929cebf",
    "2f445d32c74ec69f92fe7eeb9251a7cd6a46cd0f",
    "5473f1bab6a4b563355f91f3bf2e452aa159002a",
    "2553f00db29a02e64703011faf185d8357ce03bf",
    "6a616d325a3dd612016d79866e1f5b642e84d69d",
    "f43cb3bba294ef8911e96e41be5157e9e8538576",
    "8daa500b07898c8383840061ddd3ab7e21cd7aa9",
    "136ed64add7424c1384e51eb768b00c1e4bc2626"
  ],
  "endMarker": "    document.querySelectorAll('#symbolSeg button').forEach(btn => {",
  "file": "src/app/runtime/stage-a-self-test.mjs",
  "deps": "window,document,navigator,Date,console,Event,DOMException,BybitAdapter,BybitWsClient,state,chart,stopPeriodicPoll,startPeriodicPoll,renderConnStatus,loadAndAnalyze,renderLivePrice,freshLiveTicker,freshLiveKline,handleLiveTicker,handleLiveKline,reapplyLiveKlineAfterRest,LIVE_TICKER_STALE_MS,LIVE_KLINE_STALE_MS,makeKey,fmtPrice,OKX_PREVIEW",
  "guard": "        if (OKX_PREVIEW) return { rejected: true, reason: 'Stage A Bybit mock suite requires the Bybit adapter', results: [], totals: { total: 0, passed: 0, failed: 0 } };",
  "hostFile": "src/app/runtime/browser-transport-host.mjs"
};

function createStageABoundary(root){
 const read=p=>fs.readFileSync(path.resolve(root,p),'utf8');
 const sources=C.parts.map((p,i)=>{const s=read(p);assert.equal(gitBlob(s),C.pins[i],'Stage A fingerprint '+p);return s;});
 const last=sources.at(-1),i=last.indexOf(C.endMarker);assert.ok(i>=0,'Stage A tail boundary');
 const raw=sources.slice(0,-1).join('')+last.slice(0,i);
 const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,'Stage A source boundary');return s.replace(a,()=>b);};
 const body=replace(replace(raw,'    window.StageASelfTest = {','    return {'),'      async runAll(opts = {}) {\n','      async runAll(opts = {}) {\n'+C.guard+'\n');
 const moduleSource=read(C.file);
 assert.equal(moduleSource,'export function createStageASelfTest({'+C.deps+'}){\n'+body+'\n}\n','Stage A extracted body parity');
 const host=read(C.hostFile);
 assert.ok(host.includes('export function createBrowserTransportHost(window)'));
 return Object.freeze({
  host:host.replace('export function ','function ')+'\nconst browserTransportHost=createBrowserTransportHost(window);\n',
  part(part,source){const n=C.parts.indexOf(part.path);if(n<0)return undefined;assert.equal(source,sources[n],'Stage A fragment drift');if(n===0)return moduleSource.replace('export function ','function ')+'\nwindow.StageASelfTest=createStageASelfTest({'+C.deps+'});\n';if(n===sources.length-1)return source.slice(i);return '\n';}
 });
}
module.exports={createStageABoundary};

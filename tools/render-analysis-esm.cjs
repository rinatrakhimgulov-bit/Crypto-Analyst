'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const ENGINES=[
  {
    "old": "src/analysis/market-regime-engine.js",
    "next": "src/analysis/market-regime-engine.mjs",
    "name": "MarketRegimeEngine",
    "factory": "createMarketRegimeEngine",
    "blob": "8bc5303ffa700a4b3fe01272137816262b056307"
  },
  {
    "old": "src/analysis/market-impulse-event-engine.js",
    "next": "src/analysis/market-impulse-event-engine.mjs",
    "name": "MarketImpulseEventEngine",
    "factory": "createMarketImpulseEventEngine",
    "blob": "5dbc1054a599028378fbf11726d8351ee3830a27"
  },
  {
    "old": "src/analysis/squeeze-engine.js",
    "next": "src/analysis/squeeze-engine.mjs",
    "name": "SqueezeEngine",
    "factory": "createSqueezeEngine",
    "blob": "dcb577d2836e6e4feca17753be6392a79f9a0201"
  }
];
const byPath=new Map(ENGINES.map(e=>[e.old,e]));
function renderAnalysisModule(root,part,source){
  const entry=byPath.get(part.path);
  if(!entry)return undefined;
  assert.equal(gitBlob(source),entry.blob,'frozen UMD fingerprint: '+entry.old);
  assert.equal(part.baseline_blob,entry.blob,'manifest fingerprint: '+entry.old);
  const old=source.trimEnd();
  const start=old.indexOf('function '+entry.factory+'(');
  assert.ok(start>=0&&old.endsWith('});'),'unexpected UMD shape: '+entry.old);
  const expected='const '+entry.name+' = ('+old.slice(start,-2)+')();\n';
  const moduleSource=fs.readFileSync(path.resolve(root,entry.next),'utf8');
  assert.equal(moduleSource,expected+'export default '+entry.name+';\n','analysis implementation drift: '+entry.next);
  return expected;
}
function renderContextAdapter(part,source){
  if(part.path!=='src/analysis/stage-b-context-adapter.js')return undefined;
  assert.equal(gitBlob(source),part.baseline_blob,'context adapter fingerprint');
  assert.equal(source.split('root.SqueezeEngine').length,2,'Squeeze dependency boundary');
  // The legacy adapter still publishes its own API; its Squeeze input is now lexical.
  return source.trim().replace('root.SqueezeEngine','SqueezeEngine');
}
module.exports={ENGINES,renderAnalysisModule,renderContextAdapter};

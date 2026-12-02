'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const {MODULES,PINS,createLegacyBoundaryRenderer}=require('../tools/render-legacy-boundaries.cjs');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
(async()=>{
 const window={};
 const current=require('../src/research/b1-self-tests.mjs');
 assert.equal(Object.hasOwn(globalThis,'B1DataContractSelfTest'),false);
 current.installB1SelfTests(window);
 const baselineWindow={};
 const context=vm.createContext({window:baselineWindow,Date,AbortController,DOMException,setTimeout,clearTimeout,console});
 const files=Object.keys(PINS);
 new vm.Script(files.slice(0,4).map(read).join('')).runInContext(context);
 for(const name of ['B1DataContractSelfTest','B1QualityValidatorSelfTest','B1MtfSelfTest']){
   const actual=await window[name].runAll(),old=await baselineWindow[name].runAll();
   assert.equal(actual.totals.failed,0,name);
   assert.deepEqual(actual.totals,JSON.parse(JSON.stringify(old.totals)),name+' baseline totals');
   assert.deepEqual(actual.results.map(x=>x.passed),Array.from(old.results,x=>x.passed),name+' baseline results');
   console.log(name+': '+actual.totals.passed+'/'+actual.totals.total+' PASS');
 }
 const emit=createLegacyBoundaryRenderer(root);
 for(const p of files)assert.equal(typeof emit({path:p},read(p)),'string');
 const {fmtPrice,fmtUtc}=require('../src/core/market-format.mjs');
 assert.equal(fmtPrice(NaN),'—');assert.equal(fmtUtc(0),'1970-01-01 00:00 UTC');
 const policies=require('../src/app/analysis/b2-policies.mjs');
 assert.equal(policies.B2_POLICY_A.b1_contract_version,require('../src/data/b1-data-contract.mjs').B1DataContract.VERSION);
 assert.equal(policies.B7_POLICY.b2c_engine_version,require('../src/analysis/b2c-swing-structure-engine.mjs').default.ENGINE_VERSION);
 console.log('PASS B1 native ESM contract, quality, MTF, analytical policy and formatting boundaries');
})().catch(e=>{console.error(e);process.exitCode=1;});

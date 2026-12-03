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
 // Native 5M validation uses real OKX normalization and existing mandatory B1 checks.
 const A=require('../src/data/okx-rest-adapter.mjs').default,{B1DataContract}=require('../src/data/b1-data-contract.mjs'),{B1QualityValidator,B1_QUALITY_POLICY}=require('../src/data/b1-quality-validator.mjs');
 const S=300000,now=1000*S+2000,boundary=1000*S,inst='BTC-USDT-SWAP';
 const rows=Array.from({length:101},(_,i)=>[String(boundary-i*S),'100','102','98','101','10','1','101',i?'1':'0']);
 const request=async p=>{const u=new URL('https://www.okx.com'+p);return {code:'0',data:p.includes('/time')?[{ts:String(now)}]:p.includes('/ticker')?[{instId:inst,instType:'SWAP',last:'101',ts:String(now)}]:rows.filter(x=>!u.searchParams.get('after')||Number(x[0])<Number(u.searchParams.get('after'))).slice(0,Number(u.searchParams.get('limit')))};};
 const raw5=await A.fetchSnapshot('BTCUSDT','5',{limit:100,now:()=>now,request});const d5=B1DataContract.fromOkxSnapshot(raw5),s5=B1DataContract.toSnapshot(d5),q5=B1QualityValidator.validate(s5,B1_QUALITY_POLICY,now).report;
 assert.equal(d5.interval,'5');assert.equal(q5.status,'VALID',JSON.stringify(q5.reasons));assert.equal(s5.candles_by_timeframe['5m'].length,100);assert.equal(s5.forming_candle_by_timeframe['5m'].closed_state,'OPEN');
 const bad=structuredClone(s5);bad.candles_by_timeframe['5m'][0].source_reference.provider_confirmed=false;assert.equal(B1QualityValidator.validate(bad,B1_QUALITY_POLICY,now).report.status,'INVALID');
 const emit=createLegacyBoundaryRenderer(root);
 for(const p of files)assert.equal(typeof emit({path:p},read(p)),'string');
 const {fmtPrice,fmtUtc}=require('../src/core/market-format.mjs');
 assert.equal(fmtPrice(NaN),'—');assert.equal(fmtUtc(0),'1970-01-01 00:00 UTC');
 const policies=require('../src/app/analysis/b2-policies.mjs');
 assert.equal(policies.B2_POLICY_A.b1_contract_version,require('../src/data/b1-data-contract.mjs').B1DataContract.VERSION);
 assert.equal(policies.B7_POLICY.b2c_engine_version,require('../src/analysis/b2c-swing-structure-engine.mjs').default.ENGINE_VERSION);
 console.log('PASS B1 native ESM contract, quality, MTF, analytical policy and formatting boundaries');
})().catch(e=>{console.error(e);process.exitCode=1;});

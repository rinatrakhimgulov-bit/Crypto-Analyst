'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {createBasicAnalyticsEngine}=require('../src/app/analysis/basic-analytics-engine.cjs');
const root=path.resolve(__dirname,'..');
const frozen=fs.readFileSync(path.join(root,'CryptoAnalyst_StageA_S6_updated.html'),'utf8');
const start=frozen.indexOf('    // 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО (ЭТАП 1)');
const end=frozen.indexOf('    // 3. ВИЗУАЛИЗАЦИЯ НА CANVAS',start);
assert.ok(start>=0&&end>start,'baseline engine boundaries');
const fStart=frozen.indexOf('    function fmtPrice(p) {',end);
const fEnd=frozen.indexOf('    function fmtUtc(ts) {',fStart);
assert.ok(fStart>=0&&fEnd>fStart);
const fmtPrice=vm.runInNewContext(frozen.slice(fStart,fEnd)+'\nfmtPrice');
const deps={B1QualityValidator:{VERSION:'test-validator'},B1_QUALITY_POLICY:{version:'test-policy'},fmtPrice};
const old=vm.runInNewContext(frozen.slice(start,end)+'\nBasicAnalyticsEngine',deps);
const engine=createBasicAnalyticsEngine(deps);
assert.throws(()=>createBasicAnalyticsEngine({}),/dependencies/);
function dataset(direction,n=240,vol=200){
  const closedCandles=Array.from({length:n},(_,i)=>{
    const close=1000+direction*i;
    return {ts:i*3600000,closeTs:(i+1)*3600000,open:close,high:close+2,low:close-2,close,volume:i===n-1?vol:100,turnover:null};
  });
  const candles=closedCandles.map(c=>({open_time_ms:c.ts,close_time_ms:c.closeTs,open:c.open,high:c.high,low:c.low,close:c.close,volume_base:c.volume,volume_quote:null}));
  return {interval:'60',closedCandles,canonicalSnapshot:{snapshot_id:'fixture',candles_by_timeframe:{'1h':candles}},qualityReport:{snapshot_id:'fixture',validator_version:deps.B1QualityValidator.VERSION,policy_version:deps.B1_QUALITY_POLICY.version,status:'VALID',reasons:[]},prices:{lastClosedPrice:closedCandles.at(-1)?.close??null,currentMarketPrice:closedCandles.at(-1)?.close??null}};
}
const cases=[
  ['rising',dataset(1),'LONG'],['falling',dataset(-1),'SHORT'],['flat',dataset(0),'WAIT'],
  ['low volume',dataset(1,240,10),'WAIT'],['short series',dataset(1,1),'WAIT'],
  ['missing dataset',null,'WAIT'],
  ['invalid quality',{...dataset(1),qualityReport:{...dataset(1).qualityReport,status:'INVALID'}},'WAIT'],
  ['wrong snapshot',{...dataset(1),qualityReport:{...dataset(1).qualityReport,snapshot_id:'other'}},'WAIT'],
  ['wrong candle',{...dataset(1),prices:{lastClosedPrice:1}},'WAIT']
];
for(const [name,input,expected] of cases){
  const before=structuredClone(input);
  const oldResult=structuredClone(old.analyze(input));
  const result=engine.analyze(input);
  assert.deepStrictEqual(result,oldResult,name);
  assert.equal(result.decision,expected,name+' decision');
  assert.deepStrictEqual(input,before,name+' input mutated');
}
for(const [method,args] of [['calcEMA',[[1,2,3,4],2]],['calcATR',[dataset(1,20).closedCandles,14]],['findSwings',[dataset(0,20).closedCandles,3,3]]]){
  assert.deepStrictEqual(engine[method](...args),structuredClone(old[method](...args)),method);
}
const other=createBasicAnalyticsEngine(deps);
engine.volConfirmationThreshold=5;
assert.equal(other.volConfirmationThreshold,1,'instance isolation');
assert.equal(other.analyze(dataset(1)).decision,'LONG');
assert.equal(engine.analyze(dataset(1)).decision,'WAIT');
console.log('PASS isolated BasicAnalyticsEngine: 9 decision fixtures, 3 calculation comparisons, dependency validation and instance isolation');

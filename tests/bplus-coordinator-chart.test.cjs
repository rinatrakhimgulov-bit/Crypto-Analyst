'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {createB2AnalysisCoordinator}=require('../src/app/analysis/b2-analysis-coordinator.cjs');
const {createCandleChartClass}=require('../src/app/chart/candle-chart.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','CryptoAnalyst_StageA_S6_updated.html'),'utf8');
const readBody=(a,b)=>{const i=html.indexOf(a), j=html.indexOf(b,i);assert.ok(i>=0&&j>i);return html.slice(i,j);};
const coordBody=readBody('    function runB2Analysis(dataset) {','    // 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО');
const chartBody=readBody('    // 3. ВИЗУАЛИЗАЦИЯ НА CANVAS','    // 4. УПРАВЛЕНИЕ СОСТОЯНИЕМ');
const fmtBody=readBody('    function fmtPrice(p) {','    function fmtUtc(ts) {');
const fmtPrice=vm.runInNewContext(fmtBody+'\nfmtPrice');
const clone=value=>structuredClone(value);
const engineNames=["B2CausalSwingEngine","StageBMultiScaleSwings","B2BSwingSequenceEngine","B2HTrendlineEngine","B2CSwingStructureEngine","B2DSupportResistanceEngine","B2EBreakoutRetestEngine","B2DZoneContextEngine","StageBZoneRelevance","StageBLevelHeatmap","StageBAnchoredVwap","B2EBreakoutQualityEngine","MarketRegimeEngine","MarketImpulseEventEngine","B2GChartProjectionEngine","B7ExplainableSetupEngine","ShadowDecisionEngine","EntryReadinessEngine","CausalEvidencePipeline","TechnicalVisionEngine"];
const policyNames=["B2_POLICY_A","B2_POLICY_B","B2_POLICY_C","B2_POLICY_D","B2_POLICY_E","B2D_ZONE_CONTEXT_POLICY","B1_QUALITY_POLICY","B2E_BREAKOUT_QUALITY_POLICY","MARKET_REGIME_POLICY","MARKET_IMPULSE_POLICY","B2_POLICY_G","B7_POLICY"];
function makeDeps(trace, faults={}){
  const deps={};
  for(const name of engineNames){
    deps[name]={analyze(...args){
      trace.push([name,...args.map(a=>typeof a==='function'?'[function]':clone(a))]);
      if(faults[name]==='throw')throw new Error('injected '+name);
      if(faults[name]==='block')return {status:'BLOCKED',admission:{reasons:[{code:'INJECTED'}]}};
      return {status:'VALID',engine_version:name,policy_version:'fixture-policy',fixture:name};
    }};
  }
  for(const name of policyNames)deps[name]={version:name,finality_safety_lag_ms:500};
  deps.B1_FINALITY_SAFETY_LAG_MS=500;
  deps.medianB2=values=>values.length?values[Math.floor(values.length/2)]:null;
  deps.avwapChartSession={update(arg){trace.push(['avwapChartSession',clone(arg)]);if(faults.avwapChartSession==='throw')throw new Error('session');return {status:'VALID',anchors:[]};}};
  return deps;
}
function dataset(){return {interval:'60',canonicalSnapshot:{snapshot_id:'fixture',analysis_as_of_ms:1000,contract_version:'fixture-contract',canonical_symbol:'BTCUSDT',candles_by_timeframe:{'1h':[{close:100},{close:101}]}},qualityReport:{status:'VALID',validator_version:'fixture-validator',policy_version:'fixture-policy'}};}
const blockedData=dataset();blockedData.qualityReport.status='STALE';
const cases=[
  ['valid',dataset(),{},'VALID'],
  ['missing',null,{},'BLOCKED','B1'],
  ['quality',blockedData,{},'BLOCKED','B1'],
  ['A blocked',dataset(),{B2CausalSwingEngine:'block'},'BLOCKED','B2-A'],
  ['B blocked',dataset(),{B2BSwingSequenceEngine:'block'},'BLOCKED','B2-B'],
  ['C blocked',dataset(),{B2CSwingStructureEngine:'block'},'BLOCKED','B2-C'],
  ['D blocked',dataset(),{B2DSupportResistanceEngine:'block'},'BLOCKED','B2-D'],
  ['E blocked',dataset(),{B2EBreakoutRetestEngine:'block'},'BLOCKED','B2-E'],
  ['G blocked',dataset(),{B2GChartProjectionEngine:'block'},'BLOCKED','B2-G'],
  ['H runtime',dataset(),{B2HTrendlineEngine:'throw'},'VALID'],
  ['B7 runtime',dataset(),{B7ExplainableSetupEngine:'throw'},'VALID'],
  ['AVWAP runtime',dataset(),{avwapChartSession:'throw'},'VALID'],
  ['diagnostic runtime',dataset(),{StageBMultiScaleSwings:'throw',StageBZoneRelevance:'throw',StageBLevelHeatmap:'throw',StageBAnchoredVwap:'throw'},'VALID'],
];
assert.throws(()=>createB2AnalysisCoordinator({}),/dependencies/);
for(const [label,input,faults,status,stage] of cases){
  const oldTrace=[],newTrace=[];
  const old=vm.runInNewContext(coordBody+'\nrunB2Analysis',makeDeps(oldTrace,faults));
  const next=createB2AnalysisCoordinator(makeDeps(newTrace,faults));
  const before=clone(input), oldResult=clone(old(input)), result=next(input);
  assert.deepStrictEqual(clone(result),oldResult,label+' output');
  assert.deepStrictEqual(newTrace,oldTrace,label+' call order and arguments');
  assert.deepStrictEqual(input,before,label+' input mutation');
  assert.equal(result.status,status,label);
  if(stage)assert.equal(result.stage,stage,label);
  if(label==='valid')assert.ok(newTrace.some(([n])=>n==='TechnicalVisionEngine'));
  if(label==='H runtime')assert.equal(result.trendlines.status,'BLOCKED');
  if(label==='B7 runtime')assert.equal(result.entryReadiness,null);
  if(label==='AVWAP runtime')assert.equal(result.avwap.status,'BLOCKED');
}
console.log('PASS B2 coordinator: '+cases.length+' baseline comparisons with mocked dependency call traces and failure paths');

function chartHost(){
  const trace=[],windowEvents=new Map(),canvasEvents=new Map();
  const context=new Proxy({},{
    get(target,key){if(key in target)return target[key];if(key==='measureText')return text=>({width:String(text).length*6});return (...args)=>trace.push(['draw',String(key),...clone(args)]);},
    set(target,key,value){target[key]=value;trace.push(['style',String(key),clone(value)]);return true;}
  });
  const window={devicePixelRatio:2,addEventListener:(name,fn)=>windowEvents.set(name,fn)};
  const canvas={clientWidth:360,clientHeight:250,width:0,height:0,getContext:()=>context,
    getBoundingClientRect:()=>({left:0,top:0,width:360,height:250}),
    addEventListener:(name,fn)=>canvasEvents.set(name,fn)};
  return {trace,window,canvas,windowEvents,canvasEvents};
}
function candle(i,confirmed=true){const c=100+i;return {ts:i*3600000,open:c,high:c+2,low:c-2,close:c+1,volume:10,turnover:100,confirmed};}
const state=c=>clone({candles:c.candles,closedCount:c.closedCount,marketPrice:c.marketPrice,displayMode:c.displayMode,displayLayers:c.displayLayers,visibleCount:c.visibleCount,offsetFromEnd:c.offsetFromEnd,isDragging:c.isDragging});
function exercise(host,Class){
  const chart=new Class(host.canvas);
  const closed=Array.from({length:100},(_,i)=>candle(i));
  const initial=[...closed,candle(100,false)],before=clone(initial);
  const out=[];
  chart.setData(initial,closed.length,null,201);
  out.push(chart.setDisplayMode('structure'),chart.setDisplayLayer('avwap',true),chart.setDisplayLayer('bad',true));
  out.push(chart.updateFormingCandleFromTicker(204),chart.updateFormingCandleFromTicker(-1));
  assert.deepStrictEqual(initial,before,'source candles changed');
  assert.deepStrictEqual(clone(chart.candles.slice(0,100)),closed,'closed candles changed');
  out.push(chart.updateMarketPrice(205),chart.updateMarketPrice(0));
  const last=clone(chart.candles.at(-1));
  out.push(chart.upsertLiveCandle({...last,confirmed:true},3600000).status);
  out.push(chart.updateFormingCandleFromTicker(207));
  out.push(chart.upsertLiveCandle(candle(101,false),3600000).status);
  out.push(chart.upsertLiveCandle(candle(103,false),3600000).status);
  out.push(chart.upsertLiveCandle(candle(99),3600000).status);
  host.canvasEvents.get('wheel')({deltaY:-1,clientX:160,preventDefault(){}});
  host.canvasEvents.get('mousedown')({clientX:100});
  host.windowEvents.get('mousemove')({clientX:160});
  host.windowEvents.get('mouseup')({});
  out.push(state(chart));
  chart.resetView();out.push(state(chart));
  assert.equal(host.canvas.width,720);
  return {out:clone(out),trace:host.trace};
}
const oldHost=chartHost(),newHost=chartHost();
const oldClass=vm.runInNewContext(chartBody+'\nCandleChart',{window:oldHost.window,fmtPrice});
const NewClass=createCandleChartClass({window:newHost.window,fmtPrice});
assert.throws(()=>createCandleChartClass(),/dependencies/);
const oldResult=exercise(oldHost,oldClass),newResult=exercise(newHost,NewClass);
assert.deepStrictEqual(newResult,oldResult,'chart state and canvas draw trace');
assert.deepStrictEqual(newResult.out.slice(0,12),[true,true,false,true,false,true,false,'updated',false,'appended','gap','older']);
assert.ok(newResult.trace.length>100,'expected actual draw commands');
console.log('PASS isolated chart: baseline state, draw trace, layer toggles, forming/closed candles, WS updates and mouse interaction');

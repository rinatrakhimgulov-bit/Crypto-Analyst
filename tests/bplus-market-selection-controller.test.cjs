'use strict';
const assert=require('node:assert/strict');
const {createMarketSelectionController}=require('../src/app/runtime/market-selection-controller.cjs');
function setup(okxPreview=false){
 const state={symbol:'BTCUSDT',interval:'240'},events=[];
 const controller=createMarketSelectionController({
  state,chart:{resetView:()=>events.push('chart.reset')},
  resetStageBMtf:()=>events.push('mtf.reset'),
  loadAndAnalyze:instrumentSwitch=>events.push(['load',instrumentSwitch]),
  okxPreview,
  okxTicker:{start:(symbol,interval)=>events.push(['okx.start',symbol,interval])},
  bybitWsClient:{setSubscription:(symbol,interval)=>events.push(['bybit.subscribe',symbol,interval])}
 });
 return {state,events,controller};
}
{
 const {state,events,controller}=setup(false);
 assert.equal(controller.select('BTCUSDT','240'),false,'same selection is a no-op');
 assert.equal(controller.select('BTC/USDT','240'),false,'non-canonical symbol is rejected');
 assert.equal(controller.select('SOLUSDT','15'),false,'unsupported timeframe is rejected');
 assert.deepEqual(events,[]);assert.deepEqual(state,{symbol:'BTCUSDT',interval:'240'});
 assert.equal(controller.select('ETHUSDT','60'),true);
 assert.deepEqual(state,{symbol:'ETHUSDT',interval:'60'});
 assert.deepEqual(events,['mtf.reset',['bybit.subscribe','ETHUSDT','60'],'chart.reset',['load',true]]);
 events.length=0;
 assert.equal(controller.select('ETHUSDT','D'),true,'timeframe-only change is accepted');
 assert.deepEqual(events,[['bybit.subscribe','ETHUSDT','D'],'chart.reset',['load',true]],'timeframe-only change must not reset symbol-scoped MTF context');
}
{
 const {state,events,controller}=setup(true);
 assert.equal(controller.select('SOLUSDT','240'),true);
 assert.deepEqual(state,{symbol:'SOLUSDT',interval:'240'});
 assert.deepEqual(events,['mtf.reset','chart.reset',['load',true],['okx.start','SOLUSDT','240']]);
 assert.ok(!events.some(x=>Array.isArray(x)&&x[0]==='bybit.subscribe'),'OKX selection must not touch the blocked Bybit transport');
}
assert.throws(()=>createMarketSelectionController({}),/MARKET_SELECTION_DEPS/);
assert.throws(()=>createMarketSelectionController({state:{symbol:'BTCUSDT',interval:'240'},chart:{resetView(){}},resetStageBMtf(){},loadAndAnalyze(){},okxPreview:true}),/MARKET_SELECTION_DEPS/);
console.log('PASS market selection controller: identity, timeframe, MTF reset scope, OKX/Bybit transport routing and fail-closed dependencies');

{const {state,controller,events}=setup(true);assert.equal(controller.select('BTCUSDT','5'),true);assert.equal(state.interval,'5');assert.deepEqual(events,['chart.reset',['load',true],['okx.start','BTCUSDT','5']]);}
{const {controller}=setup(false);assert.equal(controller.select('BTCUSDT','5'),false);}

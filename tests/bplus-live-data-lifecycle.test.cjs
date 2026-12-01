'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createLiveDataLifecycle}=require('../src/app/runtime/live-data-lifecycle.cjs');

const legacy=fs.readFileSync(require.resolve('../src/app/legacy/fragment-022-after-state.jsfrag'),'utf8');
const moduleSource=fs.readFileSync(require.resolve('../src/app/runtime/live-data-lifecycle.cjs'),'utf8');
const originalStart=legacy.indexOf('    const LIVE_TICKER_STALE_MS = 10000;');
const originalEnd=legacy.indexOf("\n\n    const chart = new CandleChart(document.getElementById('chartCanvas'));",originalStart);
const compat=moduleSource.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
assert.ok(originalStart>=0&&originalEnd>originalStart&&compat,'lifecycle parity markers');
assert.equal(compat[1].trim(),legacy.slice(originalStart,originalEnd).trim(),'lifecycle implementation must remain byte-equivalent to the legacy body');

function harness({okx=false}={}) {
  let now=100000,sequence=0;
  const timers=new Map(),calls=[],logs=[];
  const setTimeout=(fn,ms)=>{const id=++sequence;timers.set(id,{fn,ms,repeat:false});return id;};
  const setInterval=(fn,ms)=>{const id=++sequence;timers.set(id,{fn,ms,repeat:true});return id;};
  const clear=(id)=>timers.delete(id);
  const fire=(id)=>{const timer=timers.get(id);if(!timer)return false;if(!timer.repeat)timers.delete(id);timer.fn();return true;};
  const elements=new Map();
  const document={getElementById(id){if(!elements.has(id))elements.set(id,{textContent:'',className:''});return elements.get(id);}};
  const wsState={status:'open',connGen:1,recoveryGen:2,confirmedTopics:new Set(['tickers.BTCUSDT','kline.240.BTCUSDT']),tickerBySymbol:new Map([['BTCUSDT',{ready:true,state:{markPrice:'101',indexPrice:'100'}}]])};
  const state={symbol:'BTCUSDT',interval:'240',snapshotsByKey:new Map(),liveTicker:null,liveKline:null,liveTickerTimer:null,liveReconcileTimer:null,lastConfirmedCandleKey:null,lastCandleUpdate:{status:'not-tested',atMs:null},timerId:null};
  state.snapshotsByKey.set('BTCUSDT:240',{dataset:{prices:{tickerLastPrice:100,currentMarketPrice:100,currentPriceSource:'OKX REST ticker'},tickerStatus:{timeMs:90000}}});
  const chart={candles:[{ts:0,open:90,high:100,low:80,close:90}],closedCount:0,lastPrice:null,formingPrice:null,upserted:null,
    updateMarketPrice(price){this.lastPrice=price;},
    updateFormingCandleFromTicker(price){this.formingPrice=price;return true;},
    upsertLiveCandle(candle,step){this.upserted={candle,step};return {status:'updated'};}
  };
  const okxTicker={status:()=> 'LIVE',fresh:(symbol,interval,after)=>({symbol,interval,lastPrice:123.45,receivedAtMs:now,providerEventTimeMs:now,after})};
  class FakeDate { static now(){return now;} }
  const api=createLiveDataLifecycle({
    state,makeKey:(symbol,interval)=>symbol+':'+interval,document,OKX_PREVIEW:okx,okxTicker:okx?okxTicker:null,
    BybitWsClient:{state:wsState},BybitAdapter:{intervalToMs:()=>14400000},fmtPrice:value=>Number(value).toFixed(2),
    B1_FINALITY_SAFETY_LAG_MS:3000,POLL_INTERVAL_MS:30000,loadAndAnalyze:(...args)=>calls.push(args),
    Date:FakeDate,setTimeout,clearTimeout:setTimeout?clear:undefined,setInterval,clearInterval:clear,
    console:{info:(...args)=>logs.push(args)}
  });
  api.setChart(chart);
  return {api,state,chart,wsState,timers,calls,logs,elements,fire,setNow:value=>{now=value;},now:()=>now};
}

{
  const h=harness();
  const item={symbol:'BTCUSDT',lastPrice:102,receivedAtMs:h.now(),providerEventTimeMs:h.now(),connGen:1,recoveryGen:2};
  h.state.liveTicker=item;
  assert.equal(h.api.freshLiveTicker(),item,'fresh ticker admitted only for current confirmed stream');
  h.setNow(h.now()+10001);
  assert.equal(h.api.freshLiveTicker(),null,'stale ticker rejected');
  h.setNow(100000);
  h.state.liveTicker={...item,connGen:0};
  assert.equal(h.api.freshLiveTicker(),null,'old connection generation rejected');
  h.state.liveTicker={...item};
  h.wsState.confirmedTopics.delete('tickers.BTCUSDT');
  assert.equal(h.api.freshLiveTicker(),null,'unconfirmed ticker subscription rejected');
}
{
  const h=harness();
  const event={symbol:'BTCUSDT',lastPrice:105,receivedAtMs:h.now(),providerEventTimeMs:h.now(),connGen:1,recoveryGen:2};
  h.api.handleLiveTicker(event);
  assert.equal(h.state.liveTicker,event);
  assert.equal(h.chart.lastPrice,105);
  assert.equal(h.chart.formingPrice,105);
  assert.equal(h.state.lastCandleUpdate.status,'UPDATED');
  assert.equal(h.elements.get('livePrice').textContent,'105.00');
  assert.match(h.elements.get('priceSourceLabel').textContent,/Bybit WS Last/);
  assert.ok(h.state.liveTickerTimer);
  assert.equal(h.timers.get(h.state.liveTickerTimer).ms,10025);
}
{
  const h=harness();
  h.api.scheduleLiveRestReconciliation(25,'symbol-switch');
  const staleTimer=h.state.liveReconcileTimer;
  h.state.symbol='ETHUSDT';
  h.fire(staleTimer);
  assert.equal(h.calls.length,0,'stale symbol reconciliation discarded');
  h.state.symbol='BTCUSDT';
  h.api.scheduleLiveRestReconciliation(25,'confirmed');
  h.fire(h.state.liveReconcileTimer);
  assert.deepEqual(h.calls,[[false]]);
}
{
  const h=harness();
  const candle={ts:0,open:90,high:105,low:88,close:103,volume:12,turnover:1200,confirmed:true};
  h.api.handleLiveKline({symbol:'BTCUSDT',interval:'240',connGen:1,recoveryGen:2,valid:true,candle,providerEventTimeMs:100001,receivedAtMs:h.now()});
  assert.equal(h.state.liveKline.candle,candle);
  assert.equal(h.chart.upserted.step,14400000);
  assert.equal(h.state.lastConfirmedCandleKey,'BTCUSDT:240:0');
  assert.ok(h.state.liveReconcileTimer,'confirmed candle schedules REST reconciliation');
  assert.equal(h.timers.get(h.state.liveReconcileTimer).ms,3250);
}
{
  const h=harness();
  const live={symbol:'BTCUSDT',interval:'240',candle:{ts:0},providerEventTimeMs:100001,receivedAtMs:h.now(),connGen:1,recoveryGen:2};
  h.state.liveKline=live;
  assert.equal(h.api.freshLiveKline(),live);
  assert.equal(h.api.freshLiveKline('BTCUSDT','240',{providerServerTimeMs:100001}),null,'REST snapshot wins when its provider time is equal/newer');
  assert.equal(h.state.liveKline,null);
}
{
  const h=harness();
  h.api.startPeriodicPoll();
  const id=h.state.timerId;
  assert.ok(h.timers.has(id));
  h.fire(id);
  assert.deepEqual(h.calls,[[false]]);
  h.api.stopPeriodicPoll();
  assert.equal(h.state.timerId,null);
  assert.equal(h.timers.has(id),false);
}
{
  const h=harness();
  h.state.liveTickerTimer=setTimeout(()=>{},10);
  h.state.liveReconcileTimer=setTimeout(()=>{},20);
  h.state.liveTicker={symbol:'BTCUSDT'};
  h.state.liveKline={symbol:'BTCUSDT'};
  h.api.clearLiveDataState();
  assert.equal(h.state.liveTickerTimer,null);
  assert.equal(h.state.liveReconcileTimer,null);
  assert.equal(h.state.liveTicker,null);
  assert.equal(h.state.liveKline,null);
  assert.equal(h.elements.get('liveDiagnostics').textContent,'Live-проверка: ожидание нового потока');
}
{
  const h=harness({okx:true});
  assert.equal(h.api.freshLiveTicker().lastPrice,123.45);
  h.api.renderLivePrice();
  assert.equal(h.elements.get('livePrice').textContent,'123.45');
  assert.match(h.elements.get('priceSourceLabel').textContent,/OKX WS Last/);
  h.api.renderLiveDiagnostics();
  assert.match(h.elements.get('liveDiagnostics').textContent,/OKX WS/);
}
console.log('PASS live-data lifecycle parity, ticker freshness, live forming candle, REST reconciliation, kline finality, polling cleanup and OKX path');

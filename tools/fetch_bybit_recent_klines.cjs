'use strict';

const fs = require('node:fs');
const path = require('node:path');

const BASE_URL = process.env.BYBIT_API_BASE || 'https://api.bybit.com';
const OUT_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const WARMUP_BARS = 260;
const SERIES = [
  { symbol: 'BTCUSDT', timeframe: '1h', interval: '60', step_ms: 3600000, target_bars: 720 },
  { symbol: 'BTCUSDT', timeframe: '4h', interval: '240', step_ms: 14400000, target_bars: 360 },
  { symbol: 'BTCUSDT', timeframe: '1d', interval: 'D', step_ms: 86400000, target_bars: 400 },
  { symbol: 'ETHUSDT', timeframe: '1h', interval: '60', step_ms: 3600000, target_bars: 720 },
  { symbol: 'ETHUSDT', timeframe: '4h', interval: '240', step_ms: 14400000, target_bars: 360 },
  { symbol: 'ETHUSDT', timeframe: '1d', interval: 'D', step_ms: 86400000, target_bars: 400 }
];

function assert(condition, message) { if (!condition) throw new Error(message); }
function mapKlineRows(list, stepMs, serverTimeMs) {
  assert(Array.isArray(list), 'BYBIT_KLINE_LIST_INVALID');
  return list.map(row => {
    assert(Array.isArray(row) && row.length >= 7, 'BYBIT_KLINE_ROW_INVALID');
    const openTime = Number(row[0]);
    const values = row.slice(1, 7).map(Number);
    assert(Number.isSafeInteger(openTime) && values.every(Number.isFinite), 'BYBIT_KLINE_VALUE_INVALID');
    return {
      open_time_ms: openTime, close_time_ms: openTime + stepMs,
      open: values[0], high: values[1], low: values[2], close: values[3],
      volume_base: values[4], volume_quote: values[5]
    };
  }).filter(row => row.close_time_ms + 500 <= serverTimeMs)
    .sort((a,b) => a.open_time_ms - b.open_time_ms);
}
function validateRows(rows, expectedCount, stepMs, label) {
  assert(rows.length >= expectedCount, label + '_INSUFFICIENT_CLOSED_ROWS:' + rows.length + '/' + expectedCount);
  const seen = new Set();
  for (let i=0;i<rows.length;i++) {
    const c=rows[i];
    assert(c.open_time_ms % stepMs === 0, label + '_OFF_GRID:' + c.open_time_ms);
    assert(!seen.has(c.open_time_ms), label + '_DUPLICATE:' + c.open_time_ms);
    seen.add(c.open_time_ms);
    assert([c.open,c.high,c.low,c.close,c.volume_base,c.volume_quote].every(Number.isFinite),label+'_NON_FINITE');
    assert(c.open>0&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high),label+'_OHLC_INVALID');
    if(i) assert(c.open_time_ms-rows[i-1].open_time_ms===stepMs,label+'_GAP:'+(rows[i-1].open_time_ms)+'->'+c.open_time_ms);
  }
  return rows.slice(-expectedCount);
}
async function fetchJson(url) {
  let lastError;
  for(let attempt=0;attempt<4;attempt++){
    try{
      const response=await fetch(url,{headers:{'User-Agent':'Crypto-Analyst-Research-Replay/1.0','Accept':'application/json'},signal:AbortSignal.timeout(20000)});
      if(!response.ok) throw new Error('HTTP_'+response.status);
      const data=await response.json();
      if(data.retCode!==0) throw new Error('BYBIT_'+data.retCode+':'+data.retMsg);
      return data;
    }catch(error){
      lastError=error;
      if(attempt===3)break;
      await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
  }
  throw lastError;
}
async function fetchSeries(series) {
  const expected=WARMUP_BARS+series.target_bars;
  const now=Date.now();
  const start=Math.floor((now-expected*series.step_ms)/series.step_ms)*series.step_ms;
  const params=new URLSearchParams({
    category:'linear',symbol:series.symbol,interval:series.interval,
    start:String(start),end:String(now),limit:'1000'
  });
  const url=BASE_URL+'/v5/market/kline?'+params.toString();
  const data=await fetchJson(url);
  const serverTime=Number(data.time);
  assert(Number.isSafeInteger(serverTime)&&serverTime>0,'BYBIT_SERVER_TIME_INVALID');
  const rows=mapKlineRows(data.result.list,series.step_ms,serverTime);
  const selected=validateRows(rows,expected,series.step_ms,series.symbol+'_'+series.timeframe);
  const filename=series.symbol+'_'+({ '1h':'60','4h':'240','1d':'D' }[series.timeframe])+'.csv';
  const header='open_time,open,high,low,close,volume,turnover';
  const lines=selected.map(r=>[
    r.open_time_ms,r.open,r.high,r.low,r.close,r.volume_base,r.volume_quote
  ].join(','));
  fs.writeFileSync(path.join(OUT_DIR,filename),header+'\n'+lines.join('\n')+'\n');
  return {
    symbol:series.symbol,timeframe:series.timeframe,interval:series.interval,
    expected_rows:expected,actual_rows:selected.length,
    start:new Date(selected[0].open_time_ms).toISOString(),
    end:new Date(selected[selected.length-1].close_time_ms).toISOString(),
    server_time:new Date(serverTime).toISOString(),source:BASE_URL+'/v5/market/kline'
  };
}
async function main(){
  fs.mkdirSync(OUT_DIR,{recursive:true});
  const metadata={source:'Bybit V5 public market kline API',category:'linear',
    market_type:'USDT linear perpetual',warmup_bars:WARMUP_BARS,
    captured_at:new Date().toISOString(),series:[]};
  for(const series of SERIES){
    const result=await fetchSeries(series);
    metadata.series.push(result);
    process.stdout.write(JSON.stringify(result)+'\n');
    await new Promise(resolve=>setTimeout(resolve,150));
  }
  fs.writeFileSync(path.join(OUT_DIR,'metadata.json'),JSON.stringify(metadata,null,2)+'\n');
  process.stdout.write('Wrote '+metadata.series.length+' verified series to '+OUT_DIR+'\n');
}
if(require.main===module){main().catch(error=>{process.stderr.write((error&&error.stack)||String(error));process.exitCode=1;});}
module.exports={mapKlineRows,validateRows,SERIES,WARMUP_BARS};

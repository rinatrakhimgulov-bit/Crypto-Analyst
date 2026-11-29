'use strict';

const fs=require('node:fs');
const path=require('node:path');

const BASE_URLS=(process.env.BINANCE_FAPI_BASES||'https://fapi.binance.com,https://fapi1.binance.com,https://fapi2.binance.com,https://fapi3.binance.com,https://fapi4.binance.com').split(',').map(x=>x.trim()).filter(Boolean);
const OUT_DIR=process.env.SHADOW_REPLAY_DATA_DIR||'shadow_recent_data';
const WARMUP_BARS=260;
const SERIES=[
  {symbol:'BTCUSDT',timeframe:'1h',interval:'1h',step_ms:3600000,target_bars:720},
  {symbol:'BTCUSDT',timeframe:'4h',interval:'4h',step_ms:14400000,target_bars:360},
  {symbol:'BTCUSDT',timeframe:'1d',interval:'1d',step_ms:86400000,target_bars:400},
  {symbol:'ETHUSDT',timeframe:'1h',interval:'1h',step_ms:3600000,target_bars:720},
  {symbol:'ETHUSDT',timeframe:'4h',interval:'4h',step_ms:14400000,target_bars:360},
  {symbol:'ETHUSDT',timeframe:'1d',interval:'1d',step_ms:86400000,target_bars:400}
];
function assert(condition,message){if(!condition)throw new Error(message);}
function mapKlineRows(list,stepMs,serverTimeMs){
  assert(Array.isArray(list),'BINANCE_KLINE_LIST_INVALID');
  return list.map(row=>{
    assert(Array.isArray(row)&&row.length>=8,'BINANCE_KLINE_ROW_INVALID');
    const openTime=Number(row[0]),closeTime=Number(row[6]);
    const values=[row[1],row[2],row[3],row[4],row[5],row[7]].map(Number);
    assert(Number.isSafeInteger(openTime)&&Number.isSafeInteger(closeTime)&&values.every(Number.isFinite),'BINANCE_KLINE_VALUE_INVALID');
    assert(closeTime===openTime+stepMs-1,'BINANCE_KLINE_INTERVAL_MISMATCH');
    return {open_time_ms:openTime,close_time_ms:openTime+stepMs,
      open:values[0],high:values[1],low:values[2],close:values[3],
      volume_base:values[4],volume_quote:values[5]};
  }).filter(row=>row.close_time_ms+500<=serverTimeMs).sort((a,b)=>a.open_time_ms-b.open_time_ms);
}
function validateRows(rows,expectedCount,stepMs,label){
  assert(rows.length>=expectedCount,label+'_INSUFFICIENT_CLOSED_ROWS:'+rows.length+'/'+expectedCount);
  const selected=rows.slice(-expectedCount),seen=new Set();
  for(let i=0;i<selected.length;i++){
    const c=selected[i];
    assert(c.open_time_ms%stepMs===0,label+'_OFF_GRID:'+c.open_time_ms);
    assert(!seen.has(c.open_time_ms),label+'_DUPLICATE:'+c.open_time_ms);seen.add(c.open_time_ms);
    assert([c.open,c.high,c.low,c.close,c.volume_base,c.volume_quote].every(Number.isFinite),label+'_NON_FINITE');
    assert(c.open>0&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high),label+'_OHLC_INVALID');
    if(i)assert(c.open_time_ms-selected[i-1].open_time_ms===stepMs,label+'_GAP');
  }
  return selected;
}
async function requestJson(pathname,params={}){
  const query=new URLSearchParams(params).toString();
  let lastError;
  for(const base of BASE_URLS){
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await fetch(base+pathname+(query?'?'+query:''),{
          headers:{'User-Agent':'Crypto-Analyst-Dense-Research/1.0','Accept':'application/json'},
          signal:AbortSignal.timeout(20000)
        });
        if(!response.ok)throw new Error('HTTP_'+response.status+'_'+base);
        return {data:await response.json(),base};
      }catch(error){
        lastError=error;
        if(attempt<2)await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
      }
    }
  }
  throw lastError;
}
async function fetchSeries(series,serverTime,base){
  const expected=WARMUP_BARS+series.target_bars;
  const startTime=Math.floor((serverTime-expected*series.step_ms)/series.step_ms)*series.step_ms;
  const {data,base:usedBase}=await requestJson('/fapi/v1/klines',{
    symbol:series.symbol,interval:series.interval,startTime:String(startTime),
    endTime:String(serverTime),limit:'1500'
  });
  const rows=mapKlineRows(data,series.step_ms,serverTime);
  const selected=validateRows(rows,expected,series.step_ms,series.symbol+'_'+series.timeframe);
  const filename=series.symbol+'_'+({'1h':'60','4h':'240','1d':'D'}[series.timeframe])+'.csv';
  const lines=selected.map(r=>[r.open_time_ms,r.open,r.high,r.low,r.close,r.volume_base,r.volume_quote].join(','));
  fs.writeFileSync(path.join(OUT_DIR,filename),'open_time,open,high,low,close,volume,turnover\n'+lines.join('\n')+'\n');
  return {symbol:series.symbol,timeframe:series.timeframe,interval:series.interval,
    expected_rows:expected,actual_rows:selected.length,
    start:new Date(selected[0].open_time_ms).toISOString(),
    end:new Date(selected[selected.length-1].close_time_ms).toISOString(),
    server_time:new Date(serverTime).toISOString(),source:usedBase+'/fapi/v1/klines'};
}
async function main(){
  fs.mkdirSync(OUT_DIR,{recursive:true});
  const timeResponse=await requestJson('/fapi/v1/time');
  const serverTime=Number(timeResponse.data.serverTime);
  assert(Number.isSafeInteger(serverTime)&&serverTime>0,'BINANCE_SERVER_TIME_INVALID');
  const metadata={source:'Binance USDⓈ-M Futures public REST API',endpoint:'/fapi/v1/klines',
    market_type:'USDⓈ-M perpetual futures',warmup_bars:WARMUP_BARS,
    captured_at:new Date().toISOString(),server_time:new Date(serverTime).toISOString(),series:[]};
  for(const series of SERIES){
    const result=await fetchSeries(series,serverTime,timeResponse.base);
    metadata.series.push(result);process.stdout.write(JSON.stringify(result)+'\n');
    await new Promise(resolve=>setTimeout(resolve,120));
  }
  fs.writeFileSync(path.join(OUT_DIR,'metadata.json'),JSON.stringify(metadata,null,2)+'\n');
  process.stdout.write('Wrote '+metadata.series.length+' checksum-ready verified series to '+OUT_DIR+'\n');
}
if(require.main===module){main().catch(error=>{process.stderr.write((error&&error.stack)||String(error));process.exitCode=1;});}
module.exports={mapKlineRows,validateRows,SERIES,WARMUP_BARS};

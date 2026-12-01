'use strict';
// Public read-only data probe, never used as production source selection.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const STEP={'1h':3600000,'4h':14400000,'1d':86400000},COUNT=260;
const ORIGIN='https://rinatrakhimgulov-bit.github.io';
const PROVIDERS={
 okx:{base:'https://www.okx.com',time:'/api/v5/public/time',clock:j=>{assert.equal(j.code,'0');return Number(j.data[0].ts);},
  candle:(s,tf)=>'/api/v5/market/candles?instId='+s.replace('USDT','-USDT-SWAP')+'&bar='+({'1h':'1H','4h':'4H','1d':'1Dutc'}[tf])+'&limit=300',
  rows:j=>{assert.equal(j.code,'0');assert.ok(Array.isArray(j.data));return j.data.map(a=>{assert.ok(a.length>=9&&['0','1'].includes(a[8]));return {t:Number(a[0]),o:Number(a[1]),h:Number(a[2]),l:Number(a[3]),c:Number(a[4]),vol:Number(a[6]),quote:Number(a[7]),confirmed:a[8]==='1'};});},volume_unit:'BASE_CURRENCY',finality:'PROVIDER_CONFIRM_FLAG'},
 gate:{base:'https://api.gateio.ws',time:'/api/v4/spot/time',clock:j=>Number(j.server_time),
  candle:(s,tf)=>'/api/v4/futures/usdt/candlesticks?contract='+s.replace('USDT','_USDT')+'&interval='+tf+'&timezone=utc0&limit=300',
  rows:j=>{assert.ok(Array.isArray(j));return j.map(a=>({t:Number(a.t)*1000,o:Number(a.o),h:Number(a.h),l:Number(a.l),c:Number(a.c),vol:Number(a.v),quote:Number(a.sum),confirmed:null}));},volume_unit:'CONTRACTS_NOT_BASE_CURRENCY',finality:'TIME_DERIVED_ONLY'},
 binance:{base:'https://fapi.binance.com',time:'/fapi/v1/time',clock:j=>Number(j.serverTime),
  candle:(s,tf)=>'/fapi/v1/klines?symbol='+s+'&interval='+tf+'&limit=300',
  rows:j=>{assert.ok(Array.isArray(j));return j.map(a=>({t:Number(a[0]),o:Number(a[1]),h:Number(a[2]),l:Number(a[3]),c:Number(a[4]),vol:Number(a[5]),quote:Number(a[7]),confirmed:null,inclusiveClose:Number(a[6])}));},volume_unit:'BASE_CURRENCY',finality:'TIME_DERIVED_ONLY'}
};
function validateRows(rows,tf,serverTime,count=COUNT){
 const step=STEP[tf];assert.ok(step&&Number.isSafeInteger(serverTime)&&serverTime>0,'CLOCK_INVALID');
 assert.ok(Array.isArray(rows)&&rows.length>=count,'INSUFFICIENT_ROWS');
 const ordered=rows.slice().sort((a,b)=>a.t-b.t);
 for(let i=0;i<ordered.length;i++){
  const r=ordered[i];
  assert.ok(Number.isSafeInteger(r.t)&&r.t%step===0&&r.t<=serverTime,'UTC_ALIGNMENT_OR_FUTURE');
  assert.ok([r.o,r.h,r.l,r.c].every(v=>Number.isFinite(v)&&v>0)&&r.h>=Math.max(r.o,r.c)&&r.l<=Math.min(r.o,r.c),'OHLC_INVALID');
  assert.ok([r.vol,r.quote].every(v=>Number.isFinite(v)&&v>=0),'VOLUME_INVALID');
  if(i)assert.equal(r.t-ordered[i-1].t,step,'GAP_OR_DUPLICATE');
  if(r.inclusiveClose!==undefined)assert.equal(r.inclusiveClose,r.t+step-1,'CLOSE_BOUNDARY');
  if(r.confirmed===true)assert.ok(r.t+step<=serverTime,'CONFIRMED_FUTURE');
 }
 const eligible=ordered.filter(r=>r.t+step+500<=serverTime&&r.confirmed!==false);
 const expected=Math.floor((serverTime-500)/step)*step;
 assert.ok(eligible.length>=count,'INSUFFICIENT_CLOSED_ROWS');
 assert.equal(eligible.at(-1).t+step,expected,'STALE_LAST_CLOSED');
 const last=eligible.slice(-count);
 for(let i=1;i<last.length;i++)assert.equal(last[i].t-last[i-1].t,step,'CLOSED_GAP');
 return {closed_count:last.length,first_open_ms:last[0].t,last_close_ms:last.at(-1).t+step,forming_count:ordered.filter(r=>r.t+step>serverTime).length,explicit_confirm_count:last.filter(r=>r.confirmed===true).length};
}
async function get(url){
 const started=Date.now();
 try{
  const r=await fetch(url,{headers:{Origin:ORIGIN,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});
  const cors=r.headers.get('access-control-allow-origin');
  if(!r.ok)return {status:r.status,error:'HTTP_'+r.status,started,ended:Date.now(),cors};
  return {status:r.status,started,ended:Date.now(),cors,json:await r.json()};
 }catch(e){return {status:null,error:String(e.message||e),started,ended:Date.now(),cors:null};}
}
const meta=r=>({status:r.status,error:r.error??null,latency_ms:r.ended-r.started,cors:r.cors,browser_origin_header_allows:r.cors==='*'||r.cors===ORIGIN});
async function observe(id,p){
 const rows=[];
 for(const symbol of ['BTCUSDT','ETHUSDT']){
  const before=await get(p.base+p.time);
  let clock=null,clockError=null;
  try{if(before.error)throw Error(before.error);clock=p.clock(before.json);assert.ok(Number.isSafeInteger(clock)&&Math.abs(clock-(before.started+before.ended)/2)<60000,'CLOCK_SANITY');}
  catch(e){clockError=String(e.message||e);clock=null;}
  const responses=await Promise.all(Object.keys(STEP).map(async tf=>[tf,await get(p.base+p.candle(symbol,tf))]));
  const after=await get(p.base+p.time);
  let afterClock=null,afterError=null;
  try{if(after.error)throw Error(after.error);afterClock=p.clock(after.json);assert.ok(Number.isSafeInteger(afterClock)&&clock!==null&&afterClock>=clock&&Math.abs(afterClock-(after.started+after.ended)/2)<60000,'CLOCK_SANITY');}
  catch(e){afterError=String(e.message||e);afterClock=null;}
  for(const [tf,response] of responses){
   const result={symbol,tf,request:meta(response),before_clock:meta(before),after_clock:meta(after),clock_error:clockError||afterError,server_before_ms:clock,server_after_ms:afterClock};
   try{
    if(response.error)throw Error(response.error);
    if(clock===null||afterClock===null)throw Error('CLOCK_UNAVAILABLE');
    // Conservative pre-request time for eligibility; a close boundary crossed mid-request is not an admitted observation.
    assert.equal(Math.floor((clock-500)/STEP[tf]),Math.floor((afterClock-500)/STEP[tf]),'BOUNDARY_DURING_OBSERVATION');
    // Validate provider flag against post-request time, then exclude any candle not known closed before request.
    const decoded=p.rows(response.json);
    const valid=validateRows(decoded,tf,afterClock);
    rows.push({...result,status:'OBSERVED',...valid,volume_unit:p.volume_unit,finality:p.finality});
   }catch(e){rows.push({...result,status:'UNAVAILABLE_OR_REJECTED',reason:String(e.message||e)});}
  }
 }
 return {id,base:p.base,observed:rows.filter(r=>r.status==='OBSERVED').length,required:6,rows};
}
async function main(){
 const results=await Promise.all(Object.entries(PROVIDERS).map(([id,p])=>observe(id,p)));
 const report={generated_at:new Date().toISOString(),environment:'GitHub Actions Node, not actual iPhone browser',results,limitations:['Short REST availability probe only; not a WebSocket test or production B1 admission','Gate contract volume must be converted with verified contract metadata before analytical use','CORS response header is indicative only; actual Safari fetch still required','No geographic bypass, no mixing of venues, no trading API or credentials']};
 await fs.writeFile('alternative-market-provider-report.json',JSON.stringify(report,null,2)+'\n');
 console.log('ALTERNATIVE_PROVIDER_SUMMARY '+JSON.stringify(results));
 if(!results.some(x=>x.observed===x.required))process.exitCode=2;
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={validateRows,PROVIDERS,STEP};

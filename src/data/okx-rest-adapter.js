(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.OkxRestAdapter=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const HOST='https://www.okx.com',PROVIDER='okx-v5-rest',STEP={'60':3600000,'240':14400000,D:86400000},BAR={'60':'1H','240':'4H',D:'1Dutc'},TF={'60':'1h','240':'4h',D:'1d'};
const LAG=500;
function check(condition,reason){if(!condition)throw Error(reason);}
const digits=x=>typeof x==='string'&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x));
const numeric=x=>typeof x==='string'&&/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(x)&&Number.isFinite(Number(x));
function instrument(symbol){check(typeof symbol==='string'&&/^[A-Z0-9]+USDT$/.test(symbol),'OKX_SYMBOL');return symbol.slice(0,-4)+'-USDT-SWAP';}
function decode(rows,interval){
 const step=STEP[interval];check(step&&Array.isArray(rows)&&rows.length>0,'OKX_ROWS');
 const result=rows.map((r,i)=>{
  check(Array.isArray(r)&&r.length===9&&digits(r[0])&&r.slice(1,8).every(numeric)&&['0','1'].includes(r[8]),'OKX_SCHEMA');
  const [ts,open,high,low,close,contracts,volume,turnover]=r.slice(0,8).map(Number);
  check(ts>0&&ts%step===0,'OKX_UTC_GRID');
  check(open>0&&high>0&&low>0&&close>0&&high>=Math.max(open,low,close)&&low<=Math.min(open,high,close),'OKX_OHLC');
  return {ts,closeTs:ts+step,open,high,low,close,contracts,volume,turnover,confirmed:r[8]==='1',rawIndex:i};
 });
 for(let i=1;i<result.length;i++)check(result[i-1].ts-result[i].ts===step,'OKX_GAP_OR_ORDER');
 return result;
}
async function fetchSnapshot(symbol,interval,{limit=400,request,now=Date.now,signal}={}){
 const inst=instrument(symbol),step=STEP[interval];check(step&&Number.isSafeInteger(limit)&&limit>=1&&limit<=900,'OKX_LIMIT_OR_INTERVAL');
 const transport=request||async function(path,signal){
  const res=await fetch(HOST+path,{cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000),redirect:'error'});
  check(res.ok,'OKX_HTTP_'+res.status);return res.json();
 };
 async function get(path){if(signal?.aborted)throw signal.reason||Error('ABORTED');const j=await transport(path,signal);check(j?.code==='0'&&Array.isArray(j.data),'OKX_API');return j.data;}
 async function clock(){const a=await get('/api/v5/public/time');check(a.length===1&&digits(a[0].ts),'OKX_CLOCK');const t=Number(a[0].ts);check(t>0&&Math.abs(t-now())<=60000,'OKX_CLOCK_SKEW');return t;}
 const before=await clock(),rows=[];
 while(rows.length<limit+1){
  const cursor=rows.length?'&after='+rows.at(-1).ts:'';
  const page=decode(await get('/api/v5/market/candles?instId='+inst+'&bar='+BAR[interval]+'&limit='+Math.min(300,limit+1-rows.length)+cursor),interval);
  if(rows.length)check(rows.at(-1).ts-page[0].ts===step,'OKX_PAGE_GAP_OR_OVERLAP');
  rows.push(...page);check(rows.length<=limit+1,'OKX_PAGE_OVERFLOW');
 }
 const tickerRows=await get('/api/v5/market/ticker?instId='+inst);
 const after=await clock();
 check(after>=before&&Math.floor((before-LAG)/step)===Math.floor((after-LAG)/step),'OKX_CUTOFF_CHANGED');
 const t=tickerRows[0];check(tickerRows.length===1&&t.instId===inst&&t.instType==='SWAP'&&numeric(t.last)&&Number(t.last)>0&&digits(t.ts)&&Number(t.ts)<=after+2000&&after-Number(t.ts)<=60000,'OKX_TICKER');
 const all=rows.slice().reverse();let lastConfirmed=null;
 for(const c of all){
  check(c.ts<=after,'OKX_FUTURE_OPEN');
  check(!c.confirmed||c.closeTs<=after,'OKX_FUTURE_CONFIRM');
  if(c.closeTs+LAG<=before){check(c.confirmed,'OKX_MISSING_CONFIRM');lastConfirmed=c;}
 }
 const closed=all.filter(c=>c.confirmed&&c.closeTs+LAG<=before).slice(-limit);
 check(closed.length===limit&&lastConfirmed.closeTs===Math.floor((before-LAG)/step)*step,'OKX_STALE_OR_SHORT');
 const forming=all.filter(c=>!c.confirmed&&c.ts<=after&&c.closeTs>after);
 check(forming.length<=1,'OKX_MULTIPLE_FORMING');
 return {provider_id:PROVIDER,venue:'okx',market_type:'linear_perpetual',provider_symbol:inst,canonical_symbol:symbol.slice(0,-4)+'/USDT',timeframe:TF[interval],analysis_as_of_ms:after,closed_cutoff_ms:before,provider_server_time_ms:after,received_at_ms:now(),raw_row_count:rows.length,requested_count:limit+1,closed,forming:forming[0]||null,ticker:{price:Number(t.last),provider_event_time_ms:Number(t.ts)},volume_units:{volume:'BASE_CURRENCY',turnover:'QUOTE_CURRENCY',contracts:'CONTRACTS'},normalizer_version:'okx-rest-v1'};
}
return Object.freeze({fetchSnapshot,decode,PROVIDER});
});

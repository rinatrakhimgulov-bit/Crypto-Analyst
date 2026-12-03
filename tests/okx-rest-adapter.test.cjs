'use strict';
const assert=require('node:assert/strict'),A=require('../src/data/okx-rest-adapter.mjs').default;
assert.equal(Object.hasOwn(globalThis,'OkxRestAdapter'),false);
const legacy=require('../src/data/okx-rest-adapter.js');
const step=3600000,base=500*step,now=base+1000,inst='BTC-USDT-SWAP';
const row=(ts,confirm='1')=>[String(ts),'10','11','9','10','100','2','20',confirm];
const rows=[row(base,'0'),...Array.from({length:400},(_,i)=>row(base-(i+1)*step))];
function mock(transform=x=>x){
 return async path=>{
  if(path.includes('/public/time'))return {code:'0',data:[{ts:String(now)}]};
  if(path.includes('/market/ticker'))return {code:'0',data:[{instId:inst,instType:'SWAP',last:'10.2',ts:String(now)}]};
  const u=new URL('https://www.okx.com'+path),after=u.searchParams.get('after'),n=Number(u.searchParams.get('limit'));
  return {code:'0',data:transform(rows.filter(r=>!after||Number(r[0])<Number(after)).slice(0,n),after)};
 };
}
async function exercise(A){
 const options={request:mock(),now:()=>now};
 const r=await A.fetchSnapshot('BTCUSDT','60',options);
 assert.equal(r.closed.length,400);assert.equal(r.closed.at(-1).closeTs,base);assert.equal(r.forming.ts,base);
 assert.equal(r.closed[0].volume,2);assert.equal(r.closed[0].turnover,20);assert.equal(r.closed[0].contracts,100);
 assert.equal(r.venue,'okx');assert.equal(r.provider_symbol,inst);assert.equal(r.ticker.price,10.2);
 await assert.rejects(A.fetchSnapshot('BTCUSDT','60',{...options,request:mock((p,after)=>after?p.slice(1):p)}),/OKX_PAGE_GAP/);
 await assert.rejects(A.fetchSnapshot('BTCUSDT','60',{...options,request:mock(p=>p.map((x,i)=>i===1?[...x.slice(0,8),'0']:x))}),/OKX_MISSING_CONFIRM/);
 await assert.rejects(A.fetchSnapshot('BTCUSDT','60',{...options,request:mock(p=>p.map((x,i)=>i===0?[...x.slice(0,8),'1']:x))}),/OKX_FUTURE_CONFIRM/);
 await assert.rejects(A.fetchSnapshot('BTCUSD','60',options),/OKX_SYMBOL/);
 console.log('PASS OKX REST 400-bar pagination, scope, volume, finality and fail-closed checks');
 return r;
}
async function exercise5m(){
 const step5=300000,base5=500*step5,now5=base5+1000,rows5=[row(base5,'0'),...Array.from({length:260},(_,i)=>row(base5-(i+1)*step5))];
 const requests=[];
 const request=async path=>{
  requests.push(path);
  if(path.includes('/public/time'))return {code:'0',data:[{ts:String(now5)}]};
  if(path.includes('/market/ticker'))return {code:'0',data:[{instId:inst,instType:'SWAP',last:'10.2',ts:String(now5)}]};
  const u=new URL('https://www.okx.com'+path);
  assert.equal(u.searchParams.get('bar'),'5m');
  return {code:'0',data:rows5.slice(0,Number(u.searchParams.get('limit')))};
 };
 const result=await A.fetchSnapshot('BTCUSDT','5',{limit:260,request,now:()=>now5});
 assert.equal(result.timeframe,'5m');assert.equal(result.closed.length,260);assert.equal(result.closed.at(-1).closeTs,base5);assert.equal(result.forming.ts,base5);
 assert.ok(result.closed.every(b=>b.confirmed&&b.closeTs-b.ts===step5&&b.closeTs+500<=result.closed_cutoff_ms));
 assert.equal(requests.filter(p=>p.includes('/market/candles')).length,1);
 console.log('PASS native OKX 5m interval, closed-candle finality and scope');
}
(async()=>{assert.deepEqual(await exercise(A),await exercise(legacy));await exercise5m();})().catch(e=>{console.error(e);process.exitCode=1;});

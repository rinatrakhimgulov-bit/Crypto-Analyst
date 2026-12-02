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
(async()=>{assert.deepEqual(await exercise(A),await exercise(legacy));})().catch(e=>{console.error(e);process.exitCode=1;});

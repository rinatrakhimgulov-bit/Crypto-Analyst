'use strict';
const A=require('node:assert/strict'),P=require('./analysis-esm-parity-helper.cjs').compareEngine('../src/analysis/event-anchored-profile-engine.mjs','../src/analysis/event-anchored-profile-engine.js','EventAnchoredProfileEngine');
function testAll(P,A){
 const h=3600000,d=4*h,lag=500,ts=Date.UTC(2024,0,1),base={qualityStatus:'VALID',symbol:'BTCUSDT',providerId:'bybit-v5',venue:'bybit',marketType:'linear_perpetual',cutoff:ts+8*h+lag};
 const lower=Array.from({length:8},(_,i)=>({open:100+i%4,high:101+i%4,low:99+i%4,close:100+i%4,volume_base:10,volume_quote:10*(100+i%4),closed:true,closeTime:ts+(i+1)*h+lag}));
 const agg=a=>({open:a[0].open,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low)),close:a.at(-1).close,volume_base:a.reduce((s,x)=>s+x.volume_base,0),volume_quote:a.reduce((s,x)=>s+x.volume_quote,0),closed:true,closeTime:a.at(-1).closeTime});
 const parent=[agg(lower.slice(0,4)),agg(lower.slice(4))];
 const x={parent:{...base,intervalMs:d,timeframe:'4h',snapshotId:'p',candles:parent},lower:{...base,intervalMs:h,timeframe:'1h',snapshotId:'l',candles:lower},anchor:{id:'e',type:'STRUCTURAL_BREAK',symbol:base.symbol,timeframe:'4h',snapshotId:'p',sourceAt:parent[0].closeTime,availableAt:parent[0].closeTime}};
 let n=0;const eq=(a,b)=>{A.equal(a,b);n++};
 const r=P.analyze(x);eq(r.status,'VALID');eq(r.lower_count,8);eq(r.parent_count,2);eq(Math.abs(r.refined.total_volume-80)<1e-8,true);eq(r.coarse.low,r.refined.low);eq(r.coarse.high,r.refined.high);
 eq(P.analyze({...x,lower:{...x.lower,venue:'other'}}).reason,'SCOPE');
 eq(P.analyze({...x,anchor:{...x.anchor,availableAt:base.cutoff+1}}).reason,'ANCHOR_SCOPE');
 eq(P.analyze({...x,lower:{...x.lower,candles:lower.slice(1)}}).reason,'CHILD_MISSING');
 eq(P.analyze({...x,parent:{...x.parent,candles:[{...parent[0],high:parent[0].high+1},parent[1]]}}).reason,'PARENT_OHLC_MISMATCH');
 eq(P.analyze({...x,parent:{...x.parent,candles:[{...parent[0],volume_base:45},parent[1]]}}).reason,'PARENT_VOLUME_MISMATCH');
 eq(P.analyze({...x,lower:{...x.lower,candles:lower.concat({...lower.at(-1),closeTime:base.cutoff+h,closed:false})}}).refined.poc,r.refined.poc);
 return n;
}
console.log(testAll(P,A)+' profile checks PASS');

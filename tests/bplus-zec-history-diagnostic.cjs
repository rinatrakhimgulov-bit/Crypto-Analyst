'use strict';
const fs=require('node:fs');
const {createOkxRequestGate}=require('../src/app/scanner/okx-request-gate.cjs');
const gate=createOkxRequestGate(),report={symbol:'ZEC-USDT-SWAP',interval:'1Dutc',sources:[],listing:null};
(async()=>{
 try{
 const i=await gate.request('/api/v5/public/instruments?instType=SWAP&instId=ZEC-USDT-SWAP');
 const m=i.data?.find(x=>x.instId===report.symbol);report.listing=m?{listTime:m.listTime,category:m.instCategory,state:m.state,ageDays:(Date.now()-Number(m.listTime))/86400000}:null;
 // Read-only, bounded diagnosis. Keep history endpoint separate from production gate; no orders.
 const path='/api/v5/market/candles?instId=ZEC-USDT-SWAP&bar=1Dutc&limit=300';
 const first=await gate.request(path);
 report.sources.push({endpoint:'candles',count:first.data?.length,code:first.code,first:first.data?.[0]?.[0],last:first.data?.at(-1)?.[0]});
 const cursor=first.data?.at(-1)?.[0];
 if(cursor){
  const second=await gate.request(path.replace('limit=300','limit=101')+'&after='+cursor);
  report.sources.push({endpoint:'candles',count:second.data?.length,code:second.code,first:second.data?.[0]?.[0],last:second.data?.at(-1)?.[0]});
  await new Promise(r=>setTimeout(r,350));
  const res=await fetch('https://www.okx.com/api/v5/market/history-candles?instId=ZEC-USDT-SWAP&bar=1Dutc&limit=100&after='+cursor,{redirect:'error',signal:AbortSignal.timeout(12000)});
  const j=await res.json();report.sources.push({endpoint:'history-candles',http:res.status,code:j.code,count:j.data?.length,first:j.data?.[0]?.[0],last:j.data?.at(-1)?.[0]});
 }
 }catch(e){report.error=String(e?.message||e);process.exitCode=1}
 finally{fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/bplus-zec-history-diagnostic.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report))}
})();

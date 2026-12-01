'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const U=require('../src/data/okx-market-universe.js'),A=require('../src/data/okx-rest-adapter.js');
const {createOkxRequestGate}=require('../src/app/scanner/okx-request-gate.cjs');
const gate=createOkxRequestGate(),started=Date.now(),report={source:'www.okx.com public REST',startedAt:new Date(started).toISOString(),interval:'240',historyRequired:400,eligibleCount:null,selectedCount:null,rows:[],status:'FAILED'};
let calls=0;
const request=(path,signal)=>{calls++;return gate.request(path,signal)};
(async()=>{
 try{
  const catalog=await U.fetchUniverse({request});report.eligibleCount=catalog.eligibleCount;report.selectedCount=catalog.markets.length;
  report.catalogAsOfMs=catalog.asOfMs;report.excludedCounts={};
  for(const x of catalog.excluded)report.excludedCounts[x.reason]=(report.excludedCounts[x.reason]||0)+1;
  assert.ok(catalog.markets.length>=3,'LIVE_CATALOG_TOO_SMALL');assert.ok(catalog.markets.every(m=>m.instCategory==='1'),'LIVE_NON_CRYPTO_CATEGORY');
  let consecutiveErrors=0;
  for(const m of catalog.markets){
   const t=Date.now();try{
    const raw=await A.fetchSnapshot(m.symbol,'240',{request,limit:400});
    assert.equal(raw.provider_symbol,m.instId);assert.equal(raw.closed.length,400);
    assert.ok(raw.closed.every(c=>c.confirmed===true));
    assert.ok(raw.closed.every((c,i)=>!i||c.ts-raw.closed[i-1].ts===14400000));
    report.rows.push({symbol:m.symbol,instCategory:m.instCategory,status:'RAW_HISTORY_VALID',durationMs:Date.now()-t,closed:raw.closed.length,providerTimeMs:raw.provider_server_time_ms,firstClosedMs:raw.closed[0].ts,lastClosedMs:raw.closed.at(-1).closeTs,approxTurnoverUSDT:m.approxTurnoverUSDT,spreadBps:m.spreadBps});
    consecutiveErrors=0;
   }catch(e){const reason=String(e?.message||e);report.rows.push({symbol:m.symbol,status:'ERROR',reason,durationMs:Date.now()-t});consecutiveErrors++;
    if(/429|50011|RATE_LIMIT/.test(reason)||consecutiveErrors>=3){report.stopReason=reason;break;}
   }
   console.log(JSON.stringify(report.rows.at(-1)));
  }
  report.validCount=report.rows.filter(x=>x.status==='RAW_HISTORY_VALID').length;
  report.status=report.validCount===report.selectedCount?'COMPLETE':report.validCount>0?'PARTIAL':'FAILED';
  assert.equal(report.status,'COMPLETE','not all selected contracts admitted by the raw adapter');
 }catch(e){report.error=String(e?.message||e);process.exitCode=1;}
 finally{report.requests=calls;report.durationMs=Date.now()-started;fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/bplus-scanner-live-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,selected:report.selectedCount,valid:report.validCount,requests:calls,durationMs:report.durationMs,error:report.error}));}
})();

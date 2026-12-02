'use strict';
const A=require('../src/data/okx-rest-adapter.mjs').default;
(async()=>{
 const results=[];
 for(const symbol of ['BTCUSDT','ETHUSDT'])for(const interval of ['60','240','D']){
  try{const x=await A.fetchSnapshot(symbol,interval);results.push({symbol,interval,status:'PASS',venue:x.venue,closed:x.closed.length,forming:!!x.forming,last:x.closed.at(-1).closeTs,ticker:x.ticker});}
  catch(e){results.push({symbol,interval,status:'FAIL',reason:String(e.message||e)});}
 }
 console.log('OKX_ADAPTER_SUMMARY '+JSON.stringify(results));
 if(results.some(r=>r.status!=='PASS'))process.exitCode=2;
})().catch(e=>{console.error(e);process.exitCode=1;});

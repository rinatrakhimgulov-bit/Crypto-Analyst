'use strict';
const fs=require('node:fs/promises'),E=require('./mtf_provider_time_diagnostics.cjs');
const symbols=['BTCUSDT','ETHUSDT'],count=260,roundCount=12,endpoint='https://api.bybit.com/v5/market/kline';
async function request(tf,symbol){
 const url=new URL(endpoint);for(const [k,v] of Object.entries({category:'linear',symbol,interval:E.I[tf],limit:String(count+2)}))url.searchParams.set(k,v);
 const started=Date.now();
 try{const response=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'});if(!response.ok)return {tf,symbol,started,ended:Date.now(),httpStatus:response.status,error:'HTTP_'+response.status};return {tf,symbol,started,ended:Date.now(),response:await response.json()};}
 catch(error){return {tf,symbol,started,ended:Date.now(),error:String(error?.message||error)};}
}
(async()=>{
 const rows=[];
 for(let i=0;i<roundCount;i++)for(const symbol of symbols){
  const entries=await Promise.all(E.TFS.map(tf=>request(tf,symbol)));
  const result=E.assess(entries,symbol,count);
  rows.push({attempt:i+1,symbol,...result,requests:entries.map(e=>({tf:e.tf,started:e.started,ended:e.ended,httpStatus:e.httpStatus??null,error:e.error??null,retCode:e.response?.retCode??null,providerTime:e.response?.time??null}))});
  if(i<roundCount-1)await new Promise(r=>setTimeout(r,1500));
 }
 const result={version:'0.1.0-observation',endpoint,source_environment:'GitHub Actions Node runner (not browser or phone)',generated_at:new Date().toISOString(),count,rounds:rows,summary:E.summarize(rows),permission:'NONE',limitations:['One short sampling session, not a production threshold calibration','Actual browser requests and finality/coverage gates still required','Network denial is not a market-data observation','No change to decision path']};
 await fs.writeFile('mtf-provider-time-report.json',JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({summary:result.summary,failures:rows.filter(r=>r.status!=='OBSERVED').map(r=>({symbol:r.symbol,reason:r.reason,requests:r.requests}))},null,2));
 if(result.summary.observed===0)process.exitCode=2;
})().catch(e=>{console.error(e);process.exitCode=1;});

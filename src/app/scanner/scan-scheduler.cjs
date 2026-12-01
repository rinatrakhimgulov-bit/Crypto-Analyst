'use strict';
// A single foreground scan, bounded and cancellable. Pure scheduling; no chart, journal or provider state.
// A listing date establishes an upper bound on the number of completed full bars.
// This never proves data completeness; the original B1 history gate still applies.
function historyPreflight(market,interval,at){
 const step={'60':3600000,'240':14400000,D:86400000}[interval];
 if(!step||!Number.isSafeInteger(at)||!Number.isSafeInteger(market?.listedAtMs)||market.listedAtMs<=0)return null;
 const completed=Math.max(0,Math.floor((at-500)/step)-Math.ceil(market.listedAtMs/step));
 return completed<400?{reason:'INSUFFICIENT_LISTING_HISTORY',maxFullBars:completed,requiredBars:400}:null;
}
function createScanner({analyze,now=Date.now,sleep=(ms)=>new Promise(resolve=>setTimeout(resolve,ms)),minSpacingMs=600,maxMarkets=25,maxAgeMs=120000}={}){
 if(typeof analyze!=='function'||typeof now!=='function'||typeof sleep!=='function'||!Number.isFinite(minSpacingMs)||minSpacingMs<0||!Number.isInteger(maxMarkets)||maxMarkets<1||maxMarkets>30||!Number.isFinite(maxAgeMs)||maxAgeMs<=0)throw Error('SCANNER_CONFIG');
 let current=null,generation=0;
 function cancel(){if(current)current.abort();generation++}
 async function run(markets,interval,{onProgress=()=>{}}={}){
  if(current)throw Error('SCAN_ALREADY_RUNNING');
  if(!Array.isArray(markets)||markets.length>maxMarkets||!['60','240','D'].includes(interval)||markets.some(m=>!m||typeof m.symbol!=='string'||!/^[A-Z0-9]+USDT$/.test(m.symbol))||new Set(markets.map(x=>x.symbol)).size!==markets.length)throw Error('SCAN_INPUT');
  const controller=new AbortController(),id=++generation;current=controller;
  const startedAtMs=now(),rows=[];let lastStart=-Infinity,rateLimited=false;
  const active=()=>current===controller&&generation===id&&!controller.signal.aborted;
  try{
   for(const market of markets){
    if(!active())break;
    const preflight=historyPreflight(market,interval,now());
    if(preflight){const row={symbol:market.symbol,interval,status:'BLOCKED',quality:'INSUFFICIENT_DATA',features:null,...preflight};rows.push(row);onProgress({generation:id,done:rows.length,total:markets.length,row:{...row}});continue;}
    const wait=Math.max(0,lastStart+minSpacingMs-now());if(wait)await sleep(wait);
    if(!active())break;lastStart=now();
    let row;
    try{
     const result=await analyze(market.symbol,interval,controller.signal);
     if(!active())break;
     if(!result||result.symbol!==market.symbol||result.interval!==interval)throw Error('SCAN_IDENTITY');
     const asOf=result.asOfMs;
     if(!Number.isSafeInteger(asOf)||asOf>now()+2000||now()-asOf>maxAgeMs)throw Error('SCAN_STALE');
     row={symbol:market.symbol,interval,asOfMs:asOf,status:result.quality==='VALID'&&result.status==='VALID'?'VALID':'BLOCKED',quality:result.quality||'UNKNOWN',reason:result.reason||null,features:result.quality==='VALID'&&result.status==='VALID'?result.features:null};
    }catch(error){if(!active())break;const reason=String(error?.message||error);rateLimited=/(?:HTTP[_ ]429|50011|RATE_LIMIT)/i.test(reason);row={symbol:market.symbol,interval,status:'ERROR',reason,features:null}}
    rows.push(row);onProgress({generation:id,done:rows.length,total:markets.length,row:{...row}});if(rateLimited)break;
   }
   return {generation:id,status:active()?(rateLimited?'RATE_LIMITED':'COMPLETE'):'CANCELLED',startedAtMs,finishedAtMs:now(),total:markets.length,rows};
  }finally{if(current===controller)current=null}
 }
 return Object.freeze({run,cancel,isRunning:()=>current!==null});
}
if(typeof module==='object'&&module.exports)module.exports={createScanner,historyPreflight};

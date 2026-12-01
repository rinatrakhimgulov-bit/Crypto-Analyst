'use strict';
function createOkxRequestGate({fetchImpl=fetch,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),spacingMs=300}={}){
 let nextAt=0,blockedUntil=0,tail=Promise.resolve();
 async function run(path,signal){
  if(typeof path!=='string'||!/^\/api\/v5\/(?:market\/(?:candles|ticker|tickers)|public\/(?:time|instruments))(?:\?|$)/.test(path))throw Error('OKX_GATE_PATH');
  const check=()=>{if(signal?.aborted)throw signal.reason||Error('ABORTED');if(now()<blockedUntil)throw Error('OKX_RATE_LIMIT_COOLDOWN')};
  check();
  const task=tail.then(async()=>{check();const delay=Math.max(0,nextAt-now());if(delay)await sleep(delay);check();nextAt=now()+spacingMs;
   const timeout=AbortSignal.timeout(12000);
   const response=await fetchImpl('https://www.okx.com'+path,{cache:'no-store',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
   if(response.status===429){blockedUntil=now()+60000;throw Error('OKX_HTTP_429')}
   if(!response.ok)throw Error('OKX_HTTP_'+response.status);
   const j=await response.json();if(j?.code==='50011'){blockedUntil=now()+60000;throw Error('OKX_API_50011')}
   return j;
  });
  tail=task.catch(()=>{});return task;
 }
 return Object.freeze({request:run,cooldownUntil:()=>blockedUntil});
}
if(typeof module==='object'&&module.exports)module.exports={createOkxRequestGate};

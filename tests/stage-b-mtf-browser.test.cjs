'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require('playwright');
const html=fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8');
(async()=>{
 const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end(html);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/?test=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.journal.state.ready);
  const outcome=await page.evaluate(async()=>{
    const orig=BybitAdapter.fetchMarketSnapshot;
    let calls=0;const now=Date.now()-1000;
    BybitAdapter.fetchMarketSnapshot=async(symbol,interval,signal,limit)=>{
      calls++;const step=({D:86400000,'240':14400000,'60':3600000})[interval],latest=Math.floor(now/step)*step;
      const rows=Array.from({length:limit},(_,i)=>{const ts=latest-i*step,c=60000+(limit-i)*5+Math.sin(i/3)*40;return [String(ts),String(c-1),String(c+3),String(c-3),String(c),String(100+i),String((100+i)*c)];});
      const d=BybitAdapter.normalize(rows,{symbol,interval,hostUsed:'api.bybit.com',serverTimeMs:now,providerServerTimeMs:now,timeSource:'provider',clockSkewMs:0,requestedCount:limit,tickerStatus:{available:false,price:null,timeMs:null,hostUsed:'api.bybit.com',error:'fixture'}});
      d.fetchedAtLocalMs=Date.now();return d;
    };
    try{
      const before=document.getElementById('decisionBadge').textContent;
      await runStageBMtf();
      return {calls,status:document.getElementById('stageBMtfStatus').textContent,rows:document.getElementById('stageBMtfResult').textContent,unchanged:before===document.getElementById('decisionBadge').textContent,button:document.getElementById('stageBMtfBtn').disabled};
    }finally{BybitAdapter.fetchMarketSnapshot=orig;}
  });
  assert.equal(outcome.calls,9);assert.ok(outcome.status.includes('3/3'),JSON.stringify(outcome));assert.ok(outcome.rows.includes('1D:'),JSON.stringify(outcome));assert.ok(outcome.rows.includes('DIAGNOSTIC_ONLY'));assert.equal(outcome.unchanged,true);assert.equal(outcome.button,false);
  console.log('Browser real B1/B2-A/B/C/F pipeline on synthetic provider fixtures: 3/3, decision unchanged',outcome);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

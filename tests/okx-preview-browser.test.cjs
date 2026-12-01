'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require('playwright');
const html=fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8');
assert.ok(html.includes(fs.readFileSync('src/data/okx-rest-adapter.js','utf8').trim()));
(async()=>{
 const server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const faults=[],bybit=[];page.on('pageerror',e=>faults.push(e.message));page.on('websocket',ws=>{if(ws.url().includes('bybit'))bybit.push(ws.url());});
  const now=Date.now()-2000;
  await page.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.hostname==='127.0.0.1')return r.continue();
   if(url.hostname.includes('bybit')||url.hostname.includes('bytick'))bybit.push(url.href);
   if(url.hostname!=='www.okx.com')return r.abort();
   let data;
   if(url.pathname.endsWith('/time'))data=[{ts:String(now)}];
   else if(url.pathname.endsWith('/ticker'))data=[{instId:url.searchParams.get('instId'),instType:'SWAP',last:'60000',ts:String(now)}];
   else if(url.pathname.endsWith('/candles')){
    const step={'1H':3600000,'4H':14400000,'1Dutc':86400000}[url.searchParams.get('bar')],boundary=Math.floor(now/step)*step;
    const after=url.searchParams.get('after'),n=Number(url.searchParams.get('limit')),first=after?Number(after)-step:boundary;
    data=Array.from({length:n},(_,i)=>{const t=first-i*step,c=60000+Math.sin(t/step/4)*100+Math.cos(t/step/9)*50;return [String(t),String(c-1),String(c+3),String(c-3),String(c),'100','10',String(c*10),t===boundary?'0':'1'];});
   }else return r.abort();
   return r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({code:'0',data})});
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/?test=1&venue=okx',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>{const h=window.__CryptoAnalystTestHooks;return h&&[...h.state.snapshotsByKey.values()].some(x=>x.dataset.source==='OKX');},{timeout:20000});
  const result=await page.evaluate(()=>{
   const h=window.__CryptoAnalystTestHooks,d=[...h.state.snapshotsByKey.values()].find(x=>x.dataset.source==='OKX').dataset,b=h.runB2Analysis(d);
   return {quality:d.qualityReport.status,closed:d.closedCandles.length,venue:d.canonicalSnapshot.provider_metadata.venue,chart:h.chart.candles.length,b2:b.status,stage:b.stage,reasons:b.reasons,causal:b.causalEvidence?.status,price:document.getElementById('priceSourceLabel').textContent};
  });
  assert.equal(result.quality,'VALID',JSON.stringify(result));assert.equal(result.closed,400);assert.equal(result.venue,'okx');assert.equal(result.chart,401);
  assert.equal(result.b2,'VALID',JSON.stringify(result));assert.equal(result.causal,'VALID',JSON.stringify(result));assert.match(result.price,/OKX REST/);
  assert.deepEqual(bybit,[]);assert.deepEqual(faults,[]);
  console.log('PASS unified OKX browser REST, chart, B1/B2 and causal pipeline; no Bybit traffic',result);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

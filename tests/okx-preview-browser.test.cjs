'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const browserType=process.env.CA_BROWSER==='webkit'?webkit:chromium;
const html=fs.readFileSync(process.env.CA_TEST_HTML || 'CryptoAnalyst_StageA_S6_updated.html','utf8');
if(html.includes('bplus-esm-')&&html.includes('-candidate')){
 require('../tools/build-bplus-esm.cjs').verifyEsmArtifact(process.env.CA_TEST_HTML,['src/data/okx-rest-adapter.mjs']);
}else{
const {ENGINES,renderAnalysisModule}=require('../tools/render-analysis-esm.cjs');
const path=require('node:path');
const descriptor=ENGINES.find(e=>e.name==='OkxRestAdapter');
const adapterSource=fs.readFileSync(descriptor.old,'utf8');
const candidate=html.includes('bplus-modular-runtime-candidate')||html.includes('bplus-approved-visual-candidate')||html.includes('bplus-scanner-core-candidate')||html.includes('bplus-phone-preview-isolated-v1')||html.includes('bplus-scanner-phone-isolated-v1');
const adapter=candidate?renderAnalysisModule(path.resolve(__dirname,'..'),{path:descriptor.old,baseline_blob:descriptor.blob},adapterSource):adapterSource.trim();
assert.ok(html.includes(process.env.CA_SCANNER_CORE==='1'?adapter.replace('const transport=request||async function(path,signal){','const transport=request||window.__BplusOkxRequestGate.request||async function(path,signal){'):adapter),'OKX adapter source parity');
if(candidate)assert.ok(!html.includes('root.OkxRestAdapter'),'candidate adapter must not publish a global property');
}
(async()=>{
 const server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(html);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const faults=[],bybit=[];page.on('pageerror',e=>faults.push(e.message));page.on('websocket',ws=>{if(ws.url().includes('bybit'))bybit.push(ws.url());});
  let now=Date.now()-2000;const scannerMode=process.env.CA_SCANNER_CORE==='1';
  let socket,subscription;await page.routeWebSocket('wss://ws.okx.com:8443/ws/v5/public',ws=>{socket=ws;ws.onMessage(msg=>{if(msg==='ping'){ws.send('pong');return;}const m=JSON.parse(msg);subscription=m.args[0];ws.send(JSON.stringify({event:'subscribe',arg:subscription}));});});
  await page.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.hostname==='127.0.0.1')return r.continue();
   if(url.hostname.includes('bybit')||url.hostname.includes('bytick'))bybit.push(url.href);
   if(url.hostname!=='www.okx.com')return r.abort();
   let data;
   if(url.pathname.endsWith('/time'))data=[{ts:String(now)}];
   else if(url.pathname.endsWith('/instruments'))data=['BTC','ETH','SOL'].map(x=>({instId:x+'-USDT-SWAP',instType:'SWAP',ctType:'linear',settleCcy:'USDT',state:'live',instCategory:'1',listTime:String(now-100*86400000)}));
   else if(url.pathname.endsWith('/tickers'))data=['BTC','ETH','SOL'].map(x=>({instId:x+'-USDT-SWAP',instType:'SWAP',last:'100',bidPx:'99.99',askPx:'100.01',volCcy24h:'1000000',open24h:'90',high24h:'110',low24h:'80',ts:String(Date.now())}));
   else if(url.pathname.endsWith('/ticker'))data=[{instId:url.searchParams.get('instId'),instType:'SWAP',last:scannerMode&&url.searchParams.get('instId')==='SOL-USDT-SWAP'?'150':'60000',ts:String(now)}];
   else if(url.pathname.endsWith('/candles')){
    const step={'15m':900000,'1H':3600000,'4H':14400000,'1Dutc':86400000}[url.searchParams.get('bar')],boundary=Math.floor(now/step)*step;
    const after=url.searchParams.get('after'),n=Number(url.searchParams.get('limit')),first=after?Number(after)-step:boundary;
    data=Array.from({length:n},(_,i)=>{const t=first-i*step,base=scannerMode&&url.searchParams.get('instId')==='SOL-USDT-SWAP'?150:60000,k=base/60000,c=base+k*(Math.sin(t/step/4)*100+Math.cos(t/step/9)*50);
      if(process.env.CA_VISUAL_REVIEW==='1'){
        const open=c+Math.sin(t/step*1.7)*22,high=Math.max(c,open)+8,low=Math.min(c,open)-8,volume=100+Math.abs(Math.sin(t/step*.8))*170;
        return [String(t),String(open),String(high),String(low),String(c),String(volume),String(volume/10),String(c*volume/10),t===boundary?'0':'1'];
      }
      return [String(t),String(c-k),String(c+3*k),String(c-3*k),String(c),'100','10',String(c*10),t===boundary?'0':'1'];});
   }else return r.abort();
   return r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({code:'0',data})});
  });
  await page.goto('http://127.0.0.1:'+server.address().port+(scannerMode?'/?test=1':'/?test=1'),{waitUntil:'domcontentloaded'});
  try{await page.waitForFunction(()=>{const h=window.__CryptoAnalystTestHooks;return h&&[...h.state.snapshotsByKey.values()].some(x=>x.dataset.source==='OKX');},{timeout:20000});}catch(error){console.error('[OKX preview bootstrap diagnostics]',JSON.stringify({faults,body:await page.locator('body').innerText().catch(()=>''),hooks:await page.evaluate(()=>typeof window.__CryptoAnalystTestHooks)}));throw error;}
  const result=await page.evaluate(()=>{
   const h=window.__CryptoAnalystTestHooks,d=[...h.state.snapshotsByKey.values()].find(x=>x.dataset.source==='OKX').dataset,b=h.runB2Analysis(d);
   return {quality:d.qualityReport.status,closed:d.closedCandles.length,venue:d.canonicalSnapshot.provider_metadata.venue,chart:h.chart.candles.length,b2:b.status,stage:b.stage,reasons:b.reasons,causal:b.causalEvidence?.status,price:document.getElementById('priceSourceLabel').textContent};
  });
  assert.equal(result.quality,'VALID',JSON.stringify(result));assert.equal(result.closed,400);assert.equal(result.venue,'okx');assert.equal(result.chart,401);
  assert.equal(result.b2,'VALID',JSON.stringify(result));assert.equal(result.causal,'VALID',JSON.stringify(result));assert.match(result.price,/OKX REST/);
  await page.waitForFunction(()=>document.getElementById('connStatus').textContent.includes('WAIT_TICK'));
  // Separate visual evidence with populated real application outputs from mock provider.
  if(process.env.CA_VISUAL_REVIEW==='1'){
    await page.waitForFunction(()=>window.__CryptoAnalystTestHooks.journal.state.ready);
    await page.evaluate(async()=>{const j=window.__CryptoAnalystTestHooks.journal;if(!j.state.envelope.observations.length)await j.capture('MANUAL')});
    await page.waitForFunction(()=>document.querySelector('.ca-timeline-entry')&&document.querySelector('.ca-summary-row')&&document.querySelector('#b2Status').textContent.startsWith('VALID'));
    const snapshot=await page.evaluate(()=>({source:document.getElementById('priceSourceLabel').textContent,impulse:[...document.querySelectorAll('.ca-summary-row')].find(x=>x.querySelector('strong')?.textContent==='Импульс')?.textContent,decision:document.querySelector('.ca-scenario .decision-pill').textContent,journal:window.__CryptoAnalystTestHooks.journal.state.envelope.observations.length}));
    assert.match(snapshot.source,/OKX/);assert.ok(snapshot.impulse&&!snapshot.impulse.endsWith('—'),JSON.stringify(snapshot));assert.ok(snapshot.journal>0);
    const layers=await page.evaluate(()=>window.__CryptoAnalystTestHooks.chart.displayLayers);
    for(const key of ['zones','pivots','trendlines','volume'])assert.equal(layers[key],true,key);
    for(const key of ['emas','events','retests'])assert.equal(layers[key],false,key);
    assert.match(await page.locator('.ca-source-compact').textContent(),/OKX\s*·\s*REST/);
    assert.equal(await page.locator('#priceSourceLabel').evaluate(n=>getComputedStyle(n).clipPath),'inset(50%)','legacy source label must stay visually compact after renderer resets class');
    assert.match(await page.locator('.ca-source-compact').getAttribute('title'),/OKX REST/);
    for(const [width,height,name] of [[390,844,'portrait'],[430,932,'large'],[844,390,'landscape'],[1440,900,'desktop']]){
      await page.setViewportSize({width,height});await page.waitForTimeout(180);
      await page.locator('.app').evaluate(e=>e.scrollTop=0);
      if(name==='landscape'){assert.ok(await page.locator('.ca-landscape-quote').isVisible());assert.match(await page.locator('.ca-landscape-quote').textContent(),/OKX/);assert.equal(await page.locator('.topbar').isVisible(),false);assert.equal(await page.locator('.ca-bottom-nav').isVisible(),false);}else assert.ok(await page.locator('#livePrice').isVisible(),'quote must remain visible '+name);
      const geometry=await page.evaluate(()=>({app:document.querySelector('.app').getBoundingClientRect().bottom,nav:document.querySelector('.ca-bottom-nav').getBoundingClientRect().top,chart:document.querySelector('#chartCanvas').getBoundingClientRect().width}));
      assert.ok(geometry.chart>=280,JSON.stringify(geometry));if(name!=='landscape')assert.ok(geometry.app<=geometry.nav+1,JSON.stringify(geometry));
      assert.equal(await page.locator('#analysisTabContent .ca-summary,#analysisTabContent .ca-scenario').count(),0);
      const chart=await page.locator('#chartCanvas').boundingBox();
      if(name==='landscape')assert.ok(chart&&chart.height>=height*.85&&chart.width>=width*.85,'automatic focus '+JSON.stringify(chart));else assert.ok(chart&&chart.y+chart.height<=geometry.nav+1,'chart fits '+name+' '+JSON.stringify({chart,geometry}));
      if(name==='portrait'||name==='large')assert.ok(chart.height>=height*.5,'chart occupies at least half portrait viewport');
      await page.screenshot({path:'dist/bplus-populated-'+name+'.png',animations:'disabled'});
    }
    assert.deepEqual(faults,[]);console.log('PASS populated visual review',snapshot);
  }
  await page.setViewportSize({width:390,height:844});
  const before=await page.evaluate(()=>{const h=window.__CryptoAnalystTestHooks,d=[...h.state.snapshotsByKey.values()][0].dataset;return {closed:JSON.stringify(d.closedCandles),forming:JSON.stringify(d.formingCandle),req:h.state.requestSeq,decision:document.getElementById('decisionBadge').textContent};});
  if(process.env.CA_SCANNER_CORE==='1'){
   const unchanged=()=>page.evaluate(()=>{const h=window.__CryptoAnalystTestHooks;return {symbol:h.state.symbol,interval:h.state.interval,req:h.state.requestSeq,keys:[...h.state.snapshotsByKey.keys()],chart:JSON.stringify(h.chart.candles),journal:JSON.stringify(h.journal.state.envelope),decision:document.getElementById('decisionBadge').textContent}});
   await page.waitForFunction(()=>window.__BplusScannerTestHooks&&window.__CryptoAnalystTestHooks.journal.state.ready);
   const initial=await unchanged();
   const scanned=await page.evaluate(()=>window.__BplusScannerTestHooks.scan([{symbol:'SOLUSDT'},{symbol:'ETHUSDT'}],'240'));
   assert.equal(scanned.status,'COMPLETE',JSON.stringify(scanned));assert.equal(scanned.rows.length,2);
   assert.ok(scanned.rows.every(x=>x.status==='VALID'&&x.features&&x.quality==='VALID'),JSON.stringify(scanned));
   assert.deepEqual(await unchanged(),initial,'scan must not change chart, selected market, decision or journal');
   console.log('PASS independent real B1/B2 scanner pipeline on SOL/ETH fixtures, chart and journal unchanged',scanned.rows.map(x=>({symbol:x.symbol,status:x.status,structure:x.features.structure})));
  }
  const ts=Date.now();
  function tick(price,time,inst=subscription.instId){socket.send(JSON.stringify({arg:subscription,data:[{instId:inst,instType:'SWAP',last:String(price),ts:String(time)}]}));}
  tick(60200,ts);
  await page.waitForFunction(()=>document.getElementById('priceSourceLabel').textContent.includes('OKX WS Last')&&window.__CryptoAnalystTestHooks.chart.candles.at(-1).close===60200);
  tick(60300,ts+1);
  await page.waitForFunction(()=>window.__CryptoAnalystTestHooks.chart.candles.at(-1).close===60300);
  tick(50000,ts);tick(40000,ts+2,'OTHER-USDT-SWAP');
  await page.waitForTimeout(100);
  const after=await page.evaluate(()=>{const h=window.__CryptoAnalystTestHooks,d=[...h.state.snapshotsByKey.values()][0].dataset;return {closed:JSON.stringify(d.closedCandles),forming:JSON.stringify(d.formingCandle),req:h.state.requestSeq,decision:document.getElementById('decisionBadge').textContent,close:h.chart.candles.at(-1).close};});
  assert.equal(after.close,60300);delete after.close;assert.deepEqual(after,before);
  // A fresh WS price must be reapplied after a same-market REST refresh.
  // This reaches the controller binding removed during the earlier extraction.
  await page.evaluate(()=>document.getElementById('refreshBtn').click());
  await page.waitForFunction(req=>{const h=window.__CryptoAnalystTestHooks;return h.state.requestSeq>req&&h.state.lastCandleUpdate?.status==='UPDATED_AFTER_REST'&&h.chart.candles.at(-1).close===60300;},before.req,{timeout:8000});
  assert.equal(await page.evaluate(()=>[...window.__CryptoAnalystTestHooks.state.snapshotsByKey.values()][0].dataset.qualityReport.status),'VALID');
  console.log('PASS fresh OKX ticker reapplied after REST refresh');
  socket.close();await page.waitForFunction(()=>document.getElementById('priceSourceLabel').textContent.includes('OKX REST'));
  assert.deepEqual(bybit,[]);assert.deepEqual(faults,[]);
  console.log('PASS OKX live ticks update forming candle without REST, reject old/wrong instrument ticks and retain immutable analytical dataset; disconnect falls back');
  console.log('PASS unified OKX browser REST, chart, B1/B2 and causal pipeline; no Bybit traffic',result);
  if(process.env.CA_SCANNER_CORE==='1'){
   // Direct selection on chart without opening scanner; catalogue updates independently.
   await page.waitForFunction(()=>Array.from(document.querySelector('#caSymbol').options).some(o=>o.value==='SOLUSDT'));
   const graphSelected=async(sym,tf)=>{await page.waitForFunction(({sym,tf})=>{const h=window.__CryptoAnalystTestHooks;return h.state.symbol===sym&&h.state.interval===tf&&h.state.snapshotsByKey.get('okx:'+sym+':'+tf)?.dataset.qualityReport.status==='VALID'&&document.getElementById('chartTitle').textContent.includes(sym)},{sym,tf},{timeout:20000});};
   await page.locator('#caSymbol').selectOption('SOLUSDT');
   await graphSelected('SOLUSDT','240');
   assert.ok(await page.locator('#chartCanvas').isVisible());
   assert.ok(await page.evaluate(()=>window.__CryptoAnalystTestHooks.chart.candles.at(-1).close<200),'SOL chart must not retain BTC candles');
   await page.waitForFunction(()=>document.getElementById('connStatus').textContent.includes('WAIT_TICK'));
   assert.equal(subscription.instId,'SOL-USDT-SWAP');tick(155,Date.now());
   await page.waitForFunction(()=>window.__CryptoAnalystTestHooks.chart.candles.at(-1).close===155);
   await page.locator('#caSymbol').selectOption('BTCUSDT');await graphSelected('BTCUSDT','240');
   await page.locator('[data-ca-nav="scanner"]').click();
   await page.locator('#caUniverseRefresh').click();
   await page.waitForFunction(()=>!document.getElementById('caScanStart').disabled);
   assert.equal(await page.locator('.ca-scan-card').count(),0,'catalogue must never appear as event cards');
   assert.equal(await page.locator('#caScanChecked').textContent(),'0 / 3');
   await page.locator('#caScanTf').selectOption('D');await page.locator('#caScanStart').click();
   await page.waitForFunction(()=>document.getElementById('caScanStatus').textContent.startsWith('Готово.'));
   assert.equal(await page.locator('.ca-scan-card').count(),0,'blocked markets are not events');
   assert.match(await page.locator('.ca-scan-diagnostics summary').textContent(),/Блокировки: 3/);
   await page.locator('#caScanTf').selectOption('240');assert.match(await page.locator('#caScanStatus').textContent(),/Таймфрейм изменён/);
   await page.locator('#caScanStart').click();
   await page.waitForFunction(()=>document.getElementById('caScanStatus').textContent.startsWith('Готово.')&&!document.getElementById('caScanStart').disabled,null,{timeout:30000});
   assert.equal(await page.locator('#caScanChecked').textContent(),'3 / 3');
   assert.equal(await page.locator('.ca-scan-diagnostics').isVisible(),false);
   assert.equal(await page.getByRole('button',{name:'Открыть график',exact:true}).count(),0);
   await page.locator('#caScanFilter').selectOption('EVENT');
   assert.equal(await page.locator('.ca-scan-tags span:not([data-kind="EVENT"])').count(),0);
   await page.locator('#caScanFilter').selectOption('ALL');await page.screenshot({path:'dist/bplus-scanner-active.png',animations:'disabled'});
   // Deterministic UI-only event fixture, independent from analytical engine fixtures.
   await page.evaluate(()=>{
    const ui=window.__BplusScannerUiController;
    ui.unmount();
    const markets=['BTCUSDT','ETHUSDT','SOLUSDT'].map(symbol=>({symbol}));
    ui.mount({scanner:{cancel(){},async run(markets,interval,{onProgress}){const rows=markets.map(m=>({symbol:m.symbol,interval,status:'VALID',asOfMs:Date.now(),features:m.symbol==='SOLUSDT'?{events:[{type:'BOS',direction:'BULLISH'}],zones:[],retests:[],setups:[]}:{events:[],zones:[],retests:[],setups:[]}}));rows.forEach((row,i)=>onProgress({row,done:i+1,total:rows.length}));return {rows,status:'COMPLETE'};}},gate:{cooldownUntil:()=>0},fetchUniverse:async()=>({markets,asOfMs:Date.now(),eligibleCount:3}),isImpulseWatch:()=>false});
   });
   await page.waitForFunction(()=>!document.getElementById('caScanStart').disabled);
   assert.equal(await page.locator('.ca-scan-card').count(),0);
   await page.locator('#caScanStart').click();
   await page.waitForFunction(()=>document.getElementById('caScanStatus').textContent.startsWith('Готово.'));
   assert.equal(await page.locator('.ca-scan-card').count(),1);
   assert.equal(await page.locator('#caScanFound').textContent(),'1');
   await page.locator('#caScanFilter').selectOption('ZONE');assert.equal(await page.locator('.ca-scan-card').count(),0);
   await page.locator('#caScanFilter').selectOption('EVENT');assert.equal(await page.locator('.ca-scan-card').count(),1);
   await page.locator('.ca-scan-card[data-symbol="SOLUSDT"]').click();await graphSelected('SOLUSDT','240');
   assert.equal(await page.locator('#caSymbol').inputValue(),'SOLUSDT');
   assert.ok(await page.locator('#chartCanvas').isVisible());assert.deepEqual(faults,[]);
   const lifecycleBefore=await page.evaluate(()=>window.__BplusScannerUiController?.getLifecycleState());
   assert.ok(lifecycleBefore&&lifecycleBefore.mounted,'scanner UI controller must be mounted');
   assert.ok(lifecycleBefore.listeners>0,'scanner UI listeners must be tracked');
   assert.ok(lifecycleBefore.observers>0,'scanner UI observers must be tracked');
   assert.equal(lifecycleBefore.intervals,1,'scanner UI refresh interval must be tracked');
   assert.equal(await page.evaluate(()=>window.__BplusScannerUiController.unmount()),true);
   const lifecycleAfter=await page.evaluate(()=>window.__BplusScannerUiController.getLifecycleState());
   assert.deepEqual(lifecycleAfter,{mounted:false,listeners:0,observers:0,abortControllers:0,intervals:0});
   assert.equal(await page.evaluate(()=>window.__BplusScannerUiController.unmount()),false,'unmount must be idempotent');
   console.log('PASS direct chart selector, SOL distinct candles and WS, event-only results, daily block, scan filters and scanner UI lifecycle cleanup');
  }

  // Native 15M extension: verify the actual market switch, provider, quality and local structure.
  if(html.includes('data-tf="15"')){
   now=Date.now()-2000;
   const sym=await page.evaluate(()=>window.__CryptoAnalystTestHooks.state.symbol);
   if(await page.locator('#caInterval').count())await page.locator('#caInterval').selectOption('15');
   else await page.locator('#tfSeg button[data-tf="15"]').click();
   await page.waitForFunction(sym=>{const h=window.__CryptoAnalystTestHooks;return h.state.interval==='15'&&h.state.snapshotsByKey.get('okx:'+sym+':15')?.dataset.qualityReport.status==='VALID'&&document.getElementById('chartTitle').textContent.includes('15M')},sym,{timeout:20000});
   const local=await page.evaluate(sym=>{const h=window.__CryptoAnalystTestHooks,{dataset:d,analysis}=h.state.snapshotsByKey.get('okx:'+sym+':15'),b=h.runB2Analysis(d),c=d.canonicalSnapshot.candles_by_timeframe['15m'];return {n:c.length,step:c[1].open_time_ms-c[0].open_time_ms,final:c.every(x=>x.closed_state==='CONFIRMED'&&x.close_time_ms<=d.canonicalSnapshot.analysis_as_of_ms-500),quality:d.qualityReport.status,decision:analysis.decision,badge:document.getElementById('decisionBadge').textContent,b2:b.status,stage:b.stage,reasons:b.reasons,causal:b.causalEvidence?.status,projection:b.projection?.status,b7:b.setups?.status,forming:h.chart.candles.length}},sym);
   assert.equal(local.n,400);assert.equal(local.step,900000);assert.equal(local.final,true);assert.equal(local.quality,'VALID');assert.equal(local.decision,'WAIT');assert.equal(local.badge,'WAIT');assert.equal(local.b2,'VALID',JSON.stringify(local));assert.equal(local.causal,'VALID',JSON.stringify(local));assert.equal(local.projection,'VALID',JSON.stringify(local));assert.equal(local.b7,'VALID',JSON.stringify(local));assert.equal(local.forming,401);
   await page.waitForFunction(()=>document.getElementById('connStatus').textContent.includes('WAIT_TICK'),null,{timeout:10000});
   assert.equal(subscription.instId,sym.slice(0,-4)+'-USDT-SWAP');
   if(Math.floor(Date.now()/900000)===Math.floor(now/900000)){
    const closed=await page.evaluate(sym=>JSON.stringify(window.__CryptoAnalystTestHooks.state.snapshotsByKey.get('okx:'+sym+':15').dataset.closedCandles),sym);
    tick(12345,Date.now());await page.waitForFunction(()=>window.__CryptoAnalystTestHooks.chart.candles.at(-1).close===12345);
    assert.equal(await page.evaluate(sym=>JSON.stringify(window.__CryptoAnalystTestHooks.state.snapshotsByKey.get('okx:'+sym+':15').dataset.closedCandles),sym),closed);
   }
   now=Date.now()-2000;
   if(await page.locator('#caInterval').count())await page.locator('#caInterval').selectOption('240');else await page.locator('#tfSeg button[data-tf="240"]').click();
   await page.waitForFunction(()=>{const h=window.__CryptoAnalystTestHooks;return h.state.interval==='240'&&document.getElementById('chartTitle').textContent.includes('4H')&&h.chart.candles.length===401});
   assert.deepEqual(faults,[]);assert.deepEqual(bybit,[]);console.log('PASS 15M native OKX chart, B1/B2/B7, WAIT, closed-candle isolation and return to 4H',local);
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

const assert=require('node:assert/strict');const fs=require('node:fs');const {chromium,webkit}=require('playwright');
(async()=>{const engine=process.env.CA_BROWSER==='webkit'?webkit:chromium;
const browser=await engine.launch({headless:true,...(engine===chromium?{args:['--no-sandbox']}:{})});
try{const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),page=await ctx.newPage(),errors=[],seen=[];
const t=Date.UTC(2026,11,4,12,34,30);
await page.clock.setFixedTime(new Date(t));
await ctx.routeWebSocket(/.*/,s=>s.close());page.on('pageerror',e=>errors.push(String(e)));
const html=fs.readFileSync(process.argv[2],'utf8');
await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname==='preview.test')return r.fulfill({status:200,contentType:'text/html',body:html});if(u.hostname!=='www.okx.com')return r.abort();const p=u.pathname,q=u.searchParams,inst=q.get('instId')||'BTC-USDT-SWAP',price=inst.startsWith('BTC')?82000:2000;let data=[];
if(p.endsWith('/time'))data=[{ts:String(t)}];else if(p.endsWith('/candles')){const tf=q.get('bar'),step={'1m':60000,'5m':300000,'15m':900000,'1H':3600000,'4H':14400000,'1Dutc':86400000}[tf];assert.ok(step,tf);seen.push([inst,tf]);const end=q.has('after')?Number(q.get('after'))-step:Math.floor(t/step)*step;for(let i=0;i<Number(q.get('limit'));i++){const ts=end-i*step,v=price+Math.floor(ts/step)%100/10;data.push([String(ts),String(v),String(v+2),String(v-2),String(v+1),'10','10',String(v*10),ts+step<=t?'1':'0']);}}else if(p.endsWith('/ticker'))data=[{instId:inst,instType:'SWAP',last:String(price),ts:String(t)}];
return r.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({code:'0',data})});});
await page.goto('https://preview.test/?test=1&venue=okx');
await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.chart?.candles?.length>300);
await page.waitForSelector('#caInterval');await page.locator('#caInterval').selectOption('1');
await page.waitForFunction(()=>{const h=window.__CryptoAnalystTestHooks,x=h?.state?.snapshotsByKey?.get('okx:BTCUSDT:1');return x?.dataset?.qualityReport?.status==='VALID'&&h.chart.candles.length>300&&h.state.interval==='1'});
const result=await page.evaluate(()=>{const h=window.__CryptoAnalystTestHooks,x=h.state.snapshotsByKey.get('okx:BTCUSDT:1');return {count:h.chart.candles.length,closedCount:h.chart.closedCount,interval:h.state.interval,decision:x.analysis.decision,stage:h.runB2Analysis(x.dataset).stage,journal:h.journal.canCapture(),step:x.dataset.allCandles[1].ts-x.dataset.allCandles[0].ts}});
assert.equal(result.step,60000);assert.equal(result.decision,'WAIT');assert.equal(result.stage,'CHART_ONLY');assert.equal(result.journal,false);assert.ok(result.closedCount>=400);assert.ok(seen.some(x=>x[1]==='1m'));assert.match(await page.locator('#chartTitle').textContent(),/1M/);
await page.locator('#caInterval').selectOption('5');await page.waitForFunction(()=>{const h=window.__CryptoAnalystTestHooks;return h?.state?.interval==='5'&&h.state.snapshotsByKey.get('okx:BTCUSDT:5')?.dataset?.qualityReport?.status==='VALID'});assert.match(await page.locator('#chartTitle').textContent(),/5M/);
// Read-only B2C projection must be visible only on the large-core timeframes.
for(const interval of ['60','240','D']){
 await page.locator('#caInterval').selectOption(interval);
 await page.waitForFunction(tf=>{const h=window.__CryptoAnalystTestHooks;return h?.state?.interval===tf&&h.state.snapshotsByKey.get('okx:BTCUSDT:'+tf)?.dataset?.qualityReport?.status==='VALID'},interval);
 const view=await page.evaluate(tf=>{const h=window.__CryptoAnalystTestHooks,x=h.state.snapshotsByKey.get('okx:BTCUSDT:'+tf),r=h.runB2Analysis(x.dataset);return {status:r.status,levels:r.b2c?.confirmed_levels_as_of}},interval);
 assert.equal(view.status,'VALID');assert.equal(view.levels?.decision_authority,'NONE');
 await page.waitForFunction(()=>document.getElementById('b2StructureList').textContent.includes('Защищённый уровень · актуальный'));
}
await page.evaluate(()=>document.getElementById('decisionTabBtn').click());
assert.equal(await page.locator('#legacyBasicDecision').count(),1);
assert.equal(await page.locator('#manualRiskPlanner').count(),1);
assert.equal(await page.locator('#legacyBasicDecision').isVisible(),false);
assert.equal(await page.locator('#manualRiskPlanner').isVisible(),false);
assert.equal(await page.locator('#openSpotFromDecision').isVisible(),true);
await page.locator('#openSpotFromDecision').click();
assert.equal(await page.locator('#integratedR1Card').isVisible(),true);
assert.equal(await page.locator('#spotResearchPreview').isVisible(),true);
assert.equal(await page.locator('#tradeJournalSpot').isVisible(),true);
assert.deepEqual(errors,[]);console.log('PASS',JSON.stringify({engine:engine.name(),result,old5m:'valid',requests:seen}));}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});

'use strict';
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createOkxRequestGate}=require('../src/app/scanner/okx-request-gate.cjs');
const htmlPath=process.env.CA_TEST_HTML||'dist/bplus-scanner-phone.html';
const html=fs.readFileSync(htmlPath,'utf8');
if(htmlPath.includes('bplus-esm-'))require('../tools/build-bplus-esm.cjs').verifyEsmArtifact(htmlPath,['src/app/browser-entry.mjs','src/data/okx-rest-adapter.mjs']);
const report={source:'OKX real public REST via test transport bridge; browser B1/B2/Squeeze scanner',startedAt:new Date().toISOString(),status:'FAILED',runs:[],transportErrors:[],pageErrors:[]};
let calls=0,browser,server;
const gate=createOkxRequestGate();
(async()=>{
 try{
  server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html; charset=utf-8'});r.end(html)});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.on('pageerror',e=>report.pageErrors.push(e.message));
  await page.routeWebSocket(/.*/,s=>s.close());
  await page.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.hostname==='127.0.0.1')return r.continue();
   if(url.hostname!=='www.okx.com')return r.abort();
   try{calls++;const j=await gate.request(url.pathname+url.search);return r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(j)})}
   catch(e){report.transportErrors.push(String(e?.message||e));return r.abort()}
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/?test=1&venue=okx');
  assert.equal(await page.evaluate(()=>typeof window.__BplusSelectChartMarket),'function','MARKET_SELECTION_BOOTSTRAP');
  await page.waitForFunction(()=>window.__BplusScannerTestHooks&&window.__CryptoAnalystTestHooks?.journal.state.ready);
  const catalog=await page.evaluate(()=>window.__BplusScannerTestHooks.universe());
  report.eligibleCount=catalog.eligibleCount;report.selected=catalog.markets.map(m=>({symbol:m.symbol,category:m.instCategory,listedAtMs:m.listedAtMs,turnover:m.approxTurnoverUSDT,spread:m.spreadBps}));
  assert.equal(catalog.markets.length,25,'LIVE_UNIVERSE_COUNT');
  assert.ok(catalog.markets.every(m=>m.instCategory==='1'),'LIVE_CRYPTO_ONLY');
  // Run 4H on full universe; keep other timeframe checks bounded to three representative liquid contracts.
  const {historyPreflight}=require('../src/app/scanner/scan-scheduler.cjs');
  const dailyEligible=catalog.markets.filter(m=>!historyPreflight(m,'D',catalog.asOfMs)).slice(0,3);
  assert.equal(dailyEligible.length,3,'INSUFFICIENT_DAILY_ELIGIBLE_SAMPLE');
  const dailyShort=catalog.markets.filter(m=>historyPreflight(m,'D',catalog.asOfMs)).slice(0,1);
  // Three eligible daily assets plus an explicit insufficient-history negative control.
  for(const [interval,markets] of [['240',catalog.markets],['60',catalog.markets.slice(0,3)],['D',[...dailyEligible,...dailyShort]]]){
   const expectedBlocked=markets.filter(m=>historyPreflight(m,interval,catalog.asOfMs)).map(m=>m.symbol);
   const started=Date.now();
   const out=await page.evaluate(({markets,interval})=>window.__BplusScannerTestHooks.scan(markets,interval),{markets,interval});
   const valid=out.rows.filter(r=>r.status==='VALID');
   const featureCounts={zones:0,events:0,retests:0,impulse:0,squeeze:0,setups:0};
   for(const r of valid){
    const f=r.features;
    assert.ok(f&&r.quality==='VALID'&&r.interval===interval);
    const step={'60':3600000,'240':14400000,D:86400000}[interval];
    assert.ok([...f.events,...f.retests,...(f.setups||[])].every(e=>Number.isSafeInteger(e.availableAtMs)&&e.availableAtMs<=r.asOfMs&&e.availableAtMs>=r.asOfMs-3*step),'STALE_OR_FUTURE_EVIDENCE');
    assert.ok(f.retests.every(e=>typeof e.id==='string'&&e.reconstructed===true),'RETEST_PROVENANCE');
    featureCounts.zones+=f.zones.length;featureCounts.events+=f.events.length;featureCounts.retests+=f.retests.length;
    featureCounts.impulse+=Number(['BULLISH_IMPULSE','BEARISH_IMPULSE','STRONG_SELL_OFF','SELL_OFF_PARTIAL_EVIDENCE'].includes(f.impulse?.classification));
    featureCounts.squeeze+=Number(f.squeeze?.state==='SQUEEZE'||f.squeeze?.event==='RELEASE');featureCounts.setups+=(f.setups||[]).length;
   }
   assert.deepEqual(out.rows.filter(r=>r.reason==='INSUFFICIENT_LISTING_HISTORY').map(r=>r.symbol).sort(),expectedBlocked.sort(),'LISTING_GATE_MISMATCH');
   assert.ok(out.rows.filter(r=>expectedBlocked.includes(r.symbol)).every(r=>r.status==='BLOCKED'&&r.features===null));
   report.runs.push({interval,selected:markets.length,valid:valid.length,expectedBlocked:expectedBlocked.length,status:out.status,durationMs:Date.now()-started,featureCounts,rows:out.rows});
   console.log(JSON.stringify({interval,selected:markets.length,valid:valid.length,featureCounts,status:out.status,durationMs:Date.now()-started,blocked:out.rows.filter(r=>r.status!=='VALID').map(r=>({symbol:r.symbol,reason:r.reason}))}));
  }
  assert.deepEqual(report.pageErrors,[]);
  assert.equal(report.runs.length,3);
  assert.ok(report.runs.every(r=>r.status==='COMPLETE'&&r.valid+r.expectedBlocked===r.selected),'LIVE_ANALYSIS_PARTIAL');
  report.status='COMPLETE';
 }catch(e){report.error=String(e?.message||e);process.exitCode=1;console.error(report.error)}
 finally{
  report.requests=calls;report.finishedAt=new Date().toISOString();
  fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/bplus-scanner-live-analysis.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify({status:report.status,requests:calls,runs:report.runs.map(r=>({interval:r.interval,selected:r.selected,valid:r.valid,expectedBlocked:r.expectedBlocked})),transportErrors:report.transportErrors,pageErrors:report.pageErrors,error:report.error}));
  if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));
 }
})();

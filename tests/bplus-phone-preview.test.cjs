'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const browserType=process.env.CA_BROWSER==='webkit'?webkit:chromium;
const html=fs.readFileSync(process.env.CA_TEST_HTML||'dist/bplus-phone-preview.html','utf8');
(async()=>{
 const server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html; charset=utf-8'});r.end(html)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844}});
  const requests=[];
  await c.route('**/*',r=>{requests.push(r.request().url());return r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort()});
  await c.routeWebSocket(/.*/,s=>s.close());
  await c.addInitScript(()=>{
    const keys=['cryptoAnalyst.marketJournal.v1','cryptoAnalyst.googleDriveBackupFolder.v1','crypto-analyst:avwap:checkpoint:v1'];
    for(const k of keys)localStorage.setItem(k,'stable-sentinel');
    window.previewStorageOps=[];window.previewDbOps=[];
    for(const name of ['getItem','setItem','removeItem']){
      const original=Storage.prototype[name];Storage.prototype[name]=function(key,...args){window.previewStorageOps.push([name,key]);return original.call(this,key,...args)};
    }
    const original=IDBFactory.prototype.open;
    IDBFactory.prototype.open=function(name,...args){window.previewDbOps.push(name);return original.call(this,name,...args)};
  });
  const page=await c.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?test=1&venue=okx');
  await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.journal.state.ready&&document.body.classList.contains('ca-future'));
  if(process.env.CA_SCANNER_CORE==='1'){assert.equal(await page.locator('#caSymbol option').count(),25);assert.ok(await page.locator('#caSymbol option[value="SOLUSDT"]').count());await page.locator('[data-ca-nav="scanner"]').click();assert.ok(await page.locator('#caUniverseRefresh').isVisible());assert.ok(await page.locator('#caScanStart').isDisabled());}
  const storage=await page.evaluate(()=>({ops:window.previewStorageOps.slice(),db:window.previewDbOps.slice(),observations:window.__CryptoAnalystTestHooks.journal.state.envelope.observations.length}));
  assert.equal(storage.observations,0);assert.ok(storage.db.includes('bplus-preview:cryptoAnalyst.journalArchive.v1'),JSON.stringify(storage));
  assert.ok(storage.db.every(x=>x.startsWith('bplus-preview:')),JSON.stringify(storage));
  assert.ok(storage.ops.every(x=>x[1].startsWith('bplus-preview:')),JSON.stringify(storage));
  assert.equal(await page.locator('#cloudSignInBtn').isDisabled(),true);
  assert.equal(await page.locator('#driveChooseFolderBtn').isDisabled(),true);
  assert.equal(await page.locator('#cloudPushBtn').isDisabled(),true);
  if(html.includes('bplus-esm-phone-candidate')){
    assert.equal(await page.locator('#cloudAuthPanel').isVisible(),false);
    assert.equal(await page.locator('#driveBackupPanel').isVisible(),false);
    assert.match(await page.locator('#previewJournalLocalHint').textContent(),/Экспорт JSON/);
    assert.equal(await page.locator('#previewCloudEnableBtn').count(),1);
    assert.equal(await page.locator('#cloudAuthPanel').getAttribute('aria-hidden'),'true');
    assert.match(await page.locator('#previewCloudConnectStatus').textContent(),/выключена/);
    if(html.includes('manualRiskPlanner')){
      await page.evaluate(()=>{document.getElementById('manualRiskPlanner').open=true;});
      const input={balance:1000,riskPct:1,maxRiskPct:1,entry:100,stop:95,target:110,leverage:2,maxLeverage:3,marginPct:100,feeBps:0,slippageBps:0,fundingBps:0,qtyStep:.01};
      await page.evaluate(values=>{for(const [key,value] of Object.entries(values))document.getElementById('manualRisk_'+key).value=String(value);document.querySelector('#manualRiskPlanner form').requestSubmit();},input);
      assert.match(await page.locator('#manualRiskOutput').textContent(),/Количество: 2\b/);
      assert.match(await page.locator('#manualRiskOutput').textContent(),/Расчётный убыток при стопе: 10 USDT/);
      await page.evaluate(()=>{document.getElementById('manualRisk_riskPct').value='2';document.querySelector('#manualRiskPlanner form').requestSubmit();});
      assert.match(await page.locator('#manualRiskOutput').textContent(),/Нет расчёта/);
      console.log('PASS manual risk planner in isolated phone build');
    }
  }
  assert.ok(requests.every(x=>!/supabase|googleapis|accounts.google.com|gstatic/i.test(x)),JSON.stringify(requests));
  assert.deepEqual(errors,[]);
  // Native isolated preview: opt-in, mock HTTPS + mock SDK, no real writes.
  if(html.includes('bplus-esm-phone-candidate')){
    const cloud=await browser.newContext({viewport:{width:390,height:844},ignoreHTTPSErrors:true});
    try{
      const net=[];
      await cloud.route('**/*',r=>{
        const url=r.request().url();net.push(url);
        if(url.startsWith('https://preview.test/'))return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html});
        if(url==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js')return r.fulfill({status:200,contentType:'application/javascript',body:`window.__mockCloudCalls=[];window.supabase={createClient:(url,key,opts)=>{window.__mockCloudCalls.push(['client',opts.auth.storageKey]);const session={user:{id:'mock-user',email:'mock@example.invalid'}};return {auth:{getSession:async()=>({data:{session},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signInWithOAuth:async()=>({error:null}),signOut:async()=>({error:null})},from:(table)=>{window.__mockCloudCalls.push(['from',table]);const rows=window.__mockRows??(window.__mockRows=new Map());return {insert:async row=>{window.__mockCloudCalls.push(['insert',row.record_key]);if(rows.has(row.record_key))return {error:{code:'23505'}};rows.set(row.record_key,row);return {error:null};},select:(fields,opts)=>{const filters={};const q={eq:(k,v)=>{filters[k]=v;return q;},single:async()=>({data:rows.get(filters.record_key),error:null}),then:(resolve,reject)=>Promise.resolve({count:[...rows.values()].filter(r=>r.user_id===filters.user_id).length,error:null}).then(resolve,reject)};return q;}};}};}};`});
        return r.abort();
      });
      await cloud.routeWebSocket(/.*/,s=>s.close());
      const cp=await cloud.newPage(),cloudErrors=[];cp.on('pageerror',e=>cloudErrors.push(e.message));
      await cp.goto('https://preview.test/?test=1&venue=okx');
      await cp.waitForFunction(()=>window.__CryptoAnalystTestHooks?.journal.state.ready&&document.getElementById('previewCloudEnableBtn'));
      assert.ok(net.every(u=>!/supabase|jsdelivr/i.test(u)),'SDK must not load before opt-in');
      await cp.evaluate(()=>document.getElementById('previewCloudEnableBtn').click());
      await cp.waitForFunction(()=>document.getElementById('previewCloudEnableBtn').hidden===true);
      assert.equal(await cp.locator('#cloudPushBtn').isDisabled(),false);
      assert.equal(await cp.locator('#cloudAuthPanel').getAttribute('aria-hidden'),null);
      assert.deepEqual(await cp.evaluate(()=>window.__mockCloudCalls),[['client','bplus-preview:supabase-auth.v1']]);
      assert.equal(await cp.evaluate(()=>localStorage.getItem('bplus-preview:cloudEnabled.v1')),'1');
      await cp.locator('[data-ca-nav="journal"]').click();
      await cp.evaluate(()=>{document.getElementById('caJournalBackup').open=true;window.confirm=()=>{throw Error('Native confirm must not be used');};});
      const t=Date.now()-10000;
      const fixture={format:'crypto-analyst-journal',formatVersion:1,exportedAt:null,observations:[{id:'cloud-fixture-15m',recordType:'observation',schemaVersion:1,capturedAtMs:t,capturedAt:new Date(t).toISOString(),market:{symbol:'BTCUSDT',interval:'15'},decision:'WAIT',priceContext:{lastPrice:60000,source:'fixture'},dataQuality:{status:'VALID',reasonCodes:[]},analysisSnapshot:{reasons:[]},candleWindow:[{ts:t-6000,closeTs:t-5000,finality:'closed',open:60000,high:60001,low:59999,close:60000,volume:1,turnover:60000}]}],followups:[],actualTrades:[]};
      await cp.evaluate(data=>window.__CryptoAnalystTestHooks.journal.importEnvelope(data),fixture);
      await cp.locator('#cloudPushBtn').click();
      assert.match(await cp.locator('#cloudPushStatus').textContent(),/Отметьте согласие/);
      assert.deepEqual(await cp.evaluate(()=>window.__mockCloudCalls),[['client','bplus-preview:supabase-auth.v1']]);
      await cp.locator('#previewCloudConsent').check();
      await cp.locator('#cloudPushBtn').click();
      await cp.waitForFunction(()=>document.getElementById('cloudPushStatus').textContent.includes('Отправка подтверждена'));
      assert.match(await cp.locator('#cloudPushStatus').textContent(),/1\/1/);
      assert.deepEqual(await cp.evaluate(()=>[...window.__mockRows.values()].map(r=>[r.user_id,r.record_key,r.payload.market.interval])),[['mock-user','cloud-fixture-15m','15']]);
      await cp.locator('#cloudPauseBtn').click();
      assert.equal(await cp.locator('#previewCloudConsent').isChecked(),false);
      assert.match(await cp.locator('#cloudPushStatus').textContent(),/Автоотправка остановлена/);
      console.log('PASS actual journal button, explicit inline consent, 15M record insert/readback, pause, no native dialog (mock server)');
      await cp.reload();await cp.waitForFunction(()=>document.getElementById('previewCloudEnableBtn')?.hidden===true);
      assert.deepEqual(await cp.evaluate(()=>window.__mockCloudCalls),[['client','bplus-preview:supabase-auth.v1']]);
      assert.equal(await cp.locator('#previewCloudConsent').isChecked(),false);
      assert.deepEqual(cloudErrors,[]);
      console.log('PASS isolated Supabase explicit opt-in, namespaced auth, reload, no implicit writes');
    }finally{await cloud.close();}
  }
  console.log('PASS isolated phone preview: no stable journal/checkpoint access, separate IndexedDB, cloud off by default');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});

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
        if(url==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js')return r.fulfill({status:200,contentType:'application/javascript',body:`window.__mockCloudCalls=[];window.supabase={createClient:(url,key,opts)=>{window.__mockCloudCalls.push(['client',opts.auth.storageKey]);const session={user:{id:'mock-user',email:'mock@example.invalid'}};return {auth:{getSession:async()=>({data:{session},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signInWithOAuth:async()=>({error:null}),signOut:async()=>({error:null})},from:()=>{window.__mockCloudCalls.push(['from']);throw new Error('No upload expected without consent');}};}};`});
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
      await cp.reload();await cp.waitForFunction(()=>document.getElementById('previewCloudEnableBtn')?.hidden===true);
      assert.deepEqual(await cp.evaluate(()=>window.__mockCloudCalls),[['client','bplus-preview:supabase-auth.v1']]);
      assert.deepEqual(cloudErrors,[]);
      console.log('PASS isolated Supabase explicit opt-in, namespaced auth, reload, no implicit writes');
    }finally{await cloud.close();}
  }
  console.log('PASS isolated phone preview: no stable journal/checkpoint access, separate IndexedDB, cloud off by default');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require('playwright');
const html=fs.readFileSync('dist/bplus-visual.html','utf8');
(async()=>{
 const server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html; charset=utf-8'});r.end(html)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844}});
  await c.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  await c.routeWebSocket(/.*/,s=>s.close());
  const page=await c.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?test=1&venue=okx');
  await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.journal.state.ready&&document.body.classList.contains('ca-future'));
  assert.equal(await page.locator('.ca-bottom-nav button').count(),5);
  assert.equal(await page.locator('.ca-brandbar .brand-title').textContent(),'Crypto Analyst');
  assert.equal(await page.locator('.ca-timeline').textContent(),'Пока нет сохранённых наблюдений.');
  assert.ok(!(await page.locator('.ca-scenario').textContent()).includes('68%'));
  await page.locator('[data-ca-nav="journal"]').click();assert.ok(await page.locator('#journalCard').isVisible());
  await page.locator('[data-ca-nav="analysis"]').click();assert.ok(await page.locator('#structureTabContent').isVisible());
  await page.locator('[data-ca-nav="scanner"]').click();assert.ok(await page.locator('#caScanner').isVisible());
  await page.locator('[data-ca-nav="menu"]').click();await page.locator('.ca-menu button').filter({hasText:'Качество'}).click();assert.ok(await page.locator('#dataTabContent').isVisible());
  await page.locator('[data-ca-nav="chart"]').click();assert.ok(await page.locator('#chartCanvas').isVisible());
  await page.locator('#caFullscreen').click();assert.equal(await page.locator('.ca-insights').isVisible(),false);await page.locator('#caFullscreen').click();
  const assets=await page.evaluate(async()=>{for(const prop of ['--ca-space','--ca-mountain']){const raw=getComputedStyle(document.body).getPropertyValue(prop);const im=new Image();im.src=raw.match(/url\(["']?(.*?)["']?\)/)[1];await im.decode();}return true});
  assert.equal(assets,true);
  for(const [width,height] of [[390,844],[844,390],[1440,900]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(120);
    const m=await page.evaluate(()=>({w:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,chart:document.getElementById('chartCanvas').getBoundingClientRect().width}));
    assert.ok(m.w<=m.client+1,JSON.stringify(m));assert.ok(m.chart>=280,JSON.stringify(m));
    if(width===844)assert.equal(await page.locator('.ca-insights').isVisible(),false);
  }
  assert.deepStrictEqual(errors,[]);await c.close();
  console.log('PASS approved visual candidate: navigation, no fake data, assets decode, chart fullscreen, portrait/landscape/desktop layout');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});

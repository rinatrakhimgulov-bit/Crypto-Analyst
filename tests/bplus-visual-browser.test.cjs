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
  assert.equal(await page.locator('.ca-chart-key').isVisible(),false,'no legend on empty graph');
  assert.ok(!(await page.locator('.ca-scenario').textContent()).includes('68%'));
  assert.equal(await page.locator('#analysisTabContent .ca-summary,#analysisTabContent .ca-scenario').count(),0);
  assert.ok(await page.locator('#analysisTabContent .ca-tool-rail').isVisible());
  await page.locator('[data-ca-nav="journal"]').click();assert.ok(await page.locator('#journalCard').isVisible());assert.ok(await page.locator('#journalCard .ca-journal-overview').isVisible());
  await page.locator('[data-ca-nav="analysis"]').click();assert.ok(await page.locator('#structureTabContent').isVisible());assert.ok(await page.locator('#structureTabContent .ca-scenario').isVisible());
  await page.locator('[data-ca-nav="scanner"]').click();assert.ok(await page.locator('#caScanner').isVisible());
  await page.locator('[data-ca-nav="menu"]').click();await page.locator('.ca-menu button').filter({hasText:'Качество'}).click();assert.ok(await page.locator('#dataTabContent').isVisible());
  await page.locator('[data-ca-nav="chart"]').click();assert.ok(await page.locator('#chartCanvas').isVisible());
  await page.locator('#caFullscreen').click();assert.equal(await page.locator('.ca-insights').isVisible(),false);await page.locator('#caFullscreen').click();
  assert.equal(await page.locator('.ca-mountains,.ca-footer').count(),0);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.ca-brandbar')).backgroundImage.includes('url(')),false);
  assert.equal(await page.locator('#caSymbol').inputValue(),'BTCUSDT');
  assert.equal(await page.locator('#caInterval').inputValue(),'240');
  await page.locator('#caSymbol').selectOption('ETHUSDT');
  assert.equal(await page.evaluate(()=>window.__CryptoAnalystTestHooks.state.symbol),'ETHUSDT');
  await page.locator('#caSymbol').selectOption('BTCUSDT');
  await page.locator('#caInterval').selectOption('60');
  assert.equal(await page.evaluate(()=>window.__CryptoAnalystTestHooks.state.interval),'60');
  await page.locator('#caInterval').selectOption('240');
  await page.locator('#caRailLayers').click();
  assert.ok(await page.locator('#chartLayerControls').isVisible());
  await page.locator('#caLayerToggle').click();
  assert.ok(!(await page.locator('#chartLayerControls').isVisible()));
  assert.equal(await page.locator('.ca-summary-tabs button svg').count(),3);
  assert.equal(await page.locator('.ca-scenario-meta').count(),1);
  assert.ok((await page.locator('.ca-scenario-meta').textContent()).includes('Не рассчитана'));
  await page.screenshot({path:'dist/bplus-empty-portrait.png',fullPage:true,animations:'disabled'});
  for(const [width,height] of [[390,844],[844,390],[1440,900]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(120);
    const m=await page.evaluate(()=>({w:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,chart:document.getElementById('chartCanvas').getBoundingClientRect().width}));
    assert.ok(m.w<=m.client+1,JSON.stringify(m));assert.ok(m.chart>=280,JSON.stringify(m));
    const geometry=await page.evaluate(()=>({app:document.querySelector('.app').getBoundingClientRect().bottom,nav:document.querySelector('.ca-bottom-nav').getBoundingClientRect().top}));
    const chart=await page.locator('#chartCanvas').boundingBox();
    if(width===844){
      assert.equal(await page.locator('.ca-bottom-nav').isVisible(),false);assert.equal(await page.locator('.topbar').isVisible(),false);
      assert.ok(chart&&chart.height>=height*.85&&chart.width>=width*.85,'automatic landscape focus '+JSON.stringify(chart));
      assert.ok(await page.locator('#caLandscapePanels').isVisible());assert.ok(await page.locator('.ca-landscape-quote').isVisible());
      await page.screenshot({path:'dist/bplus-empty-landscape.png',fullPage:true,animations:'disabled'});
      await page.locator('#caLandscapePanels').click();assert.ok(await page.locator('.ca-bottom-nav').isVisible());assert.ok(await page.locator('.topbar').isVisible());
      await page.locator('#caLandscapePanels').click();assert.equal(await page.locator('.ca-bottom-nav').isVisible(),false);
      await page.locator('#caRailLayers').click();assert.ok(await page.locator('#chartLayerControls').isVisible());await page.locator('#caRailLayers').click();
      await page.setViewportSize({width:390,height:844});await page.waitForTimeout(120);assert.ok(await page.locator('.ca-bottom-nav').isVisible());assert.ok(await page.locator('.topbar').isVisible());assert.equal(await page.locator('#caLandscapePanels').isVisible(),false);
    }else{assert.ok(geometry.app<=geometry.nav+1,'navigation row');assert.ok(chart&&chart.y+chart.height<=geometry.nav+1,'chart fits above nav');if(width===390)assert.ok(chart.height>=height*.5,'portrait chart height');}
    if(width===1440)await page.screenshot({path:'dist/bplus-empty-desktop.png',fullPage:true,animations:'disabled'});
  }
  assert.deepStrictEqual(errors,[]);await c.close();
  console.log('PASS approved visual candidate: navigation, no fake data, no decorative scenes, instrument/timeframe selectors, layer controls, chart fullscreen, portrait/landscape/desktop layout');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});

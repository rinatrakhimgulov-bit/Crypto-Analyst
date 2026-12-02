'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),http=require('node:http');
const {chromium}=require('playwright');
const html=fs.readFileSync(process.env.CA_TEST_HTML || 'CryptoAnalyst_StageA_S6_updated.html','utf8');
if(html.includes('bplus-esm-')&&html.includes('-candidate')){
 require('../tools/build-bplus-esm.cjs').verifyEsmArtifact(process.env.CA_TEST_HTML,['src/journal/journal-local-archive.mjs']);
}else{
const {ENGINES,renderAnalysisModule}=require('../tools/render-analysis-esm.cjs');
const path=require('node:path');
const descriptor=ENGINES.find(e=>e.name==='JournalLocalArchive');
const archiveSource=fs.readFileSync(descriptor.old,'utf8');
const candidate=html.includes('bplus-modular-runtime-candidate')||html.includes('bplus-approved-visual-candidate')||html.includes('bplus-scanner-core-candidate')||html.includes('bplus-phone-preview-isolated-v1')||html.includes('bplus-scanner-phone-isolated-v1');
let archive=candidate?renderAnalysisModule(path.resolve(__dirname,'..'),{path:descriptor.old,baseline_blob:descriptor.blob},archiveSource):archiveSource.trim();
if(html.includes('bplus-phone-preview-isolated-v1')||html.includes('bplus-scanner-phone-isolated-v1'))archive=archive.replace("'cryptoAnalyst.journalArchive.v1'","'bplus-preview:cryptoAnalyst.journalArchive.v1'");
assert.ok(html.includes(archive),'journal archive source parity');
if(candidate)assert.ok(!html.includes('root.JournalLocalArchive'),'candidate archive must not publish a global property');
}
const fixture=(id,blob='')=>{const t=Date.now()-10000;return {id,recordType:'observation',schemaVersion:1,capturedAtMs:t,capturedAt:new Date(t).toISOString(),market:{symbol:'BTCUSDT',interval:'240'},decision:'WAIT',priceContext:{lastPrice:60000,source:'fixture'},dataQuality:{status:'VALID',reasonCodes:[]},analysisSnapshot:{reasons:[],blob},candleWindow:[{ts:t-6000,closeTs:t-5000,finality:'closed',open:60000,high:60001,low:59999,close:60000,volume:1,turnover:60000}]}};
const envelope=observations=>({format:'crypto-analyst-journal',formatVersion:1,exportedAt:null,observations,followups:[],actualTrades:[]});
(async()=>{
 const legacy=envelope([fixture('legacy-record')]);
 const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end(html);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
  await context.addInitScript(raw=>{if(!localStorage.getItem('cryptoAnalyst.marketJournal.v1'))localStorage.setItem('cryptoAnalyst.marketJournal.v1',raw);},JSON.stringify(legacy));
  const page=await context.newPage();
  const url='http://127.0.0.1:'+server.address().port+'/?test=1';
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.journal.state.ready);
  let state=await page.evaluate(()=>({mode:window.__CryptoAnalystTestHooks.journal.state.storageMode,count:window.__CryptoAnalystTestHooks.journal.state.envelope.observations.length}));
  assert.deepEqual(state,{mode:'indexeddb',count:1});
  const big=envelope([fixture('big-record','x'.repeat(4000000))]);
  const result=await page.evaluate(async data=>{
   const journal=window.__CryptoAnalystTestHooks.journal;
   Storage.prototype.setItem=function(){throw Error('simulated localStorage quota');};
   await journal.importEnvelope(data);
   const count=journal.state.envelope.observations.length;
   let conflict=false;
   data.observations[0].decision='SHORT';
   try{await journal.importEnvelope(data);}catch(e){conflict=true;}
   return {count,conflict,legacy:localStorage.getItem('cryptoAnalyst.marketJournal.v1')};
  },big);
  assert.equal(result.count,2);assert.equal(result.conflict,true);assert.equal(result.legacy,JSON.stringify(legacy));
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.journal.state.ready);
  assert.deepEqual(await page.evaluate(()=>window.__CryptoAnalystTestHooks.journal.state.envelope.observations.map(x=>x.id)),['legacy-record','big-record']);
  console.log('IndexedDB migration, 4 MB record under localStorage quota, conflict rejection, reload and original preservation PASS');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

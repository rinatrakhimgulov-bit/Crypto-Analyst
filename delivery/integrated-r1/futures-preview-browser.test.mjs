import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {build} from 'esbuild';
import http from 'node:http';
import {inspectPath,summarizeDirection} from './tools/split-runtime/direction-audit.mjs';
import {activeHypotheses} from './tools/split-runtime/futures-preview.mjs';
const m=60000,base=Date.UTC(2026,9,5),ref=(side)=>({status:'REFERENCE_ONLY',fill:base,entry:100,stop:side==='LONG'?95:105,target:side==='LONG'?110:90});
const bar=(high,low)=>new Map([[base,{ts:base,high,low}]]);
assert.equal(inspectPath('LONG',ref('LONG'),bar(111,99)).first,'TP');
assert.equal(inspectPath('SHORT',ref('SHORT'),bar(101,89)).first,'TP');
assert.equal(inspectPath('LONG',ref('LONG'),bar(111,94)).first,'AMBIGUOUS');
assert.equal(inspectPath('SHORT',ref('SHORT'),bar(106,89)).first,'AMBIGUOUS');
assert.equal(inspectPath('SHORT',ref('SHORT'),bar(106,99)).first,'SL');
assert.equal(inspectPath('LONG',ref('LONG'),new Map()).first,'CENSORED');
const late=new Map([[base,{ts:base,high:106,low:99}],[base+m,{ts:base+m,high:100,low:89}]]);
const p=inspectPath('SHORT',ref('SHORT'),late);assert.equal(p.first,'SL');assert.equal(p.tpAt,2*m);
const report=summarizeDirection([{path:p},{path:inspectPath('SHORT',ref('SHORT'),new Map())}]);
assert.equal(report.horizon[24].hit,1);assert.equal(report.horizon[24].unknown,1);
const candidates=['LONG','SHORT'].map(side=>({side,at:base-1000,route:'test',ref:ref(side)}));
assert.equal(activeHypotheses({symbol:'BTCUSDT',observedAt:base,candidates}).length,2);
assert.equal(activeHypotheses({symbol:'BTCUSDT',observedAt:base+72*3600000,candidates}).length,0);
const bundle=await build({entryPoints:['tools/split-runtime/futures-preview.mjs'],bundle:true,format:'esm',platform:'browser',write:false});
const server=http.createServer((req,res)=>{if(req.url==='/preview.mjs'){res.setHeader('content-type','text/javascript');return res.end(bundle.outputFiles[0].text)}res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width"><main id="root"></main><script type="module">import {mountFuturesPreview} from "/preview.mjs";window.preview=mountFuturesPreview(document,document.querySelector("#root"))</script>')});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await (process.env.CA_BROWSER==='webkit'?webkit:chromium).launch();
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.preview);
 await page.evaluate(s=>window.preview.update(s),{symbol:'BTCUSDT',observedAt:base,candidates});
 assert.match(await page.locator('#futuresHypothesisStatus').textContent(),/LONG \/ SHORT/);
 const fields={balance:1000,riskPct:1,maxRiskPct:1,leverage:2,maxLeverage:3,marginPct:50,feeBps:0,slippageBps:0,fundingBps:0,qtyStep:0.01};
 for(const side of ['LONG','SHORT']){
  await page.getByRole('button',{name:'Рассчитать '+side,exact:true}).click();
  assert.equal(await page.locator('#futuresCalc_side').inputValue(),side);
  assert.equal(await page.locator('#futuresCalc_target').inputValue(),String(ref(side).target));
  for(const [k,v] of Object.entries(fields))await page.locator('#futuresCalc_'+k).fill(String(v));
  assert.match(await page.locator('#futuresCalcOutput').textContent(),/Расчётный результат TP: 20 USDT/);
 }
 await page.evaluate(s=>window.preview.update(s),{symbol:'BTCUSDT',observedAt:base,candidates:[candidates[1]]});
 assert.match(await page.locator('#futuresHypothesisStatus').textContent(),/^SHORT/);
 await page.evaluate(()=>window.preview.update(null));
 assert.match(await page.locator('#futuresCalcOutput').textContent(),/Гипотеза устарела/);
 assert.match(await page.locator('#futuresHypothesisStatus').textContent(),/^WAIT/);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 console.log('PASS bidirectional hypotheses, short-only, WAIT, stale binding, symmetric risk math and historical outcome tests');
}finally{await browser?.close();server.close()}

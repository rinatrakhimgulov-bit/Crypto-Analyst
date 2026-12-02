'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const browserType=process.env.CA_BROWSER==='webkit'?webkit:chromium;
const baseline=fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8'),candidate=fs.readFileSync(process.env.CA_TEST_HTML||'dist/bplus-modular.html','utf8');
const now=Date.UTC(2026,10,30,12,30,0);
const norm=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});res.end(req.url.startsWith('/candidate')?candidate:baseline)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
 try{
  async function evaluate(which){
   const context=await browser.newContext({viewport:{width:390,height:844}});
   try{
    await context.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
    await context.routeWebSocket(/.*/,socket=>socket.close());
    const page=await context.newPage();await page.clock.setFixedTime(new Date(now));
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/'+which+'?test=1',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.runB2Analysis);
    const result=await page.evaluate(now=>{
      const hooks=window.__CryptoAnalystTestHooks,results=[];
      for(const symbol of ['BTCUSDT','ETHUSDT'])for(const interval of ['60','240','D'])for(const mode of ['wave','rising','falling']){
        const step=BybitAdapter.intervalToMs(interval),count=220;
        const last=Math.floor((now-500)/step)*step-step;
        const rows=Array.from({length:count},(_,i)=>{
          const ts=last-(count-1-i)*step,base=symbol==='BTCUSDT'?60000:3000;
          const close=base+(mode==='rising'?i*.6:mode==='falling'?-i*.6:0)+Math.sin(i*.47)*3+Math.sin(i*.13)*5;
          const open=close-Math.sin(i*.31),high=Math.max(open,close)+2,low=Math.min(open,close)-2,volume=10+i%7;
          return [String(ts),open.toFixed(6),high.toFixed(6),low.toFixed(6),close.toFixed(6),String(volume),String(volume*close)];
        }).reverse();
        const d=BybitAdapter.normalize(rows,{symbol,interval,hostUsed:'api.bybit.com',serverTimeMs:now,providerServerTimeMs:now,timeSource:'provider',clockSkewMs:0,requestedCount:count,tickerStatus:{available:false,price:null,timeMs:null,hostUsed:'api.bybit.com',error:'fixture'}});
        d.canonicalSnapshot=B1DataContract.toSnapshot(d);
        d.qualityReport=B1QualityValidator.validate(d.canonicalSnapshot,B1_QUALITY_POLICY,now).report;
        const basic=BasicAnalyticsEngine.analyze(d),b2=hooks.runB2Analysis(d);
        results.push({symbol,interval,mode,quality:d.qualityReport.status,basic,b2});
        if(mode==='wave'){
          const invalid={...d,qualityReport:{...d.qualityReport,status:'INVALID'}};
          results.push({symbol,interval,mode:'blocked',quality:'INVALID',basic:BasicAnalyticsEngine.analyze(invalid),b2:hooks.runB2Analysis(invalid)});
        }
      }
      return results;
    },now);
    assert.deepStrictEqual(errors,[],which+' page errors');
    return norm(result);
   }finally{await context.close();}
  }
  const a=await evaluate('baseline'),b=await evaluate('candidate');
  assert.equal(a.length,24);
  for(let i=0;i<a.length;i++){
    const label=[a[i].symbol,a[i].interval,a[i].mode].join('/');
    if(a[i].mode==='blocked'){assert.equal(a[i].basic.decision,'WAIT',label);assert.equal(a[i].b2.status,'BLOCKED',label);}
    else{assert.equal(a[i].quality,'VALID',label);assert.equal(a[i].b2.status,'VALID',label);}
    assert.deepStrictEqual(b[i],a[i],label+' complete analytical result parity');
  }
  console.log('PASS 24 complete browser analytical result comparisons: BTC/ETH, 1H/4H/1D, wave/rising/falling and blocked fixtures');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exitCode=1;});

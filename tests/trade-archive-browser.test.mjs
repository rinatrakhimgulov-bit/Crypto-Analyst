import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import http from 'node:http';
const paths=new Set(['/src/journal/trade-archive.mjs','/src/journal/trade-ledger.mjs']);
const server=http.createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('content-type','text/html');return res.end('<!doctype html><title>Trade archive test</title>');}if(!paths.has(req.url)){res.statusCode=404;return res.end();}res.setHeader('content-type','text/javascript');res.end(await fs.readFile('.'+req.url));}catch{res.statusCode=500;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
 const r=await page.evaluate(async()=>{
  const m=await import('/src/journal/trade-archive.mjs'),now=300000000;
  const a={id:'a',type:'OPEN_FILL',confirmed:true,mode:'SPOT',accountId:'s',symbol:'BTC-USDT',side:'LONG',quantity:1,price:50,fee:.1,currency:'USDT',at:1000};
  const b={...a,id:'b',symbol:'ETH-USDT'};
  const d1=await m.openTradeArchive(indexedDB),d2=await m.openTradeArchive(indexedDB);
  const initial=await m.readTradeArchive(d1,now);
  await Promise.all([m.saveTradeEvents(d1,[a],now),m.saveTradeEvents(d2,[b],now)]);
  const saved=await m.readTradeArchive(d1,now);
  await m.saveTradeEvents(d2,[a],now);
  let conflict=false;try{await m.saveTradeEvents(d1,[{...a,price:51}],now);}catch{conflict=true;}
  let divergent=false;try{await m.restoreTradeBackup(d1,m.appendEvents(m.emptyArchive(),[{...a,price:51}],now),now);}catch{divergent=true;}
  d1.close();d2.close();
  const d3=await m.openTradeArchive(indexedDB);const reopened=await m.readTradeArchive(d3,now);d3.close();
  return {initial:initial.events.length,saved:saved.events.length,ids:reopened.events.map(e=>e.id).sort(),conflict,divergent,unchanged:JSON.stringify(reopened)===JSON.stringify(saved)};
 });
 assert.deepEqual(r,{initial:0,saved:2,ids:['a','b'],conflict:true,divergent:true,unchanged:true});
 console.log('PASS real Chromium IndexedDB: concurrent append, idempotency, conflict rollback, reopen');
}finally{await browser?.close();server.close();}

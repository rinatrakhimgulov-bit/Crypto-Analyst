'use strict';
// Research-only, no trading credentials, no production adapter changes.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const STEP={candle1H:3600000,candle4H:14400000,candle1Dutc:86400000};
const INST=['BTC-USDT-SWAP','ETH-USDT-SWAP'];
const numeric=x=>typeof x==='string'&&/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(x)&&Number.isFinite(Number(x));
function decode(channel,inst,data,now){
 assert(INST.includes(inst),'INSTRUMENT');
 assert(Array.isArray(data)&&data.length>0,'PAYLOAD');
 if(channel==='tickers')return data.map(d=>{
  assert(d.instId===inst&&d.instType==='SWAP','TICKER_SCOPE');
  assert(numeric(d.last)&&Number(d.last)>0,'TICKER_PRICE');
  assert(numeric(d.ts)&&Number.isSafeInteger(Number(d.ts))&&Number(d.ts)>0&&Math.abs(now-Number(d.ts))<=60000,'TICKER_TIME');
  return {price:Number(d.last),ts:Number(d.ts)};
 });
 const step=STEP[channel];assert(step,'CHANNEL');
 return data.map(r=>{
  assert(Array.isArray(r)&&r.length===9&&r.slice(0,8).every(numeric)&&['0','1'].includes(r[8]),'CANDLE_SCHEMA');
  const [t,o,h,l,c,contracts,base,quote]=r.slice(0,8).map(Number);
  assert(Number.isSafeInteger(t)&&t>0&&t%step===0&&t<=now+2000,'CANDLE_TIME');
  assert(o>0&&h>0&&l>0&&c>0&&h>=Math.max(o,c,l)&&l<=Math.min(o,c,h),'CANDLE_OHLC');
  assert(r[8]!=='1'||t+step<=now+2000,'FUTURE_CONFIRM');
  assert(t+step>=now-2*step,'STALE_CANDLE');
  return {open_ms:t,close_ms:t+step,open:o,high:h,low:l,close:c,contracts,base,quote,confirmed:r[8]==='1'};
 });
}
function stream(endpoint,channels,duration=25000){
 return new Promise(resolve=>{
  const args=channels.flatMap(channel=>INST.map(instId=>({channel,instId})));
  const stats=Object.fromEntries(args.map(a=>[a.channel+'|'+a.instId,{ack:false,messages:0,valid_rows:0,changes:0,forming_rows:0,confirmed_rows:0,first_received:null,last_received:null,last:null}]));
  const errors=[];let ws,done=false,opened=false;
  const fail=e=>{if(errors.length<20)errors.push(String(e?.message||e));};
  function finish(){if(done)return;done=true;clearTimeout(timer);try{ws?.close();}catch{}resolve({endpoint,opened,errors,channels:stats,passed:opened&&errors.length===0&&Object.values(stats).every(x=>x.ack&&x.valid_rows>=2)});}
  const timer=setTimeout(finish,duration);
  try{
   ws=new WebSocket(endpoint);
   ws.addEventListener('open',()=>{opened=true;ws.send(JSON.stringify({op:'subscribe',args}));});
   ws.addEventListener('error',()=>{fail('WEBSOCKET_ERROR');finish();});
   ws.addEventListener('close',()=>{if(!done){fail('UNEXPECTED_CLOSE');finish();}});
   ws.addEventListener('message',event=>{
    if(done)return;
    try{
     if(event.data==='pong')return;
     const m=JSON.parse(event.data),key=m.arg?.channel+'|'+m.arg?.instId,x=stats[key];
     if(m.event==='error'){fail('SUBSCRIPTION_ERROR:'+m.code+':'+m.msg);return;}
     if(m.event==='subscribe'){assert(x,'UNEXPECTED_ACK');x.ack=true;return;}
     assert(x,'UNEXPECTED_SCOPE');
     const now=Date.now(),rows=decode(m.arg.channel,m.arg.instId,m.data,now);
     x.messages++;x.first_received??=now;x.last_received=now;
     for(const r of rows){
      if(x.last&&r.ts!==undefined)assert(r.ts>=x.last.ts,'TICKER_TIME_REGRESSION');
      if(x.last&&r.open_ms===x.last.open_ms&&x.last.confirmed)assert.deepEqual(r,x.last,'CONFIRMED_CANDLE_REWRITE');
      if(x.last&&JSON.stringify(r)!==JSON.stringify(x.last))x.changes++;
      if(r.confirmed===false)x.forming_rows++;
      if(r.confirmed===true)x.confirmed_rows++;
      x.valid_rows++;x.last=r;
     }
    }catch(e){fail(e);}
   });
  }catch(e){fail(e);finish();}
 });
}
async function main(){
 const results=await Promise.all([stream('wss://ws.okx.com/ws/v5/public',['tickers']),stream('wss://ws.okx.com/ws/v5/business',Object.keys(STEP))]);
 const report={generated_at:new Date().toISOString(),environment:'GitHub Actions Node 22, not Safari',duration_ms:25000,results,limitations:['Short public WS observation, not sustained uptime or reconnect verification','No requirement to observe a confirmed boundary during short probe','No production admission or trade signal','No browser origin verification']};
 await fs.writeFile('okx-live-stream-report.json',JSON.stringify(report,null,2)+'\n');
 console.log('OKX_STREAM_SUMMARY '+JSON.stringify(results));
 if(!results.every(x=>x.passed))process.exitCode=2;
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={decode};

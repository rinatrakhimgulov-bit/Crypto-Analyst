'use strict';
const A=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../src/analysis/anchored-vwap-session.js'),'utf8');
const createSession=new Function('return ('+src.slice(src.indexOf('function createSession(O,E)'),src.lastIndexOf('});')+1)+');')();
function testAll(S,A){
 const step=3600000,lag=500;let calls=0;const captures=[];
 const O={collect(x){calls++;captures.push(x.captureCurrentBar);return x.block?{status:'BLOCKED',reason:'TEST'}:{status:'VALID',anchors:[],zoneRecords:[],bootstrap:x.bootstrapStructure}}};
 const E={analyze(x){return {status:'VALID',limitations:[],snapshot_id:x.snapshotId,available_at:x.candles.at(-1).closeTime,retained:x.candles.length}}};
 const make=(n,first=1,symbol='BTCUSDT')=>({timeframe:'1h',quality_report:{status:'VALID'},snapshot:{snapshot_id:'s'+n,canonical_symbol:symbol,market_type:'linear_perpetual',provider_metadata:{provider_id:'bybit',venue:'bybit'},analysis_as_of_ms:n*step+lag,candles_by_timeframe:{'1h':Array.from({length:n-first+1},(_,i)=>({open_time_ms:(first+i-1)*step,close_time_ms:(first+i)*step,open:100,high:101,low:99,close:100,volume_base:1,volume_quote:100}))}}});
 const s=S(O,E).create();let n=0;const eq=(a,b)=>{A.equal(a,b);n++};
 eq(s.update(make(3)).bootstrap_reason,'SESSION_START');eq(s.update(make(4,2)).retained,4);eq(captures.at(-1),true);eq(s.update(make(4,2)).retained,4);eq(captures.at(-1),false);eq(s.update(make(3)).reason,'OUT_OF_ORDER_SNAPSHOT');eq(s.update(make(7,5)).bootstrap_reason,'GAP_REBOOTSTRAP');eq(s.update(make(8,6,'ETHUSDT')).bootstrap_reason,'SESSION_START');const x=make(9,7,'ETHUSDT');x.snapshot.candles_by_timeframe['1h'][0].close=99;eq(s.update(x).reason,'CLOSED_CANDLE_REVISION');eq(s.update(make(9,7,'ETHUSDT')).bootstrap_reason,'SESSION_START');eq(s.update({...make(10,8,'ETHUSDT'),block:true}).reason,'TEST');s.reset();eq(s.update(make(11,9)).bootstrap_reason,'SESSION_START');return n;
}
const legacyCount=testAll(createSession,A),esmCount=testAll(require('../src/analysis/anchored-vwap-session.mjs').createSession,A);
A.equal(esmCount,legacyCount);
console.log(esmCount+' anchored-vwap-session checks PASS in both implementations');

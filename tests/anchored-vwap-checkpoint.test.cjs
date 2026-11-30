'use strict';
const A=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../src/analysis/anchored-vwap-session.js'),'utf8');
const E=require('../src/analysis/anchored-vwap-engine.js');
function testAll(S,E,A){
 const step=3600000,lag=500;
 const O={VERSION:'test-orchestrator',collect(x){return x.block?{status:'BLOCKED',reason:'TEST'}:{status:'VALID',anchors:x.anchors||[],zoneRecords:x.records||[],context:{test:true}}}};
 const session=S(O,E),make=(n,first=1,symbol='BTCUSDT')=>({timeframe:'1h',quality_report:{status:'VALID'},snapshot:{snapshot_id:'s'+n,canonical_symbol:symbol,market_type:'linear_perpetual',provider_metadata:{provider_id:'bybit',venue:'bybit'},analysis_as_of_ms:n*step+lag,candles_by_timeframe:{'1h':Array.from({length:n-first+1},(_,i)=>({open_time_ms:(first+i-1)*step,close_time_ms:(first+i)*step,open:100,high:101,low:99,close:100,volume_base:10,volume_quote:1000,canonical_symbol:symbol,timeframe:'1h',market_type:'linear_perpetual',closed_state:'TIME_DERIVED'}))}}});
 const a=make(140);a.anchors=[{anchorId:'p1',type:'SIGNIFICANT_SWING',sourceModule:'B2B',sourceId:'p1',symbol:'BTCUSDT',timeframe:'1h',sourceAt:20*step+lag,availableAt:22*step+lag,referencePrice:99,sourceClose:100,direction:'BULLISH'}];
 const x=session.create();A.equal(x.update(a).status,'VALID');const cp=x.checkpoint(),clone=()=>JSON.parse(JSON.stringify(cp)),restore=(i,p=clone())=>session.create().restore(i,p);let n=0;const t=f=>{f();n++};
 t(()=>A.equal(cp.rows.length,140));
 t(()=>{const v=restore(make(140,2));A.equal(v.status,'VALID');A.equal(v.active[0].vwap,100);A.equal(v.session_mode,'RESEARCH_RESTORED_LOCAL')});
 t(()=>{const v=restore(make(141,3));A.equal(v.status,'VALID');A.deepEqual(v.series,x.update(make(141,3)).series)});
 t(()=>A.equal(restore(make(140,2,'ETHUSDT')).reason,'CHECKPOINT_SCOPE'));
 t(()=>A.equal(restore(make(142,4)).reason,'CHECKPOINT_GAP_OR_FUTURE'));
 t(()=>A.equal(restore(make(139)).reason,'CHECKPOINT_GAP_OR_FUTURE'));
 t(()=>{const i=make(140,2);i.snapshot.candles_by_timeframe['1h'][2].close=99;A.equal(restore(i).reason,'CHECKPOINT_CANDLE_REVISION')});
 t(()=>A.equal(restore(make(140,100)).reason,'CHECKPOINT_OVERLAP'));
 t(()=>{let p=clone();p.rows.splice(1,1);A.equal(restore(make(140,3),p).reason,'CHECKPOINT_ROWS')});
 t(()=>{let p=clone();p.engine='old';A.equal(restore(make(140),p).reason,'CHECKPOINT_SCOPE')});
 t(()=>{let p=clone();p.anchors[0].availableAt=141*step+lag;A.equal(restore(make(140),p).reason,'CHECKPOINT_ENGINE_ANCHOR_PROVENANCE')});
 t(()=>{const z=session.create();z.restore(make(140),clone());const v=z.update(make(141,2));A.equal(v.session_mode,'RESEARCH_RESTORED_LOCAL')});
 t(()=>{let p=x.checkpoint();p.rows[0].close=1;A.equal(x.checkpoint().rows[0].close,100)});
 return n;
}
const marker=src.indexOf('function createSession(O,E)');const body=src.slice(marker,src.lastIndexOf('});')+1);const S=new Function('return ('+body+');')();
console.log(testAll(S,E,A)+' checkpoint checks PASS');

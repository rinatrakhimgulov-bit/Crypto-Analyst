'use strict';
const A=require('node:assert/strict');
function createSession(O,E){
 'use strict';
 const VERSION='0.1.0-avwap-chart-session',steps={'1h':3600000,'4h':14400000,'1d':86400000},lag=500;
 function create(){
  let state=null;
  const fail=reason=>({status:'BLOCKED',reason,engine_version:VERSION});
  function reset(){state=null;}
  function update(input){
   const s=input?.snapshot,tf=input?.timeframe,step=steps[tf],rows=s?.candles_by_timeframe?.[tf];
   if(!s||!step||!Array.isArray(rows)||!rows.length||input.quality_report?.status!=='VALID'){reset();return fail('NO_VALID_SNAPSHOT');}
   const key=JSON.stringify([s.provider_metadata?.provider_id,s.provider_metadata?.venue,s.market_type,s.canonical_symbol,tf]),now=rows.at(-1).close_time_ms+lag;
   let bootstrap=!state||state.key!==key,reason=bootstrap?'SESSION_START':null;
   if(!bootstrap){
    if(now<state.now)return fail('OUT_OF_ORDER_SNAPSHOT');
    const old=new Map(state.rows.map(c=>[c.open_time_ms,c]));
    for(const c of rows){const x=old.get(c.open_time_ms);if(x&&['open','high','low','close','volume_base','volume_quote','close_time_ms'].some(k=>x[k]!==c[k])){reset();return fail('CLOSED_CANDLE_REVISION');}}
    if(now>state.now+step||state.rows.length>=2000){bootstrap=true;reason=now>state.now+step?'GAP_REBOOTSTRAP':'BOUNDED_HISTORY_REBOOTSTRAP';}
   }
   const prior=bootstrap?null:state, repeated=prior&&now===prior.now;
   const r=O.collect({...input,bootstrapStructure:bootstrap,priorZoneRecords:prior?.records||[]});
   if(r.status!=='VALID')return fail(r.reason||'COLLECT_BLOCKED');
   if(repeated)return {...prior.result,snapshot_id:s.snapshot_id};
   const retained=prior?prior.rows.concat(rows.filter(c=>c.close_time_ms+lag>prior.now)):rows.slice();
   const anchors=[...(prior?.anchors||[]),...r.anchors],records=[...(prior?.records||[]),...r.zoneRecords];
   const v=E.analyze({candles:retained.map(c=>({...c,closed:true,closeTime:c.close_time_ms+lag})),anchors,cutoff:s.analysis_as_of_ms,intervalMs:step,symbol:s.canonical_symbol,timeframe:tf,snapshotId:s.snapshot_id,qualityStatus:'VALID'});
   if(!['VALID','PARTIAL'].includes(v.status))return fail(v.reason||'VWAP_BLOCKED');
   const result={...v,session_mode:'RESEARCH_SESSION_ONLY',bootstrap_reason:reason||prior.result.bootstrap_reason,bootstrap_at:bootstrap?now:prior.result.bootstrap_at,limitations:[...v.limitations,'Initial structure reconstructed from current accepted B2-C history; earlier zone lifecycles not reconstructed','In-memory session, resets on symbol/timeframe change or gaps; no journal storage','Current selection is not a historical as-of chart replay']};
   state={key,now,rows:retained,anchors,records,result};return result;
  }
  return {update,reset};
 }
 return Object.freeze({VERSION,create});
}
function testAll(S,A){
 const step=3600000,lag=500;let calls=0;
 const O={collect(x){calls++;return x.block?{status:'BLOCKED',reason:'TEST'}:{status:'VALID',anchors:[],zoneRecords:[],bootstrap:x.bootstrapStructure}}};
 const E={analyze(x){return {status:'VALID',limitations:[],snapshot_id:x.snapshotId,available_at:x.candles.at(-1).closeTime,retained:x.candles.length}}};
 const make=(n,first=1,symbol='BTCUSDT')=>({timeframe:'1h',quality_report:{status:'VALID'},snapshot:{snapshot_id:'s'+n,canonical_symbol:symbol,market_type:'linear_perpetual',provider_metadata:{provider_id:'bybit',venue:'bybit'},analysis_as_of_ms:n*step+lag,candles_by_timeframe:{'1h':Array.from({length:n-first+1},(_,i)=>({open_time_ms:(first+i-1)*step,close_time_ms:(first+i)*step,open:100,high:101,low:99,close:100,volume_base:1,volume_quote:100}))}}});
 const s=S(O,E).create();let n=0;const eq=(a,b)=>{A.equal(a,b);n++};
 eq(s.update(make(3)).bootstrap_reason,'SESSION_START');eq(s.update(make(4,2)).retained,4);eq(s.update(make(4,2)).retained,4);eq(s.update(make(3)).reason,'OUT_OF_ORDER_SNAPSHOT');eq(s.update(make(7,5)).bootstrap_reason,'GAP_REBOOTSTRAP');eq(s.update(make(8,6,'ETHUSDT')).bootstrap_reason,'SESSION_START');const x=make(9,7,'ETHUSDT');x.snapshot.candles_by_timeframe['1h'][0].close=99;eq(s.update(x).reason,'CLOSED_CANDLE_REVISION');eq(s.update(make(9,7,'ETHUSDT')).bootstrap_reason,'SESSION_START');eq(s.update({...make(10,8,'ETHUSDT'),block:true}).reason,'TEST');s.reset();eq(s.update(make(11,9)).bootstrap_reason,'SESSION_START');return n;
}
console.log(testAll(createSession,A)+' session checks PASS');

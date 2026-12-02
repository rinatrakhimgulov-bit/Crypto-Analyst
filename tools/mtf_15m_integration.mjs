import assert from 'node:assert/strict';
import { B1MtfEngine } from '../src/data/b1-mtf-engine.mjs';
import { B1DataContract } from '../src/data/b1-data-contract.mjs';
import { B1_QUALITY_POLICY } from '../src/data/b1-quality-validator.mjs';
import OkxRestAdapter from '../src/data/okx-rest-adapter.mjs';
import { B2_POLICY_A, B2_POLICY_B, B2_POLICY_C } from '../src/app/analysis/b2-policies.mjs';
import A from '../src/analysis/b2-causal-swing-engine.mjs';
import B from '../src/analysis/b2b-swing-sequence-engine.mjs';
import C from '../src/analysis/b2c-swing-structure-engine.mjs';
import runtime from '../src/app/data/market-data-runtime.cjs';
import { BybitAdapter } from '../src/data/bybit-rest-adapter.mjs';
const TFS=['1d','4h','1h','15m'],STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000};
const options={maxProviderTimeSpreadMs:2000,closedCandleCount:260,include15m:true};
const lag=B1_QUALITY_POLICY.finality_safety_lag_ms;
function describe(m){
 if(m.status!=='VALID'||m.directional_allowed!==true)return {status:'BLOCKED',reason:'B1_MTF',reasons:m.reasons.map(x=>x.code),decision_authority:'NONE'};
 assert.deepEqual(m.required_timeframes,TFS);
 assert.equal(Object.keys(m.timeframes).length,4);
 const at=m.analysis_as_of_ms,structure={},ids=new Set(),scope=new Set();
 for(const tf of TFS){
  const e=m.timeframes[tf],s=e.snapshot,q=e.quality_report,step=STEP[tf];
  assert.equal(e.status,'VALID');assert.equal(q.status,'VALID');assert.equal(s.analysis_as_of_ms,at);assert.equal(q.analysis_as_of_ms,at);
  assert.equal(s.provider_metadata.venue,'okx');scope.add(JSON.stringify([s.canonical_symbol,s.market_type,s.provider_metadata.provider_id,s.provider_metadata.venue]));
  assert.equal(e.analysis_candles.length,options.closedCandleCount);
  assert.equal(e.analysis_candles.at(-1).close_time_ms,Math.floor((at-lag)/step)*step);
  for(let i=0;i<e.analysis_candles.length;i++){
   const c=e.analysis_candles[i];assert.equal(c.closed_state,'CONFIRMED');assert.ok(c.close_time_ms+lag<=at);
   if(i)assert.equal(c.open_time_ms,e.analysis_candles[i-1].close_time_ms);
  }
  assert.ok(!ids.has(s.snapshot_id));ids.add(s.snapshot_id);
  const a=A.analyze({snapshot:s,quality_report:q,timeframe:tf,analysis_as_of_ms:at,policy:B2_POLICY_A});
  assert.equal(a.status,'VALID',tf+' B2A '+JSON.stringify(a.admission));
  const b=B.analyze({b2a_result:a,policy:B2_POLICY_B});assert.equal(b.status,'VALID',tf+' B2B');
  const c=C.analyze({snapshot:s,quality_report:q,timeframe:tf,analysis_as_of_ms:at,b2a_result:a,b2b_result:b,policy:B2_POLICY_C});
  assert.equal(c.status,'VALID',tf+' B2C '+JSON.stringify(c.admission));
  assert.ok(c.events.every(e=>e.available_at_ms<=at));
  structure[tf]={state:c.structure_state,lastEvent:c.events.at(-1)?.event_type??null,lastClose:e.analysis_candles.at(-1).close_time_ms};
 }
 assert.equal(scope.size,1);
 const hourly=structure['1h'].state,local=structure['15m'].state;
 const relation=hourly==='UNESTABLISHED'||local==='UNESTABLISHED'?'UNESTABLISHED':hourly===local?'ALIGNED_WITH_1H':'COUNTER_TO_1H';
 return {status:'VALID',symbol:m.symbol,cutoff:at,spreadMs:m.provider_time_spread_ms,structure,localRelation:relation,decision_authority:'NONE'};
}
function dataset(tf,t,symbol='BTC'){
 const step=STEP[tf],boundary=Math.floor((t-lag)/step)*step;
 assert.ok(t>=boundary+lag&&t<boundary+step);
 const rows=Array.from({length:264},(_,i)=>{const ts=boundary-(264-i)*step,close=100+Math.sin(i/6)*3+i*.02;return {ts,closeTs:ts+step,open:close-.1,high:close+.5,low:close-.5,close,volume:2,turnover:2*close,contracts:10,confirmed:true,rawIndex:264-i}});
 const forming={...rows.at(-1),ts:boundary,closeTs:boundary+step,confirmed:false,rawIndex:0};
 return B1DataContract.fromOkxSnapshot({provider_id:'okx-v5-rest',venue:'okx',market_type:'linear_perpetual',provider_symbol:symbol+'-USDT-SWAP',canonical_symbol:symbol+'/USDT',timeframe:tf,analysis_as_of_ms:t,closed_cutoff_ms:t,provider_server_time_ms:t,received_at_ms:t+100,raw_row_count:265,requested_count:265,closed:rows,forming,ticker:{price:forming.close,provider_event_time_ms:t},normalizer_version:'okx-rest-v1'});
}
function selftest(){
 const at=Date.UTC(2025,0,1,12,5,0),now=at+1500;
 const source=Object.fromEntries(TFS.map((tf,i)=>[tf,dataset(tf,at+i*100)]));
 const legacy=B1MtfEngine.assemble(source,now,{...options,include15m:false});
 assert.equal(legacy.status,'VALID',JSON.stringify(legacy.reasons));assert.deepEqual(legacy.required_timeframes,TFS.slice(0,3));
 const all=B1MtfEngine.assemble(source,now,options);
 const result=describe(all);assert.equal(result.status,'VALID',JSON.stringify(result));assert.equal(result.cutoff,at);assert.equal(result.spreadMs,300);
 for(const tf of TFS.slice(0,3))assert.deepEqual(all.timeframes[tf],legacy.timeframes[tf],'legacy timeframe parity '+tf);
 const missing={...source};delete missing['15m'];
 assert.equal(B1MtfEngine.assemble(missing,now,options).status,'INVALID');
 assert.equal(B1MtfEngine.assemble(missing,now,{...options,include15m:false}).status,'VALID');
 const wrong={...source,'15m':dataset('15m',at+300,'ETH')};assert.equal(B1MtfEngine.assemble(wrong,now,options).status,'INVALID');
 const late={...source,'15m':dataset('15m',at+5000)};assert.equal(B1MtfEngine.assemble(late,at+5500,options).status,'INVALID');
 const damaged=structuredClone(source);damaged['15m'].allCandles[100].confirmed=false;
 assert.notEqual(B1MtfEngine.assemble(damaged,now,options).status,'VALID','unconfirmed historical candle must block');
 // 15m provider crosses a boundary after the common cutoff; do not admit later confirmed data.
 const edge=Date.UTC(2025,0,1,12,14,59,700);
 const cross=Object.fromEntries(TFS.map(tf=>[tf,dataset(tf,edge)]));
 cross['15m']=dataset('15m',edge+1100);
 const boundary=B1MtfEngine.assemble(cross,edge+1500,options);
 assert.notEqual(boundary.status,'VALID','provider confirmation after cutoff must fail closed');
 console.log('PASS four-timeframe fixture, common cutoff, B2A/B/C, old three-frame parity, missing/cross-symbol/spread/finality rejections',JSON.stringify(result));
}
async function live(){
 const adapter=runtime.createMarketDataRuntime({window:{location:{search:'?venue=okx'}},BybitAdapter,OkxRestAdapter,B1DataContract}).selectedMarketAdapter;
 let valid=0,attempted=0;
 for(const symbol of ['BTCUSDT','ETHUSDT','SOLUSDT'])for(let n=0;n<3;n++){
  attempted++;
  try{const result=describe(await B1MtfEngine.fetchAndAssemble(adapter,symbol,null,options));if(result.status==='VALID')valid++;console.log(JSON.stringify({symbol,sample:n+1,...result}));}
  catch(error){console.log(JSON.stringify({symbol,sample:n+1,status:'ERROR',message:String(error?.message||error)}));}
 }
 console.log(JSON.stringify({valid,attempted,limitMs:options.maxProviderTimeSpreadMs,decision_authority:'NONE'}));
 if(valid===0)process.exitCode=1;
}
if(process.argv[2]==='live')await live();else selftest();

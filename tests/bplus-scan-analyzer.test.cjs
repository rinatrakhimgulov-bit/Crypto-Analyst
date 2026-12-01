'use strict';
const assert=require('node:assert/strict'),{createScanAnalyzer,scanFeatures,isImpulseWatch}=require('../src/app/scanner/scan-analyzer.cjs');
const step=14400000,now=1800000000000;
const result={status:'VALID',asOf:now,timeframe:'4h',b2c:{structure_state:'UP'},regime:{status:'VALID',regime:'UPTREND'},zoneContext:{status:'VALID',active_zone_selection:{nearest_support:{lower_bound:99,upper_bound:100,distance_atr:.4},nearest_resistance:{lower_bound:103,upper_bound:104,distance_atr:1}}},projection:{structure_events:[{id:'recent',visible_at_ms:now-step,event_type:'BOS',direction:'UP'},{id:'old',visible_at_ms:now-4*step},{id:'future',visible_at_ms:now+1}],retest_lifecycles:[{id:'r',status:'RETEST_SUCCESSFUL',visible_at_ms:now,event_evidence_visible_at_ms:now-step},{id:'old-retest',status:'RETEST_FAILED',visible_at_ms:now,event_evidence_visible_at_ms:now-4*step},{id:'future-retest',status:'RETEST_SUCCESSFUL',visible_at_ms:now,event_evidence_visible_at_ms:now+1},{id:'unknown-time',status:'RETEST_SUCCESSFUL',visible_at_ms:now},{id:'p',status:'PENDING',visible_at_ms:now,event_evidence_visible_at_ms:now}]},impulse:{status:'VALID',event:{classification:'IMPULSE',direction:'UP',window_end_close_time_ms:now,metrics:{displacement_atr:2}}},setups:{status:'VALID',setup_candidates:[{setup_id:'s',setup_type:'BREAKOUT_RETEST',status:'CONFIRMED',available_at_ms:now},{setup_id:'old',status:'CONFIRMED',available_at_ms:now-4*step}]}};
const squeeze={status:'VALID',state:'SQUEEZE',duration_bars:3,available_at:now};
(async()=>{
 for(const label of ['NO_IMPULSE','DIRECTIONAL_MOVE_UNCONFIRMED','UNKNOWN',undefined])assert.equal(isImpulseWatch(label),false);
 for(const label of ['BULLISH_IMPULSE','BEARISH_IMPULSE','STRONG_SELL_OFF','SELL_OFF_PARTIAL_EVIDENCE'])assert.equal(isImpulseWatch(label),true);
 const f=scanFeatures(result,squeeze,now,step);assert.equal(f.zones.length,1);assert.deepEqual(f.events.map(x=>x.id),['recent']);assert.deepEqual(f.retests,[{id:'r',status:'RETEST_SUCCESSFUL',availableAtMs:now-step,reconstructed:true}]);assert.equal(f.setups.length,1);assert.equal(f.squeeze.state,'SQUEEZE');
 let calls=0,quality='VALID',count=400;
 const deps={fetchDataset:async(symbol,interval)=>({symbol,interval,source:'OKX',closedCandles:Array.from({length:count},()=>({closeTs:now,open:1,high:2,low:1,close:2}))}),toSnapshot:d=>({canonical_symbol:d.symbol.slice(0,-4)+'/USDT',provider_metadata:{venue:'okx'},candles_by_timeframe:{'4h':[]},analysis_as_of_ms:now}),validate:()=>({status:quality}),analyzeB2:()=>{calls++;return result},analyzeSqueeze:()=>squeeze,now:()=>now};
 const run=createScanAnalyzer(deps);
 assert.equal((await run('SOLUSDT','240')).status,'VALID');assert.equal(calls,1);
 quality='STALE';assert.equal((await run('SOLUSDT','240')).reason,'B1_STALE');assert.equal(calls,1);
 quality='VALID';count=399;assert.equal((await run('SOLUSDT','240')).reason,'SCAN_HISTORY_COUNT');assert.equal(calls,1);
 count=400;await assert.rejects(createScanAnalyzer({...deps,toSnapshot:()=>({canonical_symbol:'BTC/USDT'})})('SOLUSDT','240'),/SCAN_SNAPSHOT_IDENTITY/);
 const abort=new AbortController();abort.abort();await assert.rejects(run('SOLUSDT','240',abort.signal));assert.equal(calls,1);
 console.log('PASS scanner analyzer admission, identity, 400 candles, causal event window, zone proximity, cancellation');
})().catch(e=>{console.error(e);process.exitCode=1});

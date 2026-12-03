import assert from 'node:assert/strict';
import {createFourFrameReading,readBoundedRange,advanceRangeContext,describe4hPhase,describeScenarioContext,buildScenarioRiskDraft} from '../src/app/ui/mtf-read-only-controller.mjs';
import EventAnchoredProfileEngine from '../src/analysis/event-anchored-profile-engine.mjs';
import MtfReadOnlyContext from '../src/analysis/mtf-read-only-context.mjs';
import { createTrendContext, selftest as trendSelftest } from './f_trend_context.mjs';
import { B1MtfEngine } from '../src/data/b1-mtf-engine.mjs';
import { B1DataContract } from '../src/data/b1-data-contract.mjs';
import { B1_QUALITY_POLICY } from '../src/data/b1-quality-validator.mjs';
import OkxRestAdapter from '../src/data/okx-rest-adapter.mjs';
import { B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, MARKET_REGIME_POLICY } from '../src/app/analysis/b2-policies.mjs';
import A from '../src/analysis/b2-causal-swing-engine.mjs';
import B from '../src/analysis/b2b-swing-sequence-engine.mjs';
import C from '../src/analysis/b2c-swing-structure-engine.mjs';
import runtime from '../src/app/data/market-data-runtime.cjs';
import { BybitAdapter } from '../src/data/bybit-rest-adapter.mjs';
import { createReplayCoordinator } from './mtf_15m_coordinator.mjs';
const TFS=['1d','4h','1h','15m'],STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000};
const options={maxProviderTimeSpreadMs:2000,closedCandleCount:260,include15m:true};
const lag=B1_QUALITY_POLICY.finality_safety_lag_ms;
// A projection is a current-cutoff observation, never evidence on earlier 15M bars.
function projectZones(m,results){
 const at=m.analysis_as_of_ms,target=m.timeframes['15m'],last=target.analysis_candles.at(-1),price=last.close;
 const levels=[];
 for(const tf of ['1d','4h','1h']){
  const entry=m.timeframes[tf],r=results[tf],p=r?.projection;
  assert.equal(p?.status,'VALID',tf+' projection');
  assert.equal(p.timeframe,tf);assert.equal(p.snapshot_id,entry.snapshot.snapshot_id);assert.equal(p.symbol,target.snapshot.canonical_symbol);assert.equal(p.analysis_as_of_ms,at);
  const original=new Map(r.b2d.zones.map(z=>[z.zone_id,z]));
  assert.equal(p.zones.length,original.size);
  for(const z of p.zones){
   const src=original.get(z.id);assert.ok(src);
   assert.equal(z.role,src.role);assert.equal(z.lower_bound,src.lower_bound);assert.equal(z.upper_bound,src.upper_bound);
   assert.ok(Number.isFinite(z.lower_bound)&&z.lower_bound>0&&z.upper_bound>=z.lower_bound);
   assert.ok(z.evidence_available_at_ms<=at&&z.membership_first_observed_at_ms<=at);
   assert.equal(z.visible_from_ms,at);assert.equal(z.visible_at_ms,at);
   const relation=price<z.lower_bound?'BELOW':price>z.upper_bound?'ABOVE':'INSIDE';
   levels.push({id:tf+':'+z.id,source_timeframe:tf,source_snapshot_id:p.snapshot_id,target_timeframe:'15m',target_snapshot_id:target.snapshot.snapshot_id,role:z.role,lower:z.lower_bound,upper:z.upper_bound,touch_count:z.touch_count,visible_from_ms:at,relation,last15mClose:price,distancePct:100*(relation==='BELOW'?z.lower_bound-price:relation==='ABOVE'?price-z.upper_bound:0)/price,decision_authority:'NONE'});
  }
 }
 assert.equal(new Set(levels.map(z=>z.id)).size,levels.length);
 return levels;
}
function describe(m, trendContext=createTrendContext()){
 if(m.status!=='VALID'||m.directional_allowed!==true)return {status:'BLOCKED',reason:'B1_MTF',reasons:m.reasons.map(x=>x.code),decision_authority:'NONE'};
 assert.deepEqual(m.required_timeframes,TFS);
 assert.equal(Object.keys(m.timeframes).length,4);
 const at=m.analysis_as_of_ms,structure={},results={},ids=new Set(),scope=new Set();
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
  const full=createReplayCoordinator().analyze({interval:({'1d':'D','4h':'240','1h':'60','15m':'15'})[tf],canonicalSnapshot:s,qualityReport:q});
  assert.equal(full.status,'VALID',tf+' coordinator '+JSON.stringify({stage:full.stage,reasons:full.reasons}));
  assert.deepEqual(full.b2c,c,tf+' independent structure parity');
  assert.equal(full.b2d.status,'VALID');assert.equal(full.b2e.status,'VALID');assert.equal(full.projection.status,'VALID');
  assert.equal(full.setups.status,'VALID',tf+' B7 '+JSON.stringify(full.setups.admission));
  assert.equal(full.causalEvidence.status,'VALID',tf+' causal evidence');
  results[tf]=full;
  structure[tf]={state:c.structure_state,lastEvent:c.events.at(-1)?.event_type??null,lastClose:e.analysis_candles.at(-1).close_time_ms,zones:full.b2d.zones.length,engines:Object.fromEntries(['b2a','b2b','b2c','b2d','b2e','trendlines','projection','setups','zoneContext','breakoutQuality','regime','impulse','causalEvidence','technicalVision','avwap','anchoredVwap','multiScaleSwings','levelHeatmap','entryReadiness','shadowDecision'].map(k=>[k,full[k]?.status??'UNAVAILABLE']))};
 }
 assert.equal(scope.size,1);
 const hourly=structure['1h'].state,local=structure['15m'].state;
 const relation=hourly==='UNESTABLISHED'||local==='UNESTABLISHED'?'UNESTABLISHED':hourly===local?'ALIGNED_WITH_1H':'COUNTER_TO_1H';
 const projected=projectZones(m,results);
 const trend=trendContext.analyze(m,results);
 const reading=createFourFrameReading(d=>results[({'D':'1d','240':'4h','60':'1h','15':'15m'})[d.interval]],EventAnchoredProfileEngine,MARKET_REGIME_POLICY)(m);
 assert.equal(reading.status,'VALID',JSON.stringify(reading));
 assert.equal(reading.globalTrend,structure['1d'].state);assert.equal(reading.direction,null);assert.equal(reading.profiles.length,2);for(const p of reading.profiles)assert.ok(['VALID','UNAVAILABLE'].includes(p.status));
 const parentTfs=TFS.slice(0,3),parentTimes=parentTfs.map(tf=>m.timeframes[tf].provider_time_ms);
 if(Math.min(...parentTimes)===at){const old=MtfReadOnlyContext.analyze({mtf_result:{...m,required_timeframes:parentTfs,timeframes:Object.fromEntries(parentTfs.map(tf=>[tf,m.timeframes[tf]])),provider_time_spread_ms:Math.max(...parentTimes)-at},maxProviderTimeSpreadMs:options.maxProviderTimeSpreadMs});assert.equal(old.status,'VALID',JSON.stringify(old));for(let i=0;i<2;i++){const a=old.profiles[i],b=reading.profiles[i];assert.equal(a.status,b.status);if(a.status==='VALID')assert.deepEqual(a,b);else assert.equal(a.reason,b.reason);}}
 for(const tf of TFS){const v=reading.frames[tf];assert.equal(v.structure,structure[tf].state);for(const z of [v.nearestSupport,v.nearestResistance].filter(Boolean)){assert.ok(results[tf].projection.zones.some(x=>x.id===z.id&&x.lower_bound===z.lower&&x.upper_bound===z.upper));}for(const ray of v.rays)assert.ok(results[tf].trendlines.current_lines.some(x=>x.line_id===ray.id));}
 assert.equal(reading.localCandidates.length,results['15m'].setups.setup_candidates.length);
 return {status:'VALID',symbol:m.symbol,cutoff:at,spreadMs:m.provider_time_spread_ms,structure,localRelation:relation,trend,reading,projected,projectionCounts:Object.fromEntries(['1d','4h','1h'].map(tf=>[tf,projected.filter(z=>z.source_timeframe===tf).length])),decision_authority:'NONE'};
}
function dataset(tf,t,symbol='BTC',repeat=false){
 const step=STEP[tf],boundary=Math.floor((t-lag)/step)*step;
 assert.ok(t>=boundary+lag&&t<boundary+step);
 const rows=Array.from({length:264},(_,i)=>{const ts=boundary-(264-i)*step,close=repeat?100+Math.sin((i%24)*Math.PI/12)*3:100+Math.sin(i/6)*3+i*.02;return {ts,closeTs:ts+step,open:close-.1,high:close+.5,low:close-.5,close,volume:2,turnover:2*close,contracts:10,confirmed:true,rawIndex:264-i}});
 const forming={...rows.at(-1),ts:boundary,closeTs:boundary+step,confirmed:false,rawIndex:0};
 return B1DataContract.fromOkxSnapshot({provider_id:'okx-v5-rest',venue:'okx',market_type:'linear_perpetual',provider_symbol:symbol+'-USDT-SWAP',canonical_symbol:symbol+'/USDT',timeframe:tf,analysis_as_of_ms:t,closed_cutoff_ms:t,provider_server_time_ms:t,received_at_ms:t+100,raw_row_count:265,requested_count:265,closed:rows,forming,ticker:{price:forming.close,provider_event_time_ms:t},normalizer_version:'okx-rest-v1'});
}
function hierarchyFixtures(m){
 // Independent semantic expectations, not performance or a synthetic trading strategy.
 const clone=structuredClone(m),at=clone.analysis_as_of_ms;
 const views={};
 for(const tf of TFS){const s=clone.timeframes[tf].snapshot,meta={status:'VALID',symbol:s.canonical_symbol,timeframe:tf,snapshot_id:s.snapshot_id,analysis_as_of_ms:at};const bar=clone.timeframes[tf].analysis_candles.at(-1);
 views[tf]={status:'VALID',b2c:{...meta,structure_state:tf==='1d'?'DOWN':'UP',events:[{event_type:tf==='1d'?'INITIAL_BEARISH_BREAK':'INITIAL_BULLISH_BREAK',event_id:tf+'-break',direction:tf==='1d'?'BEARISH':'BULLISH',transition:true,confirmation_method:'CLOSED_CANDLE_CLOSE',available_at_ms:bar.close_time_ms+500,breaking_candle_close_time_ms:bar.close_time_ms}]},regime:{...meta,regime:tf==='4h'?'RANGE':'UPTREND'},projection:{...meta,zones:[{id:tf+'-r',role:'RESISTANCE',lower_bound:200,upper_bound:201,visible_from_ms:at,evidence_available_at_ms:at}]},trendlines:{...meta,current_lines:[]},setups:{...meta,setup_candidates:tf==='15m'?[{setup_id:'local-long',direction:'LONG',status:'CONFIRMED',available_at_ms:bar.close_time_ms+500,invalidation_level:90},{setup_id:'local-short',direction:'SHORT',status:'PENDING',available_at_ms:bar.close_time_ms+500}]:[]}};
 }
 const read=createFourFrameReading(d=>views[({'D':'1d','240':'4h','60':'1h','15':'15m'})[d.interval]]);
 let r=read(clone);assert.equal(r.status,'VALID');assert.equal(r.globalTrend,'DOWN');assert.equal(r.phase4h,'RANGE');assert.equal(r.localCandidates[0].relativeToDaily,'AGAINST_DAILY');assert.equal(r.localCandidates[1].relativeToDaily,'WITH_DAILY');assert.equal(r.localCandidates.length,2);assert.equal(r.frames['1h'].nearestResistance.id,'1h-r');assert.equal(r.direction,null);
 views['15m'].b2c.structure_state='DOWN';r=read(clone);assert.equal(r.globalTrend,'DOWN');assert.equal(r.frames['15m'].structure,'DOWN');
 const wrong=structuredClone(clone);wrong.timeframes['15m'].snapshot.canonical_symbol='ETH/USDT';assert.equal(read(wrong).status,'BLOCKED');
 views['15m'].setups.setup_candidates.push({setup_id:'future',direction:'LONG',status:'CONFIRMED',available_at_ms:at+1});assert.equal(read(clone).localCandidates.length,2);
 views['1d'].b2c.structure_state='UP';assert.equal(read(clone).reason,'DAILY_SAME_BAR_CONFLICT');
 views['1d'].b2c.events[0].direction='BULLISH';views['1d'].b2c.events[0].event_type='INITIAL_BULLISH_BREAK';r=createFourFrameReading(d=>views[({'D':'1d','240':'4h','60':'1h','15':'15m'})[d.interval]])(clone);assert.equal(r.globalTrend,'UP');assert.equal(r.localCandidates[1].relativeToDaily,'AGAINST_DAILY');
 console.log('PASS semantic fixtures: range with local trend, both countertrend directions, level identity, daily memory, future candidate and cross-instrument rejection');
}
function scenarioContextFixtures(){
 const at=10000,views={'4h':{structure:'UP'},'1h':{structure:'DOWN'},'15m':{structure:'UP',closedAt:9500}};
 const c={direction:'LONG',status:'CONFIRMED',available_at_ms:9500,invalidation_level:90};
 const read=(x=c,p=100)=>describeScenarioContext(x,views,'DOWN','BOUNDED_RANGE_CANDIDATE',p,at);
 const a=read();assert.equal(a.evidenceState,'CURRENT_CONFIRMATION');assert.equal(a.relativeToDaily,'AGAINST');assert.equal(a.relativeTo4h,'WITH');assert.equal(a.relativeTo1h,'AGAINST');assert.equal(a.relativeTo15m,'WITH');assert.equal(a.decision_authority,'NONE');
 assert.equal(read({...c,status:'PENDING',invalidation_level:null}).evidenceState,'PENDING_CONFIRMATION');
 assert.equal(read({...c,available_at_ms:9499}).evidenceState,'PAST_CONFIRMATION');
 assert.equal(read(c,90).evidenceState,'PRICE_AT_OR_BEYOND_INVALIDATION');
 assert.equal(read({...c,invalidation_level:null}).evidenceState,'NO_VALID_INVALIDATION');
 assert.equal(read({...c,direction:'SHORT',invalidation_level:110},110).evidenceState,'PRICE_AT_OR_BEYOND_INVALIDATION');
 assert.equal(read({...c,direction:'SHORT',invalidation_level:110}).relativeToDaily,'WITH');
 assert.equal(c.status,'CONFIRMED','B7 source candidate must remain unchanged');
 const source={...c,setup_id:'fixture-long',setup_type:'BREAKOUT_RETEST',fresh:true,context:a};
 const h={status:'VALID',scope:JSON.stringify(['okx-v5-rest','okx','linear_perpetual','BTC/USDT']),analysis_as_of_ms:at,price:100,frames:views,phase4h:'BOUNDED_RANGE_CANDIDATE',localCandidates:[source],decision_authority:'NONE'};
 const draft=buildScenarioRiskDraft(h,source.setup_id,'BTCUSDT');assert.equal(draft.side,'LONG');assert.equal(draft.referencePrice,100);assert.equal(draft.invalidation,90);assert.equal(draft.orderAuthority,false);assert.equal(draft.relativeToDaily,'AGAINST');assert.equal(draft.target,undefined);
 assert.equal(buildScenarioRiskDraft(h,source.setup_id,'ETHUSDT'),null);
 assert.equal(buildScenarioRiskDraft({...h,localCandidates:[source,source]},source.setup_id,'BTCUSDT'),null);
 assert.equal(buildScenarioRiskDraft({...h,localCandidates:[{...source,status:'PENDING'}]},source.setup_id,'BTCUSDT'),null);
 assert.equal(buildScenarioRiskDraft({...h,localCandidates:[{...source,fresh:false}]},source.setup_id,'BTCUSDT'),null);
 assert.equal(buildScenarioRiskDraft({...h,price:90},source.setup_id,'BTCUSDT'),null);
 console.log('PASS descriptive scenario context: preserve direction, pending and stale evidence, both invalidation sides, no entry authority');
}
function rangeLifecycleFixtures(){
 const step=14400000,bar=(i,close)=>({close_time_ms:i*step,close});
 const candidate={support:{lower:90,upper:92},resistance:{lower:108,upper:110},contacts:[],observedFrom:step+500,decision_authority:'NONE'};
 let s=advanceRangeContext(null,candidate,[bar(1,100)],step+500,100);assert.equal(s.reason,'ACTIVE');
 const moved={...candidate,support:{lower:95,upper:96}};
 s=advanceRangeContext(s,moved,[bar(1,100),bar(2,101)],2*step+500,91);assert.equal(s.active.support.lower,90);assert.equal(s.active.relation15m,'AT_SUPPORT');
 s=advanceRangeContext(s,null,[bar(1,100),bar(2,101),bar(3,111),bar(4,100)],4*step+500,100);assert.equal(s.reason,'CLOSE_ABOVE');assert.equal(s.active,null);assert.equal(s.exitAt,3*step);assert.equal(s.holdUntil,4*step);
 assert.equal(advanceRangeContext(s,moved,[bar(4,100)],4*step+600,100).active,null,'no same-4H reentry after delayed exit detection');
 assert.equal(describe4hPhase('DOWN',{regime:'RANGE',structure:'UP'},s,moved),'RANGE_EXIT_UP','fresh exit is not masked by another range');
 const again=advanceRangeContext(null,candidate,[bar(1,100)],step+500,100);
 const exit=advanceRangeContext(again,moved,[bar(1,100),bar(2,89)],2*step+500,89);assert.equal(exit.reason,'CLOSE_BELOW');assert.equal(exit.active,null);
 assert.equal(advanceRangeContext(exit,moved,[bar(2,89)],2*step+600,89).active,null);
 const gap=advanceRangeContext(again,null,[bar(3,100)],3*step+500,100);assert.equal(gap.reason,'HISTORY_GAP');
 assert.equal(advanceRangeContext(gap,moved,[bar(3,100)],3*step+600,100).active,null);
 assert.equal(describe4hPhase('UP',{regime:'RANGE',structure:'DOWN'},gap,moved),'UNESTABLISHED');
 assert.equal(describe4hPhase('UP',{regime:'UPTREND',structure:'UP'},exit,moved),'RANGE_EXIT_DOWN');
 assert.equal(describe4hPhase('DOWN',{regime:'UPTREND',structure:'UP'},{reason:'NO_CONFIRMED_GEOMETRY'},null),'AGAINST_DAILY');
 console.log('PASS frozen range lifecycle: no boundary drift, both exits, intervening candles, no same-bar reentry, missing history');
}
function rangeFixtures(){
 const step=14400000,start=Date.UTC(2025,0,1),at=start+20*step+1000;
 const bars=Array.from({length:20},(_,i)=>({open_time_ms:start+i*step,close:100}));
 const pivots=[2,5,9,13].map((i,j)=>({pivot_id:'p'+j,type:j%2?'SWING_HIGH':'SWING_LOW',price:j%2?110:90,source_time_ms:start+i*step,available_at_ms:start+(i+3)*step+500}));
 const zone=(id,role,price,ids)=>({id,role,lower_bound:price,upper_bound:price,pivot_ids:ids,evidence_available_at_ms:Math.max(...pivots.filter(p=>ids.includes(p.pivot_id)).map(p=>p.available_at_ms)),visible_from_ms:at});
 const frame={s:{snapshot_id:'s'},e:{analysis_candles:bars},r:{b2c:{raw_pivots:pivots},projection:{status:'VALID',snapshot_id:'s',analysis_as_of_ms:at,zones:[zone('s','SUPPORT',90,['p0','p2']),zone('r','RESISTANCE',110,['p1','p3'])]}}};
 const read=(f=frame,price=100)=>readBoundedRange(f,20,at,price);
 assert.equal(read().contacts.length,4);assert.equal(read().relation15m,'INSIDE');assert.equal(read(frame,90).relation15m,'AT_SUPPORT');assert.equal(read(frame,110).relation15m,'AT_RESISTANCE');assert.equal(read(frame,111).relation15m,'ABOVE');assert.equal(read(frame,89).relation15m,'BELOW');
 const broken=structuredClone(frame);broken.e.analysis_candles[18].close=111;assert.equal(read(broken),null);
 const future=structuredClone(frame);future.r.b2c.raw_pivots[3].available_at_ms=at+1;assert.equal(read(future),null);
 const stale=structuredClone(frame);stale.r.projection.zones[0].visible_from_ms=at-1;assert.equal(read(stale),null);
 const ambiguity=structuredClone(frame);ambiguity.r.b2c.raw_pivots[1].source_time_ms=ambiguity.r.b2c.raw_pivots[0].source_time_ms;assert.equal(read(ambiguity),null);
 const oneTouch=structuredClone(frame);oneTouch.r.projection.zones[1].pivot_ids=['p1'];assert.equal(read(oneTouch),null);
 const mismatch=structuredClone(frame);mismatch.r.projection.snapshot_id='other';assert.equal(read(mismatch),null);
 console.log('PASS bounded range fixtures: 12 checks (alternation, boundaries, breakout, future, ambiguity, scope)');
}
function selftest(){
 rangeFixtures();
 rangeLifecycleFixtures();
 scenarioContextFixtures();
 console.log('PASS Stage F trend-context synthetic checks:',trendSelftest());
 const at=Date.UTC(2025,0,1,12,5,0),now=at+1500;
 const source=Object.fromEntries(TFS.map((tf,i)=>[tf,dataset(tf,at+i*100)]));
 const legacy=B1MtfEngine.assemble(source,now,{...options,include15m:false});
 assert.equal(legacy.status,'VALID',JSON.stringify(legacy.reasons));assert.deepEqual(legacy.required_timeframes,TFS.slice(0,3));
 const all=B1MtfEngine.assemble(source,now,options);
 hierarchyFixtures(all);
 const result=describe(all);assert.equal(result.status,'VALID',JSON.stringify(result));assert.equal(result.cutoff,at);assert.equal(result.spreadMs,300);
 assert.equal(result.trend.status,'VALID',JSON.stringify(result.trend));
 assert.equal(result.trend.decision_authority,'NONE');
 assert.equal(result.trend.direction,null);
 for(const tf of TFS.slice(0,3))assert.deepEqual(all.timeframes[tf],legacy.timeframes[tf],'legacy timeframe parity '+tf);
 // A periodic fixture guarantees repeatable touches, independent of price drift.
 const repeated=Object.fromEntries(TFS.map((tf,i)=>[tf,dataset(tf,at+i*100,'BTC',true)]));
 const projected=describe(B1MtfEngine.assemble(repeated,now,options));
 assert.equal(projected.status,'VALID');assert.equal(projected.trend.status,'VALID',JSON.stringify(projected.trend));assert.ok(projected.projected.length>=6,'non-vacuous projected zones');
 for(const tf of TFS.slice(0,3))assert.ok(projected.projectionCounts[tf]>=2,tf+' non-vacuous support/resistance');
 assert.ok(TFS.slice(0,3).every(tf=>projected.reading.frames[tf].nearestSupport||projected.reading.frames[tf].nearestResistance),'non-vacuous level reading');
 for(const z of projected.projected){assert.equal(z.visible_from_ms,at);assert.equal(z.target_timeframe,'15m');assert.equal(z.decision_authority,'NONE');assert.ok(z.distancePct>=0);assert.ok(z.visible_from_ms>projected.structure['15m'].lastClose);}
 console.log('PASS actual B2 coordinator on all four timeframes and higher-timeframe level projection',JSON.stringify({structure:projected.structure,projectionCounts:projected.projectionCounts,projected:projected.projected.length}));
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
 console.log('PASS four-timeframe fixture, common cutoff, old three-frame parity, missing/cross-symbol/spread/finality rejections',JSON.stringify({status:result.status,cutoff:result.cutoff,spreadMs:result.spreadMs,structure:result.structure,projectionCounts:result.projectionCounts}));
}
async function live(){
 const adapter=runtime.createMarketDataRuntime({window:{location:{search:'?venue=okx'}},BybitAdapter,OkxRestAdapter,B1DataContract}).selectedMarketAdapter;
 const symbols=['BTCUSDT','ETHUSDT','SOLUSDT'],coverage=Object.fromEntries(symbols.map(s=>[s,'NOT_TESTED']));
 const trendContext=createTrendContext(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 let attempted=0,halt=false;
 // Diagnostic pacing only. Never relax B1 common-cutoff requirements or
 // keep flooding the provider after persistent rate limiting.
 for(const symbol of symbols){
  if(halt)break;
  if(attempted)await sleep(12000);
  for(let n=0;n<2;n++){
   attempted++;
   try{
    const result=describe(await B1MtfEngine.fetchAndAssemble(adapter,symbol,null,options),trendContext);
    coverage[symbol]=result.status==='VALID'&&result.reading?.status==='VALID'?'VALID':'BLOCKED';
    console.log(JSON.stringify({symbol,sample:n+1,status:coverage[symbol],cutoff:result.cutoff,spreadMs:result.spreadMs,reading:result.reading?{globalTrend:result.reading.globalTrend,phase4h:result.reading.phase4h,frames:Object.fromEntries(Object.entries(result.reading.frames??{}).map(([tf,v])=>[tf,v.structure])),reason:result.reading.reason}:null,reasons:result.reasons,decision_authority:'NONE'}));break;
   }catch(error){
    const message=String(error?.message||error),limited=message.includes('OKX_HTTP_429');
    coverage[symbol]=limited?'RATE_LIMITED':'ERROR';console.log(JSON.stringify({symbol,sample:n+1,status:coverage[symbol],message}));
    if(!limited)break;
    if(n===0)await sleep(30000);else halt=true;
   }
  }
 }
 const valid=Object.values(coverage).filter(x=>x==='VALID').length;
 console.log(JSON.stringify({valid,attempted,required:symbols.length,coverage,limitMs:options.maxProviderTimeSpreadMs,decision_authority:'NONE'}));
 if(valid!==symbols.length)process.exitCode=1;
}
if(process.argv[2]==='live')await live();else selftest();

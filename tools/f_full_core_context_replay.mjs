// Stage F preregistered exploratory comparison, NOT production B7 or trade advice.
import fs from 'node:fs';
import {createContextHypothesisEngine} from '../src/analysis/b7-context-hypothesis-engine.mjs';
import {createB7SmallCore} from '../src/analysis/b7-small-core.mjs';
import {createB7SmallCoreR3} from '../src/analysis/b7-small-core-r3.mjs';
import {loadFiveMinute,compareFiveMinute,recordFiveMinute,fiveMinuteFixtures} from './f_five_minute_comparison.mjs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { B1MtfEngine } from '../src/data/b1-mtf-engine.mjs';
import { B2_POLICY_A,B2_POLICY_B,B2_POLICY_C,B2_POLICY_D,MARKET_REGIME_POLICY } from '../src/app/analysis/b2-policies.mjs';
import A from '../src/analysis/b2-causal-swing-engine.mjs';
import B from '../src/analysis/b2b-swing-sequence-engine.mjs';
import C from '../src/analysis/b2c-swing-structure-engine.mjs';
import D from '../src/analysis/b2d-support-resistance-engine.mjs';
import B2I from '../src/analysis/b2i-chart-pattern-engine.mjs';
import EventAnchoredProfileEngine from '../src/analysis/event-anchored-profile-engine.mjs';
import VolumeContextEngine from '../src/analysis/volume-context-engine.mjs';
import SqueezeEngine from '../src/analysis/squeeze-engine.mjs';
const coreCaseAudit=process.argv.includes('--core-case-audit');
import {createFourFrameReading,readBoundedRange,buildScenarioRiskDraft} from '../src/app/ui/mtf-read-only-controller.mjs';
import {createReplayCoordinator} from './mtf_15m_coordinator.mjs';
const TFS=['1d','4h','1h','15m'], STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000}, FILE={'1d':'D','4h':'240','1h':'60','15m':'15'};
const N=260,LAG=500,H=16,FEE=.001;
// Frozen conditional outcome protocol, not a strategy, not portfolio PnL.
// A cutoff follows the last close; the already-open candle cannot be entered
// at its historical open. Use the first subsequent full 15m candle.
const OUTCOME_POLICY=Object.freeze({version:'F_B7_OUTCOME_V1',horizonBars:48,grossTargetR:2,feeBps:5,slippageBps:5,fundingReserveBps:5});
function outcome(bars,at,c,variant='A_ORIGINAL',horizonBars=OUTCOME_POLICY.horizonBars,fundingReserveBps=OUTCOME_POLICY.fundingReserveBps,fixedTarget=null){
 assert.ok(fixedTarget===null||(variant==='A_ORIGINAL'&&Number.isFinite(fixedTarget)&&fixedTarget>0),'fixed target is only an explicit original-direction diagnostic');
 assert.ok([24,48,96,192].includes(horizonBars)&&Number.isFinite(fundingReserveBps)&&fundingReserveBps>=0);
 assert.ok(['A_ORIGINAL','B_SWAP_BARRIERS','C_REVERSE_EQUAL_RISK'].includes(variant));
 const p={...OUTCOME_POLICY,horizonBars,fundingReserveBps},step=STEP['15m'],first=Math.ceil(at/step)*step;
 const start=upper(bars,first);
 const window=bars.slice(start,start+p.horizonBars);
 if(window.length!==p.horizonBars||window.some((b,i)=>b.ts!==first+i*step||b.closeTs!==b.ts+step))return {status:'MISSING_FUTURE_WINDOW'};
 const entry=window[0].open,originalStop=c.invalidation_level,originalDirection=c.direction==='LONG'?1:-1;
 const distance=originalDirection*(entry-originalStop);
 // Identical eligibility and entry time: no selection based on future returns.
 if(!Number.isFinite(distance)||distance<=0)return {status:'ENTRY_BEYOND_INVALIDATION'};
 const originalTarget=fixedTarget??entry+originalDirection*p.grossTargetR*distance;
 if(!Number.isFinite(originalTarget)||originalTarget<=0)return {status:'INVALID_TARGET'};
 const d=variant==='A_ORIGINAL'?originalDirection:-originalDirection;
 const stop=variant==='A_ORIGINAL'?originalStop:variant==='B_SWAP_BARRIERS'?originalTarget:entry-d*distance;
 const target=variant==='A_ORIGINAL'?originalTarget:variant==='B_SWAP_BARRIERS'?originalStop:entry+d*p.grossTargetR*distance;
 if(!Number.isFinite(stop)||stop<=0||!Number.isFinite(target)||target<=0||d*(entry-stop)<=0||d*(target-entry)<=0)return {status:'INVALID_REVERSE_BARRIERS'};
 const slip=p.slippageBps/10000,fee=p.feeBps/10000,open=entry*(1+d*slip),stopExec=stop*(1-d*slip),targetExec=target*(1-d*slip);
 const funding=Math.max(open,stopExec,targetExec)*p.fundingReserveBps/10000;
 const risk=d*(open-stopExec)+(open+stopExec)*fee+funding;
 if(!(Number.isFinite(risk)&&risk>0))return {status:'INVALID_RISK'};
 let rawExit=window.at(-1).close,kind='TIMEOUT',exitBar=window.at(-1),ambiguous=false;
 for(const b of window){
  const gapStop=d*(b.open-stop)<=0,gapTarget=d*(b.open-target)>=0;
  const hitsStop=d===1?b.low<=stop:b.high>=stop,hitsTarget=d===1?b.high>=target:b.low<=target;
  // Opening gaps precede intrabar touches. Do not grant favorable gap fills.
  if(gapStop){rawExit=b.open;kind='STOP_GAP';exitBar=b;break;}
  if(gapTarget){rawExit=target;kind='TARGET';exitBar=b;break;}
  if(hitsStop){rawExit=stop;kind='STOP';ambiguous=hitsTarget;exitBar=b;break;}
  if(hitsTarget){rawExit=target;kind='TARGET';exitBar=b;break;}
 }
 const executedExit=rawExit*(1-d*slip);
 const netR=(d*(executedExit-open)-(open+executedExit)*fee-funding)/risk;
 assert.ok(Number.isFinite(netR)&&first>=at&&exitBar.closeTs<=first+p.horizonBars*step);
 return {status:'EVALUATED',kind,netR,ambiguous,entryAt:first,exitAt:exitBar.closeTs,entry,stop,target};
}
function outcomeFixtures(){
 const step=STEP['15m'],at=1000,bar=(i,o,h,l,c)=>({ts:i*step,closeTs:(i+1)*step,open:o,high:h,low:l,close:c});
 const base=Array.from({length:49},(_,i)=>bar(i,100,101,99,100));
 const change=(i,b)=>base.map((x,j)=>j===i?b:x);
 const long={direction:'LONG',invalidation_level:90},short={direction:'SHORT',invalidation_level:110};
 const both=outcome(change(1,bar(1,100,121,89,100)),at,long);assert.equal(both.kind,'STOP');assert.equal(both.ambiguous,true);assert.ok(Math.abs(both.netR+1)<1e-12);assert.equal(both.entryAt,step);
 const win=outcome(change(1,bar(1,100,121,99,120)),at,long);assert.equal(win.kind,'TARGET');assert.ok(win.netR>0&&win.netR<2);
 assert.equal(outcome(change(1,bar(1,100,101,79,80)),at,short).kind,'TARGET');
 assert.equal(outcome(change(2,bar(2,85,87,82,86)),at,long).kind,'STOP_GAP');
 assert.ok(outcome(change(2,bar(2,85,87,82,86)),at,long).netR< -1);
 assert.equal(outcome(base,at,long).kind,'TIMEOUT');assert.ok(outcome(base,at,long).netR<0);
 assert.equal(outcome(base.slice(0,-1),at,long).status,'MISSING_FUTURE_WINDOW');
 assert.equal(outcome(change(1,bar(1,89,91,88,90)),at,long).status,'ENTRY_BEYOND_INVALIDATION');
 assert.equal(outcome(change(1,bar(1,100,110,80,90)),at,short).ambiguous,true);
 const down=change(1,bar(1,100,101,79,80));
 const a=outcome(down,at,long),b=outcome(down,at,long,'B_SWAP_BARRIERS'),r=outcome(down,at,long,'C_REVERSE_EQUAL_RISK');
 assert.equal(a.kind,'STOP');assert.equal(b.kind,'TARGET');assert.equal(r.kind,'TARGET');
 assert.equal(b.stop,a.target);assert.equal(b.target,a.stop);assert.equal(r.stop,110);assert.equal(r.target,80);
 assert.ok(b.netR>0&&b.netR<.5&&r.netR>0&&r.netR<2);
 assert.equal(a.entryAt,b.entryAt);assert.equal(a.entryAt,r.entryAt);
 const bothReverse=outcome(change(1,bar(1,100,121,89,100)),at,long,'B_SWAP_BARRIERS');
 assert.equal(bothReverse.kind,'STOP');assert.equal(bothReverse.ambiguous,true);
 const up=change(1,bar(1,100,121,99,120));
 assert.equal(outcome(up,at,short,'C_REVERSE_EQUAL_RISK').kind,'TARGET');
 assert.equal(outcome(up,at,short,'B_SWAP_BARRIERS').kind,'TARGET');
 assert.equal(outcome(base,at,long,'B_SWAP_BARRIERS').kind,'TIMEOUT');
 assert.equal(outcome(change(1,bar(1,89,91,88,90)),at,long,'C_REVERSE_EQUAL_RISK').status,'ENTRY_BEYOND_INVALIDATION');
 assert.equal(outcome(base,at,{direction:'LONG',invalidation_level:40},'C_REVERSE_EQUAL_RISK').status,'INVALID_REVERSE_BARRIERS');
 const extended=Array.from({length:193},(_,i)=>bar(i,100,101,99,100));
 extended[65]=bar(65,100,121,99,120);
 const h12=outcome(extended,at,long),h24=outcome(extended,at,long,'A_ORIGINAL',96);
 assert.equal(h12.kind,'TIMEOUT');assert.equal(h24.kind,'TARGET');
 assert.equal(h24.stop,h12.stop);assert.equal(h24.target,h12.target);assert.equal(h24.entryAt,h12.entryAt);
 extended[2]=bar(2,100,101,89,90);
 assert.deepEqual(outcome(extended,at,long),outcome(extended,at,long,'A_ORIGINAL',192));
 assert.ok(outcome(extended,at,long,'A_ORIGINAL',192,20).netR<=0);
}
outcomeFixtures();
function recordOutcome(bucket,o){
 bucket.events=(bucket.events??0)+1;
 bucket.statuses??={};bucket.statuses[o.status]=(bucket.statuses[o.status]??0)+1;
 if(o.status!=='EVALUATED')return;
 bucket.evaluated=(bucket.evaluated??0)+1;bucket.exits??={};bucket.exits[o.kind]=(bucket.exits[o.kind]??0)+1;
 bucket.ambiguous=(bucket.ambiguous??0)+Number(o.ambiguous);
 bucket.positive=(bucket.positive??0)+Number(o.netR>0);
 bucket.sumR=(bucket.sumR??0)+o.netR;
 bucket.meanR=bucket.sumR/bucket.evaluated;
 bucket.positiveRate=bucket.positive/bucket.evaluated;
}
// Pair all variants on the same frozen candidates. Per-variant R is
// normalized by that variant's modelled stop risk; also retain the common
// eligible cohort so reverse barriers outside the positive price domain
// cannot silently make one variant look better. No portfolio return claim.
// Time-only ablation: same candidates, entry, direction and price barriers.
// Fixed cost reserve isolates duration; scaled reserve is a conservative
// sensitivity, not measured historical funding. Preserve original 12h result.
const TIME_HORIZONS=[24,48,96,192];
function timeAudit(){return {policy:{version:'F_B7_TIME_V1',hours:[6,12,24,48],fixedReserveBps:5,scaledReserveBpsByHours:{6:2.5,12:5,24:10,48:20},authority:'NONE'},all:{},common:{},byType:{},byOriginalExit:{},lateTargetAfterStop:{stops:0,by12h:0,by24h:0,by48h:0},excluded:{}};}
function recordTime(a,bars,at,c,original){
 const variants=Object.fromEntries(TIME_HORIZONS.map(n=>[n/4,outcome(bars,at,c,'A_ORIGINAL',n)]));
 assert.deepEqual(variants[12],original,'12h baseline must not drift');
 for(const [hours,o] of Object.entries(variants))recordOutcome(a.all[hours]??={},o);
 if(!Object.values(variants).every(o=>o.status==='EVALUATED')){
  const k=Object.values(variants).map(o=>o.status).join('|');a.excluded[k]=(a.excluded[k]??0)+1;return;
 }
 for(const [hours,o] of Object.entries(variants)){
  const h=Number(hours),base=a.common[hours]??={},scaled=outcome(bars,at,c,'A_ORIGINAL',h*4,5*h/12);
  assert.equal(o.entryAt,original.entryAt);assert.equal(o.entry,original.entry);assert.equal(o.stop,original.stop);assert.equal(o.target,original.target);
  if(h>=12&&original.kind!=='TIMEOUT')assert.deepEqual(o,original,'extending duration cannot undo an executed stop or target');
  assert.equal(scaled.kind,o.kind);assert.equal(scaled.exitAt,o.exitAt);
  recordOutcome(base.fixed??={},o);recordOutcome(base.scaled??={},scaled);
  recordOutcome((a.byType[c.setup_type]??={})[hours]??={},o);
  recordOutcome((a.byOriginalExit[original.kind]??={})[hours]??={},o);
 }
 if(['STOP','STOP_GAP'].includes(original.kind)){
  const s=a.lateTargetAfterStop;s.stops++;
  const start=upper(bars,original.entryAt),window=bars.slice(start,start+192);
  const d=c.direction==='LONG'?1:-1;
  for(const hours of [12,24,48])s['by'+hours+'h']+=Number(window.slice(0,hours*4).some(b=>b.ts>=original.exitAt&&(d===1?b.high>=original.target:b.low<=original.target)));
 }
}
function inversionAudit(){return {policy:{...OUTCOME_POLICY,version:'F_B7_INVERSION_V1',variants:{A_ORIGINAL:'original B7 direction and gross 2R target',B_SWAP_BARRIERS:'opposite direction; original TP becomes SL, original SL becomes TP; gross reward/risk 0.5',C_REVERSE_EQUAL_RISK:'opposite direction; mirror original gross stop distance and use gross 2R target'},authority:'NONE'},all:{},byType:{},byOriginalSide:{},byOriginalDaily:{},common:{},pairedWins:{},excluded:{}};}
function recordInversion(a,bars,at,c,original,daily){
 const B=outcome(bars,at,c,'B_SWAP_BARRIERS'),C=outcome(bars,at,c,'C_REVERSE_EQUAL_RISK');
 const variants={A_ORIGINAL:original,B_SWAP_BARRIERS:B,C_REVERSE_EQUAL_RISK:C};
 const record=(bucket)=>{for(const [k,v] of Object.entries(variants))recordOutcome(bucket[k]??={},v);};
 record(a.all);
 record(a.byType[c.setup_type]??={});
 record(a.byOriginalSide[c.direction]??={});
 record(a.byOriginalDaily[daily??'UNKNOWN']??={});
 if(Object.values(variants).every(v=>v.status==='EVALUATED')){
  assert.equal(original.entryAt,B.entryAt);assert.equal(original.entryAt,C.entryAt);
  assert.equal(original.entry,B.entry);assert.equal(original.entry,C.entry);
  assert.equal(original.stop,B.target);assert.equal(original.target,B.stop);
  record(a.common);
  for(const [k,v] of Object.entries({B_SWAP_BARRIERS:B,C_REVERSE_EQUAL_RISK:C})){
   const p=a.pairedWins[k]??={n:0,originalPositive:0,reversePositive:0,bothPositive:0,bothNonPositive:0,reversePositiveOriginalNonPositive:0,sumDeltaR:0};
   p.n++;p.originalPositive+=Number(original.netR>0);p.reversePositive+=Number(v.netR>0);
   p.bothPositive+=Number(original.netR>0&&v.netR>0);
   p.bothNonPositive+=Number(original.netR<=0&&v.netR<=0);
   p.reversePositiveOriginalNonPositive+=Number(original.netR<=0&&v.netR>0);
   p.sumDeltaR+=v.netR-original.netR;
  }
 }else{
  const k=Object.values(variants).map(v=>v.status).join('|');a.excluded[k]=(a.excluded[k]??0)+1;
 }
}
function load(dir,symbol,tf){
 const rows=fs.readFileSync(path.join(dir,symbol+'_'+FILE[tf]+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{
 const [ts,open,high,low,close,volume,turnover]=l.split(',').slice(0,7).map(Number);
 assert.ok(Number.isSafeInteger(ts)&&ts%STEP[tf]===0&&[open,high,low,close].every(x=>Number.isFinite(x)&&x>0)&&high>=Math.max(open,low,close)&&low<=Math.min(open,high,close)&&Number.isFinite(volume)&&volume>=0&&Number.isFinite(turnover)&&turnover>=0,'bad archived candle '+symbol+tf);
 return {ts,closeTs:ts+STEP[tf],open,high,low,close,volume,turnover};});
 for(let i=1;i<rows.length;i++)assert.ok(rows[i].ts>rows[i-1].ts,'duplicate or disorder '+symbol+tf);
 return rows;
}
function upper(rows,t){let a=0,b=rows.length;while(a<b){const m=(a+b)>>1;if(rows[m].closeTs<=t)a=m+1;else b=m;}return a;}
function datasets(rows,symbol,at){return Object.fromEntries(TFS.map((tf,i)=>{
 const end=upper(rows[tf],at-LAG),allCandles=rows[tf].slice(Math.max(0,end-N),end);
 return [tf,{symbol,source:'Bybit',marketType:'Linear Perpetual',interval:FILE[tf],hostUsed:'archive-replay',providerServerTimeMs:at+i*100,serverTimeMs:at+i*100,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:[],quality:{requestedCount:N,totalFetched:allCandles.length,responseShortfall:N-allCandles.length,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}}];
 }));}
function structures(m){const out={};for(const tf of TFS){
 const e=m.timeframes[tf],snapshot=e.snapshot,quality_report=e.quality_report,analysis_as_of_ms=m.analysis_as_of_ms;
 const a=A.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,policy:B2_POLICY_A});assert.equal(a.status,'VALID','A '+tf);
 const b=B.analyze({b2a_result:a,policy:B2_POLICY_B});assert.equal(b.status,'VALID','B '+tf);
 const c=C.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,b2a_result:a,b2b_result:b,policy:B2_POLICY_C});assert.equal(c.status,'VALID','C '+tf);
 assert.ok(c.events.every(e=>e.available_at_ms<=analysis_as_of_ms));out[tf]={b2c:c};
 }return out;}

// Diagnostic funnel only: unchanged existing B2G zones, no threshold tuning.
// Each stage counts snapshots with >=1 surviving pair, not numbers of correlated pairs.
function contactFunnel(m,full,lookback){
 const at=m.analysis_as_of_ms,bars=m.timeframes['4h'].analysis_candles.slice(-lookback);
 const from=bars[0].open_time_ms,projection=full.projection,pivots=full.b2c.raw_pivots;
 const byId=new Map(pivots.map(p=>[p.pivot_id,p]));
 const recent=pivots.filter(p=>p.source_time_ms>=from&&p.available_at_ms<=at);
 const zones=projection?.status==='VALID'?(projection.zones??[]).filter(z=>z.visible_from_ms===at&&Number.isSafeInteger(z.evidence_available_at_ms)&&z.evidence_available_at_ms<=at&&Number.isFinite(z.lower_bound)&&Number.isFinite(z.upper_bound)&&z.lower_bound>0&&z.upper_bound>=z.lower_bound&&Array.isArray(z.pivot_ids)):[];
 const countSide=(a,type)=>a.filter(p=>p.type===type).length;
 const contacts=z=>z.pivot_ids.map(id=>byId.get(id)).filter(p=>p&&p.source_time_ms>=from&&p.available_at_ms<=at&&p.type===(z.role==='SUPPORT'?'SWING_LOW':'SWING_HIGH')&&p.price>=z.lower_bound&&p.price<=z.upper_bound);
 const lower=zones.filter(z=>z.role==='SUPPORT').map(z=>({z,c:contacts(z)})),upper=zones.filter(z=>z.role==='RESISTANCE').map(z=>({z,c:contacts(z)}));
 let disjoint=false,twoPerSide=false,alternate=false,inside=false;
 for(const a of lower)for(const b of upper){
  if(a.z.upper_bound>=b.z.lower_bound)continue;disjoint=true;
  if(new Set(a.c.map(p=>p.source_time_ms)).size<2||new Set(b.c.map(p=>p.source_time_ms)).size<2)continue;twoPerSide=true;
  const ordered=[...a.c,...b.c].sort((x,y)=>x.source_time_ms-y.source_time_ms),runs=[];
  for(const p of ordered){if(ordered.some(q=>q.source_time_ms===p.source_time_ms&&q.type!==p.type))continue;if(runs.at(-1)?.type!==p.type)runs.push(p);}
  if(runs.length<4)continue;alternate=true;
  if(bars.filter(b=>b.open_time_ms>=runs[0].source_time_ms).every(bar=>bar.close>=a.z.lower_bound&&bar.close<=b.z.upper_bound))inside=true;
 }
 return {recentPivotsBothSides:countSide(recent,'SWING_LOW')>=2&&countSide(recent,'SWING_HIGH')>=2,confirmedBothSides:lower.length>0&&upper.length>0,disjoint,twoPerSide,alternate,inside,recentPivots:recent.length,zoneCount:zones.length};
}
// Experimental comparison only: rerun the existing B2D engine, with its original
// confirmation/cluster mechanics, at one predeclared volatility-normalized span.
// Do not alter production policy, tune thresholds, or interpret coverage as precision.
function volatilityZoneComparison(m,full,price,symmetric=true){
 const e=m.timeframes['4h'],s=e.snapshot,at=m.analysis_as_of_ms,atr=full.regime?.features?.atr;
 if(!Number.isFinite(atr)||atr<=0)return {status:'UNAVAILABLE'};
 const d=D.analyze({policy:B2_POLICY_D,zone_policy:{version:symmetric?'b2d-symmetric-span-research-v1':'b2d-absolute-span-v1',instrument_symbol:s.canonical_symbol,timeframe:'4h',cluster_method:symmetric?'MAXIMAL_SPAN_WINDOWS_RESEARCH_V1':'MAX_TOTAL_SPAN_V1',max_cluster_span_price:0.5*atr,min_independent_touches:2},snapshot:s,quality_report:e.quality_report,b2c_result:full.b2c,analysis_as_of_ms:at,timeframe:'4h'});
 if(d.status!=='VALID')return {status:d.status,reason:d.reasons??d.reason};
 // Adapt validated B2D geometry for this read-only diagnostic only, not production B2G.
 const projection={status:'VALID',snapshot_id:s.snapshot_id,analysis_as_of_ms:at,zones:d.zones.map(z=>({id:z.zone_id,role:z.role,lower_bound:z.lower_bound,upper_bound:z.upper_bound,pivot_ids:z.pivot_ids,visible_from_ms:z.projection_visible_from_ms,evidence_available_at_ms:z.available_at_ms}))};
 const r={...full,projection};
 const candidate=readBoundedRange({r,e,s},MARKET_REGIME_POLICY.range_lookback,at,price);
 const funnel=contactFunnel(m,r,MARKET_REGIME_POLICY.range_lookback);
 assert.equal(Boolean(candidate),funnel.inside);
 return {status:'VALID',funnel,candidate,span:0.5*atr};
}
// Reuse the existing B2-I fixture policy without tuning it against this sample.
// Distinguish horizontal, rising and falling geometries, and broken vs intact.
function existingChannelComparison(m,full,price){
 const e=m.timeframes['4h'],s=e.snapshot,h=full.trendlines,at=m.analysis_as_of_ms;
 const policy={version:'b2i-geometric-patterns-v1',b1_quality_policy_version:e.quality_report.policy_version,b2h_engine_version:h?.engine_version,b2h_policy_version:h?.policy_version,finality_safety_lag_ms:500,parallel_slope_tolerance_atr_per_bar:0.02,flat_slope_threshold_atr_per_bar:0.015,min_channel_width_atr:2,max_channel_width_atr:20,max_channel_width_drift_ratio:0.25,max_formation_width_ratio:0.7,min_common_observation_bars:5,min_apex_bars:5,max_apex_bars:80,break_buffer_atr:0.25};
 const r=B2I.analyze({policy,snapshot:s,quality_report:e.quality_report,b2h_result:h,analysis_as_of_ms:at,timeframe:'4h'});
 if(r.status!=='VALID')return {status:r.status,reason:r.admission?.reasons?.[0]?.code??'UNKNOWN'};
 const active=r.channels.filter(z=>['INSIDE','WICK_TEST'].includes(z.current_state)&&['ACTIVE','THIRD_TOUCH_CONFIRMED'].includes(z.support_line_state)&&['ACTIVE','THIRD_TOUCH_CONFIRMED'].includes(z.resistance_line_state));
 assert.ok(active.every(z=>z.visible_at_ms===at&&z.evidence_available_at_ms<=at&&z.input_snapshot_id===s.snapshot_id));
 const categories=[...new Set(active.map(z=>z.pattern_type))].sort();
 const horizontal=active.filter(z=>z.pattern_type==='RANGE_CHANNEL');
 // Preserve disagreement instead of picking a favorable direction.
 const state=categories.length===0?'NONE':categories.length>1?'AMBIGUOUS':categories[0];
 const ranges=horizontal.map(z=>({id:z.pattern_id,support:z.support_price_at_cutoff,resistance:z.resistance_price_at_cutoff,position:price<z.support_price_at_cutoff?'BELOW':price>z.resistance_price_at_cutoff?'ABOVE':'INSIDE',visibleAt:z.visible_at_ms}));
 return {status:'VALID',state,categories,ranges,broken:r.channels.filter(z=>z.current_state.startsWith('CLOSE_BREAK')).length,formations:r.formations.length};
}
// Metamorphic test: reflect price about an arbitrary fixed positive constant.
// This is synthetic research data, never a market forecast. Both raw swing roles
// and channel directions should exchange; ATR and candle distances are unchanged.
function mirroredRangeCheck(input,m,full,price,symbol){
 const K=symbol==='BTCUSDT'?1000000:100000;
 const reflected=Object.fromEntries(Object.entries(input).map(([tf,ds])=>[tf,{...ds,allCandles:ds.allCandles.map(b=>({...b,open:K-b.open,high:K-b.low,low:K-b.high,close:K-b.close,turnover:K*b.volume-b.turnover}))}]));
 const at=m.analysis_as_of_ms;
 const mirrored=B1MtfEngine.assemble(reflected,at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
 if(mirrored.status!=='VALID')return {status:'BLOCKED',reason:'MIRROR_B1_'+mirrored.status};
 const e=mirrored.timeframes['4h'],s=e.snapshot,q=e.quality_report,tf='4h';
 const a=A.analyze({snapshot:s,quality_report:q,timeframe:tf,analysis_as_of_ms:at,policy:B2_POLICY_A});
 if(a.status!=='VALID')return {status:'BLOCKED',reason:'MIRROR_A_'+a.status};
 const b=B.analyze({b2a_result:a,policy:B2_POLICY_B});
 if(b.status!=='VALID')return {status:'BLOCKED',reason:'MIRROR_B_'+b.status};
 const cc=C.analyze({snapshot:s,quality_report:q,timeframe:tf,analysis_as_of_ms:at,b2a_result:a,b2b_result:b,policy:B2_POLICY_C});
 if(cc.status!=='VALID')return {status:'BLOCKED',reason:'MIRROR_C_'+cc.status};
 const alt=volatilityZoneComparison(mirrored,{b2c:cc,regime:full.regime},K-price);
 return {...alt,K};
}
// Provisional labels by the same assistant from raw 36-bar ASCII OHLC charts,
// before inspecting the model outputs for these Q2 cases. NOT independent truth.
// RANGE = repeated horizontal oscillation in the current phase; UNCERTAIN =
// plausible short consolidation but unclear boundaries; OTHER = clear directional
// leg or transition. No forced binary labels.
const visualReview=Object.freeze({
 'BTCUSDT-2024-04-05':'OTHER','BTCUSDT-2024-04-20':'UNCERTAIN',
 'BTCUSDT-2024-05-05':'OTHER','BTCUSDT-2024-05-20':'UNCERTAIN',
 'BTCUSDT-2024-06-05':'OTHER','BTCUSDT-2024-06-20':'OTHER',
 'ETHUSDT-2024-04-05':'OTHER','ETHUSDT-2024-04-20':'UNCERTAIN',
 'ETHUSDT-2024-05-05':'OTHER','ETHUSDT-2024-05-20':'UNCERTAIN',
 'ETHUSDT-2024-06-05':'RANGE','ETHUSDT-2024-06-20':'OTHER'
});
// V24: descriptive case audit, fixed original cohort; never used by B7.
const takeLast=(a,n=12)=>Array.isArray(a)?a.slice(-n):[];
const moduleStatus=x=>({status:x?.status??'UNAVAILABLE',reason:x?.reason??null});
function fiveBefore(symbol,at,n=12){
 const end=Math.floor((at-LAG)/300000)*300000;
 const bars=Array.from({length:n},(_,i)=>fiveRows?.[symbol]?.get(end-(n-i)*300000)??null);
 return {status:bars.every(Boolean)?'AVAILABLE':'MISSING_5M',bars};
}
function caseContext(h,results,m,symbol,at,c){
 assert.equal(h.analysis_as_of_ms,at);
 const frames={};
 for(const tf of TFS){
  const r=results[FILE[tf]],view=h.frames[tf],e=m.timeframes[tf],candles=e.analysis_candles;
  assert.ok(candles.every(b=>b.close_time_ms+LAG<=at),'future candle in case context');
  const pack={qualityStatus:'VALID',symbol,timeframe:tf,snapshotId:r.b2c.snapshot_id,intervalMs:STEP[tf],cutoff:at,candles:candles.map(b=>({...b,closed:true,closeTime:b.close_time_ms+LAG}))};
  const volume=VolumeContextEngine.analyze(pack),squeeze=SqueezeEngine.analyze(pack);
  const localCandidate=tf==='15m'?c:null;
  const shadow=localCandidate?r.shadowDecision?.decisions?.find(x=>x.setup_id===localCandidate.setup_id)??null:null;
  const readiness=localCandidate?r.entryReadiness?.assessments?.find(x=>x.setup_id===localCandidate.setup_id)??null:null;
  frames[tf]={view,regime:{...moduleStatus(r.regime),bias:r.regime?.directional_bias??null,features:r.regime?.features??null},
   impulse:{...moduleStatus(r.impulse),event:r.impulse?.event??null},volume,squeeze,
   pivots:takeLast(r.b2a?.pivots),sequence:takeLast(r.b2b?.sequence),structureEvents:takeLast(r.b2c?.events),protectedLevel:r.b2c?.protected_level??null,
   zones:{...moduleStatus(r.zoneContext),active:r.zoneContext?.active_zone_selection??null,selected:r.zoneRelevance?.selected??[],nearestSupport:view.nearestSupport,nearestResistance:view.nearestResistance},
   retests:takeLast(r.b2e?.lifecycles),breakoutQuality:takeLast(r.breakoutQuality?.breakouts),
   matchedLifecycle:localCandidate?r.b2e?.lifecycles?.find(x=>x.lifecycle_id===localCandidate.evidence?.lifecycle_id)??null:null,
   matchedBreakout:localCandidate?r.breakoutQuality?.breakouts?.find(x=>x.lifecycle_id===localCandidate.evidence?.lifecycle_id)??null:null,
   heatmap:{...moduleStatus(r.levelHeatmap),strongest:r.levelHeatmap?.strongest??[],nearest:r.levelHeatmap?.nearest??[]},
   avwap:{...moduleStatus(r.anchoredVwap),anchors:r.anchoredVwap?.anchors??[],excluded:r.anchoredVwap?.excluded??[]},
   sessionAvwap:{...moduleStatus(r.avwap),anchors:r.avwap?.anchors??[]},
   multiScale:{...moduleStatus(r.multiScaleSwings),diagnostics:r.multiScaleSwings?.diagnostics??null},
   shadow,readiness,vision:{...moduleStatus(r.technicalVision),decision:r.technicalVision?.vision_decision??null,selected:r.technicalVision?.selected_setup_id??null,scores:r.technicalVision?.scores??null,targets:r.technicalVision?.potential_targets??[],againstLong:r.technicalVision?.factors_against_long??[],againstShort:r.technicalVision?.factors_against_short??[]},
   latestCandle:candles.at(-1),candleFeatures:r.setups?.latest_candle_features??null};
 }
 return {at,global:h.globalTrend,phase:h.phase4h,price:h.price,range:h.rangeContext4h??null,rangeCandidate:h.rangeCandidate4h??null,profiles:h.profiles??[],frames,five:fiveBefore(symbol,at),opposingCandidates:h.scenarioSummary.opposingCurrentDirections};
}
function isolatedCaseContext(rows,symbol,at,c){
 const r={};
 const read=createFourFrameReading(dataset=>{const x=createReplayCoordinator().analyze(dataset);r[dataset.interval]=x;return x;},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
 const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
 const h=read(m);
 return h.status==='VALID'?{status:'VALID',...caseContext(h,r,m,symbol,at,c)}:{status:'BLOCKED',reason:h.reason,at};
}
function caseOutcome(rows,symbol,c,at,o,pre){
 const d=c.direction==='LONG'?1:-1,dist=d*(o.entry-o.stop),window=rows['15m'].slice(upper(rows['15m'],o.entryAt),upper(rows['15m'],o.entryAt)+48);
 assert.equal(window.length,48);assert.ok(dist>0);
 const stopped=describeStoppedPath(rows['15m'],{id:c.setup_id,at,side:c.direction,stop:c.invalidation_level,type:c.setup_type,daily:c.context.relativeToDaily,phase:pre.phase},o);
 const pathClass=o.netR>0?'NET_POSITIVE':stopped?.state??'OTHER_NONPOSITIVE';
 const paired=compareFiveMinute(fiveRows[symbol],rows['15m'],c.direction,o);
 const future5m=paired.status==='MATCHED'?Array.from({length:144},(_,i)=>fiveRows[symbol].get(o.entryAt+i*300000)):null;
 return {id:c.setup_id,symbol,at,type:c.setup_type,side:c.direction,daily:c.context.relativeToDaily,pre,evidence:c.evidence,baseline:o,pathClass,stopped,
  path:{directionalClosePct:Object.fromEntries([1,4,16,24,48].map(n=>[n,100*d*(window[n-1].close-o.entry)/o.entry])),
  mfeR:Math.max(0,...window.map(b=>d===1?b.high-o.entry:o.entry-b.low))/dist,
  maeR:Math.max(0,...window.map(b=>d===1?o.entry-b.low:b.high-o.entry))/dist,bars15m:window,paired,future5m},
  beforeEntry5m:fiveBefore(symbol,o.entryAt-1),exitContext:isolatedCaseContext(rows,symbol,o.exitAt+1000,c),
  endContext:isolatedCaseContext(rows,symbol,window.at(-1).closeTs+1000,c)};
}
function coreCaseSummary(cases){
 const groups={};const add=(name,key,x)=>{const a=(groups[name]??={})[String(key??'UNKNOWN')]??={n:0,positive:0,netR:0,stop:0,lateTarget:0,noReturn:0,directionPositive12h:0};a.n++;a.positive+=+(x.baseline.netR>0);a.netR+=x.baseline.netR;a.stop+=+['STOP','STOP_GAP'].includes(x.baseline.kind);a.lateTarget+=+(x.stopped?.state==='ORIGINAL_TARGET_AFTER_STOP');a.noReturn+=+(x.stopped?.state==='NO_RETURN_TO_ENTRY');a.directionPositive12h+=+(x.path.directionalClosePct[48]>0);};
 const bucket=(v,edges)=>!Number.isFinite(v)?'UNKNOWN':v<edges[0]?'<'+edges[0]:v<edges[1]?edges.join('–'):'>='+edges[1];
 for(const x of cases){
  add('setup',x.type,x);add('side',x.side,x);add('phase',x.pre.phase,x);add('daily',x.daily,x);add('phaseAndSetup',x.pre.phase+'|'+x.type,x);
  add('pathClass',x.pathClass,x);const f=x.pre.frames['15m'],atr=f.regime.features?.atr,d=x.side==='LONG'?1:-1;
  add('shadow',f.shadow?.shadow_state,x);add('readiness',f.readiness?.status,x);add('vision',f.vision.decision,x);
  add('localRegime',f.view.regime,x);add('localImpulse',f.impulse.event?.classification,x);add('impulseDirection',f.impulse.event?.direction,x);
  add('referenceStopATR',atr>0?bucket(d*(x.pre.price-x.baseline.stop)/atr,[0.5,1]):'UNKNOWN',x);
  for(const tf of TFS){
   const f=x.pre.frames[tf],z=d===1?f.view.nearestResistance:f.view.nearestSupport;
   const distance=z?Math.max(z.lower-x.pre.price,x.pre.price-z.upper,0):null;
   const risk=d*(x.pre.price-x.baseline.stop);
   add(tf+'Structure',f.view.structure,x);add(tf+'ObstacleR',risk>0&&distance!==null?bucket(distance/risk,[1,2]):'UNKNOWN',x);
   add(tf+'VolumeStatus',f.volume.status,x);add(tf+'SqueezeStatus',f.squeeze.status,x);
   add(tf+'AVWAPCoverage',f.avwap.anchors.length?'AVAILABLE':f.avwap.status==='VALID'?'NO_ANCHORS':f.avwap.status,x);
  }
  add('profileCoverage',x.pre.profiles.filter(p=>p.status==='VALID').length,x);add('exitContext',x.exitContext.status,x);add('endContext',x.endContext.status,x);
 }
 return groups;
}
function study(rows,symbol,start,end,cadence=STEP['4h']){
 // Evaluate a frozen range independently of subsequent moving zone membership.
 // This counts observed episodes, not trades or successful price predictions.
 let episode=null;
 const episodes=[];
 const closeEpisode=(reason,at)=>{if(episode){episode.endAt=at;episode.endReason=reason;episodes.push(episode);episode=null;}};
 const updateEpisode=(candidate,at,h)=>{
  const local=h.frames['15m'].structure, parent=h.frames['4h'].close;
  if(episode&&(parent<episode.lower||parent>episode.upper)){
   closeEpisode(parent<episode.lower?'CLOSE_BELOW':'CLOSE_ABOVE',at);
   return; // A confirmed exit cannot also open a different range on the same observation.
  }
  if(!episode&&candidate){episode={startAt:at,lower:candidate.support.lower,upper:candidate.resistance.upper,globalAtStart:h.globalTrend,snapshots:0,localUp:0,localDown:0,localUnknown:0,globalChanged:false,missingCandidateSnapshots:0};}
  if(episode){episode.snapshots++;episode.localUp+=+(local==='UP');episode.localDown+=+(local==='DOWN');episode.localUnknown+=+(!['UP','DOWN'].includes(local));episode.globalChanged||=h.globalTrend!==episode.globalAtStart;episode.missingCandidateSnapshots+=+(!candidate);}
 };
 let results={};
 const read=createFourFrameReading(dataset=>{const full=createReplayCoordinator().analyze(dataset);results[dataset.interval]=full;return full;},coreCaseAudit?EventAnchoredProfileEngine:undefined,MARKET_REGIME_POLICY);
 const stats={symbol,cutoffs:0,admitted:0,blocked:{},sameDayChecks:0,scopeChecks:0,levelChecks:0,rayChecks:0,setupChecks:0,phases:{},countertrendLocalStates:0,rangeWithLocalTrend:0,rangeAudit:{oldRegimes:{},widthPass:0,slopePass:0,spreadPass:0,compressionPass:0,compressionWithEstablishedStructure:0,boundedCandidates:0,localTrendInCandidate:0,localPosition:{},candidateExamples:[],funnel:{recentPivotsBothSides:0,confirmedBothSides:0,disjoint:0,twoPerSide:0,alternate:0,inside:0},recentPivotHistogram:{},alternative:{policy:'B2D symmetric maximal half ATR windows; research only',greedyCandidates:0,greedyValid:0,valid:0,blocked:{},funnel:{recentPivotsBothSides:0,confirmedBothSides:0,disjoint:0,twoPerSide:0,alternate:0,inside:0},examples:[]},channels:{policy:'existing B2I fixture geometry; diagnostic only',valid:0,blocked:{},states:{},horizontalAny:0,horizontalUnambiguous:0,rangeZoneAgreement:0,rangeZoneConflict:0,examples:[]},mirror:{valid:0,blocked:{},both:0,neither:0,originalOnly:0,mirroredOnly:0,boundaryMismatch:0,examples:[]},reviewCases:[],reviewKey:[]},localCandidates:{LONG:0,SHORT:0,WITH_DAILY:0,AGAINST_DAILY:0,UNKNOWN:0},freshLocalCandidates:{LONG:0,SHORT:0,WITH_DAILY:0,AGAINST_DAILY:0,UNKNOWN:0},levelCoverage:{},rayCoverage:{},samples:[]};
 let prior=null,priorRange=null;
 const evaluatedSetupIds=new Set();
 stats.timeAudit=timeAudit();
 stats.inversionAudit=inversionAudit();
 stats.lossPaths=[];
 stats.coreCases=[];
 stats.fiveMinuteAudit={};
 stats.fiveMinuteByPhase={};
 stats.outcomeAudit={policy:OUTCOME_POLICY,duplicatesSkipped:0,all:{},byDaily:{},byType:{},bySide:{},byPhase:{},examples:[]};
 stats.scenarioAudit={states:{},currentWithDaily:0,currentAgainstDaily:0,opposingCurrentSnapshots:0,archiveDraftEligible:0,archiveDraftRejected:0};
 stats.hierarchyAudit={globalStates:{},phaseByGlobal:{},dailyChanges:[],same4hChecks:0,frozenBoundaryChecks:0,localOutsideActiveRange:0,localReentriesWithout4hExit:0};
 const bump=(o,k)=>o[k]=(o[k]||0)+1;
 for(let t=start;t<end;t+=cadence){
  const at=t+1000;stats.cutoffs++;results={};
  const input=datasets(rows,symbol,at);
  const m=B1MtfEngine.assemble(input,at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
  const h=read(m);
  if(h.status!=='VALID'){bump(stats.blocked,h.reason);closeEpisode('DATA_NOT_ADMITTED',at);priorRange=null;continue;}
  stats.admitted++;assert.equal(h.direction,null);assert.equal(h.decision_authority,'NONE');assert.equal(h.analysis_as_of_ms,at);stats.scopeChecks++;
  const day=h.frames['1d'].closedAt;
  if(prior&&prior.day===day){assert.equal(h.globalTrend,prior.global);stats.sameDayChecks++;}
  const audit=stats.hierarchyAudit;
  bump(audit.globalStates,h.globalTrend);bump(audit.phaseByGlobal,h.globalTrend+'|'+h.phase4h);
  if(prior&&prior.global!==h.globalTrend){
   assert.ok(day>prior.day,'daily trend cannot change intraday');
   const e=results['D'].b2c.events.find(x=>x.event_id===h.globalEvidence);
   assert.ok(e&&e.transition===true&&e.available_at_ms<=at&&e.breaking_candle_close_time_ms>prior.day,'daily change requires fresh closed daily transition');
   if(prior.global!=='UNESTABLISHED')assert.ok(e.event_type.endsWith('_CHOCH'),'established daily trend change requires CHOCH');
   audit.dailyChanges.push({at,from:prior.global,to:h.globalTrend,event:e.event_type,evidenceAt:e.available_at_ms});
  }
  prior={day,global:h.globalTrend};bump(stats.phases,h.phase4h);
  const local=h.frames['15m'].structure;
  const a=stats.rangeAudit,reg=results['240'].regime,p=MARKET_REGIME_POLICY,features=reg?.features;
  bump(a.oldRegimes,reg?.regime??'UNAVAILABLE');
  if(features){const w=features.range_width_atr<=p.range_max_width_atr,s=Math.abs(features.ema50_slope_atr)<=p.range_max_ema50_slope_atr,g=Math.abs(features.mid_slow_spread_atr)<=p.range_max_mid_slow_spread_atr;a.widthPass+=+w;a.slopePass+=+s;a.spreadPass+=+g;a.compressionPass+=+(w&&s&&g);a.compressionWithEstablishedStructure+=+(w&&s&&g&&['UP','DOWN'].includes(h.frames['4h'].structure));}
  const funnel=contactFunnel(m,results['240'],p.range_lookback);
  for(const key of Object.keys(a.funnel))a.funnel[key]+=+funnel[key];
  bump(a.recentPivotHistogram,funnel.recentPivots);
  assert.equal(Boolean(h.range4h),funnel.inside,'range audit must reproduce production context');
  const greedy=volatilityZoneComparison(m,results['240'],h.price,false);
  a.alternative.greedyValid+=+(greedy.status==='VALID');a.alternative.greedyCandidates+=+Boolean(greedy.candidate);
  const alt=volatilityZoneComparison(m,results['240'],h.price);
  assert.deepEqual(h.rangeCandidate4h,alt.candidate??null,'integrated candidate must match validated research geometry');
  const active=h.rangeContext4h.active;if(active){assert.ok(active.observedFrom<=at&&active.checkedAt===at&&active.decision_authority==='NONE');assert.ok(h.frames['4h'].close>=active.support.lower&&h.frames['4h'].close<=active.resistance.upper);}
  bump(a.contextLifecycle??={},h.rangeContext4h.reason);
  const closed4h=h.frames['4h'].closedAt;
  if(priorRange){
   if(priorRange.closed4h===closed4h){
    audit.same4hChecks++;
    if(priorRange.active){assert.ok(active,'15m cannot terminate an active 4h range');assert.equal(active.observedFrom,priorRange.active.observedFrom);}
    if(['CLOSE_ABOVE','CLOSE_BELOW'].includes(priorRange.reason))assert.equal(active,null,'no reentry on same closed 4h breakout candle');
   }
   if(active&&priorRange.active){
    assert.deepEqual(active.support,priorRange.active.support);assert.deepEqual(active.resistance,priorRange.active.resistance);assert.equal(active.observedFrom,priorRange.active.observedFrom);audit.frozenBoundaryChecks++;
    if(['ABOVE','BELOW'].includes(priorRange.active.relation15m)&&!['ABOVE','BELOW'].includes(active.relation15m)&&priorRange.closed4h===closed4h)audit.localReentriesWithout4hExit++;
   }
  }
  if(active&&['ABOVE','BELOW'].includes(active.relation15m))audit.localOutsideActiveRange++;
  priorRange={closed4h,active,reason:h.rangeContext4h.reason};
  if(alt.status==='VALID'){a.alternative.valid++;for(const key of Object.keys(a.alternative.funnel))a.alternative.funnel[key]+=+alt.funnel[key];if(alt.candidate&&a.alternative.examples.length<5)a.alternative.examples.push({at,span:alt.span,candidate:alt.candidate});}
  else bump(a.alternative.blocked,alt.status);
  const mirror=mirroredRangeCheck(input,m,results['240'],h.price,symbol),ms=a.mirror;
  if(alt.status==='VALID'&&mirror.status==='VALID'){
   ms.valid++;
   const x=alt.candidate,y=mirror.candidate;
   const kind=x&&y?'both':x?'originalOnly':y?'mirroredOnly':'neither';ms[kind]++;
   if(x&&y){const tol=1e-6;ms.boundaryMismatch+=+(Math.abs(x.support.lower-(mirror.K-y.resistance.upper))>tol||Math.abs(x.resistance.upper-(mirror.K-y.support.lower))>tol);}
   if((kind==='originalOnly'||kind==='mirroredOnly')&&ms.examples.length<8)ms.examples.push({at,kind,original:x?{lower:x.support.lower,upper:x.resistance.upper}:null,reflected:y?{lower:mirror.K-y.resistance.upper,upper:mirror.K-y.support.lower}:null});
  }else bump(ms.blocked,mirror.reason??mirror.status);
  updateEpisode(alt.candidate??null,at,h);
  const ch=existingChannelComparison(m,results['240'],h.price),cs=a.channels;
  if(ch.status==='VALID'){
   cs.valid++;bump(cs.states,ch.state);cs.horizontalAny+=+(ch.ranges.length>0);cs.horizontalUnambiguous+=+(ch.state==='RANGE_CHANNEL');
   if(alt.candidate){cs.rangeZoneAgreement+=+(ch.state==='RANGE_CHANNEL');cs.rangeZoneConflict+=+(['RISING_CHANNEL','FALLING_CHANNEL','AMBIGUOUS'].includes(ch.state));}
   if(ch.ranges.length&&cs.examples.length<5)cs.examples.push({at,state:ch.state,ranges:ch.ranges});
  }else bump(cs.blocked,ch.reason);
  // Calendar sampling fixed before replay; no choice based on algorithm outputs.
  // Reviewers should receive only reviewCases, never reviewKey until labels are frozen.
  const dayUtc=new Date(t).getUTCDate();
  if(new Date(t).getUTCHours()===12&&(dayUtc===5||dayUtc===20)){
   const id=symbol+'-'+new Date(t).toISOString().slice(0,10),bars=m.timeframes['4h'].analysis_candles.slice(-36);
   a.reviewCases.push({id,cutoff:at,tf:'4h',ohlc:bars.map(b=>[b.open_time_ms,b.open,b.high,b.low,b.close])});
   a.reviewKey.push({id,global:h.globalTrend,phase:h.phase4h,structure:h.frames['4h'].structure,regime:h.frames['4h'].regime,range:h.range4h?{support:h.range4h.support,resistance:h.range4h.resistance}:null,alternativeRange:alt.candidate??null,channelState:ch.state??ch.reason,channelRanges:ch.ranges??[],compression:features?{width:features.range_width_atr,slope:features.ema50_slope_atr,spread:features.mid_slow_spread_atr}:null,funnel});
  }
  if(h.range4h){const z=h.range4h;a.boundedCandidates++;a.localTrendInCandidate+=+['UP','DOWN'].includes(local);bump(a.localPosition,z.relation15m);assert.ok(z.contacts.length>=4&&z.observedFrom===at&&z.contacts.every((x,i)=>x.availableAt<=at&&(!i||x.side!==z.contacts[i-1].side)));assert.ok(m.timeframes['4h'].analysis_candles.filter(c=>c.open_time_ms>=z.firstContactAt).every(c=>c.close>=z.support.lower&&c.close<=z.resistance.upper));if(a.candidateExamples.length<5)a.candidateExamples.push({at,global:h.globalTrend,local,range:z,price:h.price,oldRegime:reg.regime});}
  if(['UP','DOWN'].includes(local)&&['UP','DOWN'].includes(h.globalTrend)&&local!==h.globalTrend)stats.countertrendLocalStates++;
  if(h.phase4h==='RANGE'&&['UP','DOWN'].includes(local))stats.rangeWithLocalTrend++;
  for(const tf of TFS){
   const v=h.frames[tf],f=results[FILE[tf]],bar=m.timeframes[tf].analysis_candles.at(-1);
   assert.equal(v.structure,f.b2c.structure_state);assert.equal(v.close,bar.close);
   if(v.nearestSupport||v.nearestResistance)bump(stats.levelCoverage,tf);
   if(v.rays.length)bump(stats.rayCoverage,tf);
   for(const z of [v.nearestSupport,v.nearestResistance].filter(Boolean)){
    const src=f.projection.zones.find(x=>x.id===z.id);
    assert.ok(src&&src.role===z.role&&src.lower_bound===z.lower&&src.upper_bound===z.upper&&src.visible_from_ms===at);
    assert.equal(z.relation,h.price<z.lower?'BELOW':h.price>z.upper?'ABOVE':'INSIDE');stats.levelChecks++;
   }
   for(const ray of v.rays){const src=f.trendlines.current_lines.find(x=>x.line_id===ray.id);assert.ok(src&&src.available_at_ms<=at);assert.equal(ray.priceAtParentBar,src.anchor_price_2+src.slope_per_bar*(bar.open_time_ms-src.anchor_source_times_ms[1])/STEP[tf]);stats.rayChecks++;}
  }
  const expected=results['15'].setups?.setup_candidates??[];
  assert.equal(h.localCandidates.length,expected.length,'no direction-based omission');
  assert.equal(h.scenarioSummary.decision_authority,'NONE');
  const current=h.localCandidates.filter(c=>c.context.evidenceState==='CURRENT_CONFIRMATION');
  assert.equal(h.scenarioSummary.currentConfirmed,current.length);
  assert.equal(h.scenarioSummary.opposingCurrentDirections,new Set(current.map(c=>c.direction)).size>1);
  stats.scenarioAudit.opposingCurrentSnapshots+=+h.scenarioSummary.opposingCurrentDirections;
  for(const c of h.localCandidates){const original=expected.find(x=>x.setup_id===c.setup_id);assert.ok(original);for(const key of Object.keys(original))assert.deepEqual(c[key],original[key],'original B7 evidence preserved');
   assert.equal(c.context.decision_authority,'NONE');assert.equal(c.context.observedAt,at);assert.equal(c.context.referenceAt,h.frames['15m'].closedAt);assert.equal(c.context.referencePrice,h.price);
   // Archive is Bybit, while manual UI transfer is deliberately OKX-only.
   assert.equal(buildScenarioRiskDraft(h,c.setup_id,symbol),null,'archive provider must not become a live OKX draft');
   // Exercise the transfer contract with a synthetic OKX scope only; original
   // historical evidence remains unchanged and is never an execution signal.
   const diagnostic={...h,scope:JSON.stringify(['okx-v5-rest','okx','linear_perpetual',symbol.replace('USDT','/USDT')])};
   const draft=buildScenarioRiskDraft(diagnostic,c.setup_id,symbol);
   assert.equal(Boolean(draft),c.context.evidenceState==='CURRENT_CONFIRMATION');
   if(draft){assert.equal(draft.side,c.direction);assert.equal(draft.referencePrice,h.price);assert.equal(draft.invalidation,c.invalidation_level);assert.equal(draft.orderAuthority,false);assert.equal(draft.target,undefined);stats.scenarioAudit.archiveDraftEligible++;}else stats.scenarioAudit.archiveDraftRejected++;
   if(c.context.evidenceState==='CURRENT_CONFIRMATION'){
    const audit=stats.outcomeAudit;
    if(evaluatedSetupIds.has(c.setup_id))audit.duplicatesSkipped++;
    else{
     evaluatedSetupIds.add(c.setup_id);
     // Future OHLC is isolated from the analytical coordinator and used only
     // after the immutable observation has been obtained.
     const pre=coreCaseAudit?caseContext(h,results,m,symbol,at,c):null;
     const o=outcome(rows['15m'],at,c);
     if(coreCaseAudit&&o.status==='EVALUATED')stats.coreCases.push(caseOutcome(rows,symbol,c,at,o,pre));
     recordOutcome(audit.all,o);
     if(fiveRows&&o.status==='EVALUATED'){
      const paired=compareFiveMinute(fiveRows[symbol],rows['15m'],c.direction,o);
      recordFiveMinute(stats.fiveMinuteAudit,paired,o);
      recordFiveMinute(stats.fiveMinuteByPhase[h.phase4h]??={},paired,o);
     }
     recordInversion(stats.inversionAudit,rows['15m'],at,c,o,c.context.relativeToDaily);
     recordTime(stats.timeAudit,rows['15m'],at,c,o);
     if(o.status==='EVALUATED'&&o.netR<=0){
      const e={id:c.setup_id,at,side:c.direction,stop:c.invalidation_level,type:c.setup_type,daily:c.context.relativeToDaily,phase:h.phase4h};
      const d=c.direction==='LONG'?1:-1,dist=d*(o.entry-o.stop),window=rows['15m'].slice(upper(rows['15m'],o.entryAt),upper(rows['15m'],o.entryAt)+48);
      const exitBar=window.find(b=>b.closeTs===o.exitAt);assert.ok(exitBar&&dist>0);
      const rawExit=o.kind==='TARGET'?o.target:o.kind==='STOP'?o.stop:o.kind==='STOP_GAP'?exitBar.open:exitBar.close;
      const grossR=d*(rawExit-o.entry)/dist,stopped=describeStoppedPath(rows['15m'],e,o);
      const kind=stopped?stopped.state:grossR>0?'GROSS_GAIN_ERASED_BY_COSTS':o.kind==='TIMEOUT'?'TIMEOUT_NONPOSITIVE_GROSS':'OTHER_NONPOSITIVE';
      stats.lossPaths.push({id:c.setup_id,at,side:c.direction,type:c.setup_type,daily:e.daily,phase:e.phase,exit:o.kind,kind,grossR,netR:o.netR,entry:o.entry,stop:o.stop,target:o.target,entryAt:o.entryAt,exitAt:o.exitAt,endR:d*(window.at(-1).close-o.entry)/dist,stopped,reverseNetR:outcome(rows['15m'],at,c,'C_REVERSE_EQUAL_RISK').netR??null});
     }
     for(const [key,group] of [['byDaily',c.context.relativeToDaily],['byType',c.setup_type],['bySide',c.direction],['byPhase',h.phase4h]])recordOutcome(audit[key][group]??={},o);
     if(audit.examples.length<3)audit.examples.push({setupId:c.setup_id,availableAt:c.available_at_ms,cutoff:at,side:c.direction,relativeToDaily:c.context.relativeToDaily,...o});
    }
   }
   bump(stats.scenarioAudit.states,c.context.evidenceState);
   if(c.context.evidenceState==='CURRENT_CONFIRMATION'){assert.equal(c.status,'CONFIRMED');assert.ok(c.fresh);assert.ok(c.direction==='LONG'?h.price>c.invalidation_level:h.price<c.invalidation_level);stats.scenarioAudit.currentWithDaily+=+(c.context.relativeToDaily==='WITH');stats.scenarioAudit.currentAgainstDaily+=+(c.context.relativeToDaily==='AGAINST');}
   assert.ok(expected.some(x=>x.setup_id===c.setup_id&&x.direction===c.direction&&x.status===c.status));assert.ok(c.available_at_ms<=at);stats.setupChecks++;bump(stats.localCandidates,c.direction);bump(stats.localCandidates,c.relativeToDaily);if(c.fresh){bump(stats.freshLocalCandidates,c.direction);bump(stats.freshLocalCandidates,c.relativeToDaily);}}
  if(stats.samples.length<8&&(h.phase4h==='RANGE'||(local!==h.globalTrend&&['UP','DOWN'].includes(local))))stats.samples.push({at,global:h.globalTrend,phase:h.phase4h,price:h.price,frames:Object.fromEntries(TFS.map(tf=>[tf,{structure:h.frames[tf].structure,regime:h.frames[tf].regime,support:h.frames[tf].nearestSupport,resistance:h.frames[tf].nearestResistance}])),localCandidates:h.localCandidates.map(c=>({id:c.setup_id,direction:c.direction,relation:c.relativeToDaily,fresh:c.fresh}))});
 }
 assert.ok(stats.admitted>0&&stats.levelChecks>0&&stats.sameDayChecks>0,'vacuous study');
 closeEpisode('END_OF_PERIOD',end);
 stats.rangeAudit.visualReview=stats.rangeAudit.reviewKey.filter(x=>Object.hasOwn(visualReview,x.id)).map(x=>({id:x.id,label:visualReview[x.id],original:Boolean(x.range),alternative:Boolean(x.alternativeRange),channel:x.channelState}));
 stats.rangeAudit.frozenEpisodes={count:episodes.length,bothLocalDirections:episodes.filter(x=>x.localUp>0&&x.localDown>0).length,globalChanges:episodes.filter(x=>x.globalChanged).length,endReasons:episodes.reduce((a,x)=>(bump(a,x.endReason),a),{}),episodes};
 return stats;
}
const dir=process.argv[2];if(!dir)throw Error('verified archive required');
const allRows=Object.fromEntries(['BTCUSDT','ETHUSDT'].map(s=>[s,Object.fromEntries(TFS.map(tf=>[tf,load(dir,s,tf)]))]));
const fiveRows=process.argv.includes('--five-minute')?Object.fromEntries(['BTCUSDT','ETHUSDT'].map(s=>[s,loadFiveMinute(path.join(dir,s+'_5.csv'))])):null;
if(fiveRows)fiveMinuteFixtures();
const periods=[{name:'2024 Q1',start:Date.UTC(2024,0,1),end:Date.UTC(2024,3,1),role:'DEVELOPMENT'},{name:'2024 Q2',start:Date.UTC(2024,3,1),end:Date.UTC(2024,6,1),role:'PREDECLARED_TEMPORAL_CHECK'},{name:'2024 Q3',start:Date.UTC(2024,6,1),end:Date.UTC(2024,9,1),role:'UNSEEN_TEMPORAL_CHECK'},{name:'2024 Q4',start:Date.UTC(2024,9,1),end:Date.UTC(2025,0,1),role:'UNSEEN_TEMPORAL_CHECK'},{name:'2025 Jan 10–12',start:Date.UTC(2025,0,10),end:Date.UTC(2025,0,12),cadence:STEP['15m'],role:'FIXED_INTRADAY_CHECK'},{name:'2025 Jul 10–12',start:Date.UTC(2025,6,10),end:Date.UTC(2025,6,12),cadence:STEP['15m'],role:'FIXED_INTRADAY_CHECK'}];
// V24: exact V14 cases only. Separate output file so per-event evidence is retained.
if(coreCaseAudit){
 assert.ok(fiveRows,'V24 requires pinned native 5m');
 const cells=[];
 for(const p of periods)for(const [symbol,rows] of Object.entries(allRows)){
  assert.ok(TFS.every(tf=>upper(rows[tf],p.start+500)>=N&&rows[tf].at(-1)?.closeTs>=p.end),'coverage');
  const r=study(rows,symbol,p.start,p.end,p.cadence??STEP['4h']);
  assert.equal(r.coreCases.length,r.outcomeAudit.all.evaluated);
  cells.push(...r.coreCases.map(x=>({period:p.name,...x})));
 }
 assert.equal(cells.length,372,'fixed V14 cohort');
 assert.equal(cells.filter(x=>x.baseline.netR>0).length,100,'fixed V14 positive count');
 assert.equal(cells.filter(x=>x.stopped?.state==='ORIGINAL_TARGET_AFTER_STOP').length,91,'fixed late target count');
 assert.ok(cells.every(x=>x.path.paired.status==='MATCHED'),'native 5m parent reconciliation');
 fs.writeFileSync('f-core-case-audit.jsonl',cells.map(x=>JSON.stringify(x)).join('\n')+'\n');
 console.log('F_CORE_CASE_AUDIT '+JSON.stringify({protocol:'F_CORE_CASE_V24',source:'BYBIT_ARCHIVE',authority:'NONE',n:cells.length,groups:coreCaseSummary(cells)}));
 process.exit(0);
}
// V26: paired diagnostics only. Freeze each R1 or legacy observation, entry
// latency and 12h horizon. ATR and stop are from the decision-time snapshot.
const decomposeV26=process.argv.includes('--b7-v2-decomposition');
function riskDecomposition(bars,at,c,base,atr,reference,paired){
 if(base.status!=='EVALUATED')return {status:base.status};
 const d=c.direction==='LONG'?1:-1,first=upper(bars,base.entryAt),window=bars.slice(first,first+48);
 assert.equal(window.length,48);assert.ok(window.every((b,i)=>b.ts===base.entryAt+i*STEP['15m']&&b.closeTs===b.ts+STEP['15m']));
 const label={directionClosePct:Object.fromEntries([1,4,16,24,48].map(n=>[n,100*d*(window[n-1].close-base.entry)/base.entry])),
  mfePct:100*Math.max(0,...window.map(b=>d===1?b.high-base.entry:base.entry-b.low))/base.entry,
  maePct:100*Math.max(0,...window.map(b=>d===1?base.entry-b.low:b.high-base.entry))/base.entry,
  postStop:describeStoppedPath(bars,{id:c.setup_id??null,at,side:c.direction,type:c.setup_type,stop:c.invalidation_level},base)?.state??null,
  atr:Number.isFinite(atr)&&atr>0?atr:null,reference,referenceStopATR:Number.isFinite(atr)&&atr>0?d*(reference-base.stop)/atr:null};
 const variants={original:base};
 const eligible=Number.isFinite(atr)&&atr>0&&Number.isFinite(reference)&&reference>0;
 for(const [name,stop,fixed] of [
  ['atr1_5_ref_2R',reference-d*1.5*atr,null],
  ['structural_plus_0_5ATR_2R',base.stop-d*.5*atr,null],
  ['structural_plus_0_5ATR_fixedTP',base.stop-d*.5*atr,base.target]
 ]){
  if(!eligible||!Number.isFinite(stop)||stop<=0||d*(reference-stop)<=0){variants[name]={status:'UNAVAILABLE_REFERENCE_RISK'};continue;}
  const o=outcome(bars,at,{...c,invalidation_level:stop},'A_ORIGINAL',48,OUTCOME_POLICY.fundingReserveBps,fixed);
  if(o.status==='EVALUATED'){assert.equal(o.entryAt,base.entryAt);assert.equal(o.entry,base.entry);}
  variants[name]=o;
 }
 return {status:'EVALUATED',label,variants,timing5m:paired??null};
}
function recordDecomposition(bucket,x){
 bucket.events=(bucket.events??0)+1;
 bucket.statuses??={};bucket.statuses[x.status]=(bucket.statuses[x.status]??0)+1;
 if(x.status!=='EVALUATED')return;
 bucket.n=(bucket.n??0)+1;bucket.direction??={};bucket.path??={};bucket.mfeSumPct=(bucket.mfeSumPct??0)+x.label.mfePct;bucket.maeSumPct=(bucket.maeSumPct??0)+x.label.maePct;
 for(const [n,p] of Object.entries(x.label.directionClosePct)){const a=bucket.direction[n]??={positive:0,negative:0,flat:0,sumPct:0};a[p>0?'positive':p<0?'negative':'flat']++;a.sumPct+=p;}
 const path=x.label.postStop??'NO_STOP';bucket.path[path]=(bucket.path[path]??0)+1;
 bucket.models??={};for(const [k,o] of Object.entries(x.variants)){
  const a=bucket.models[k]??={all:{},pairedOriginal:{},pairedVariant:{},pairedN:0,deltaSumR:0};
  recordOutcome(a.all,o);
  if(o.status==='EVALUATED'){a.pairedN++;a.deltaSumR+=o.netR-x.variants.original.netR;recordOutcome(a.pairedOriginal,x.variants.original);recordOutcome(a.pairedVariant,o);}
 }
 if(x.timing5m)recordFiveMinute(bucket.timing5m??={},x.timing5m,x.variants.original);
}
function decompositionFixtures(){
 const at=1000,step=STEP['15m'],bars=Array.from({length:49},(_,i)=>({ts:i*step,closeTs:(i+1)*step,open:100,high:101,low:99,close:100}));
 bars[1]={...bars[1],low:94,high:101,close:100};
 bars[2]={...bars[2],high:111,close:110};
 const c={direction:'LONG',invalidation_level:95,setup_type:'FIXTURE'};
 const original=outcome(bars,at,c);assert.equal(original.kind,'STOP');
 const x=riskDecomposition(bars,at,c,original,4,100,null);
 assert.equal(x.label.postStop,'ORIGINAL_TARGET_AFTER_STOP');
 const a=x.variants.structural_plus_0_5ATR_fixedTP,b=x.variants.structural_plus_0_5ATR_2R;
 assert.equal(a.stop,93);assert.equal(a.target,110);assert.equal(a.kind,'TARGET');
 assert.equal(b.target,114);assert.equal(b.kind,'TIMEOUT');
 const short=bars.map(q=>({...q,open:200-q.open,high:200-q.low,low:200-q.high,close:200-q.close}));
 const cs={direction:'SHORT',invalidation_level:105,setup_type:'FIXTURE'},os=outcome(short,at,cs),xs=riskDecomposition(short,at,cs,os,4,100,null);
 assert.equal(xs.variants.structural_plus_0_5ATR_fixedTP.stop,107);assert.equal(xs.variants.structural_plus_0_5ATR_fixedTP.target,90);assert.equal(xs.variants.structural_plus_0_5ATR_fixedTP.kind,'TARGET');
 const missing=riskDecomposition(bars,at,c,original,null,100,null);assert.equal(missing.variants.atr1_5_ref_2R.status,'UNAVAILABLE_REFERENCE_RISK');
 const stats={};recordDecomposition(stats,x);recordDecomposition(stats,missing);assert.equal(stats.n,2);assert.equal(stats.models.structural_plus_0_5ATR_fixedTP.pairedN,1);
 console.log('PASS V26 frozen cohort, stop-buffer fixed and reset targets, mirror and missing ATR fixtures');
}
// R2 preregistered comparison: identical causal 15m input and frozen V25 outcome.
if(process.argv.includes('--b7-small-core-replay')||process.argv.includes('--b7-r3-replay')){
 const variant=process.argv.includes('--b7-r3-replay')?'R3':'R2',flexOnly=process.argv.includes('--r3-flex-only');
 const suffix=variant==='R2'?'r2':flexOnly?'r3-flex':'r3';
 const label=variant==='R2'?'F_B7_R2':flexOnly?'F_B7_R3_FLEX':'F_B7_R3';
 const reportCell=c=>variant==='R2'?c:Object.fromEntries(Object.entries(c).map(([k,v])=>[k.replace(/^r2/,'r3'),v]));
 const windows=[
  {name:'2025 Feb 3–10 UTC',start:Date.UTC(2025,1,3),end:Date.UTC(2025,1,10),role:'DEVELOPMENT_REPEAT'},
  {name:'2025 Aug 4–11 UTC',start:Date.UTC(2025,7,4),end:Date.UTC(2025,7,11),role:'DEVELOPMENT_REPEAT'},
  {name:'2025 Apr 7–14 UTC',start:Date.UTC(2025,3,7),end:Date.UTC(2025,3,14),role:'PREDECLARED_NEW_DENSE_WEEK'},
  {name:'2025 Sep 8–15 UTC',start:Date.UTC(2025,8,8),end:Date.UTC(2025,8,15),role:'PREDECLARED_NEW_DENSE_WEEK'}
 ];
 const cells=[],cases=[],bump=(o,k)=>o[k]=(o[k]??0)+1;
 for(const w of windows)for(const [symbol,rows] of Object.entries(allRows)){
  assert.ok(TFS.every(tf=>upper(rows[tf],w.start+500)>=N&&rows[tf].at(-1)?.closeTs>=w.end+(tf==='15m'?49*STEP['15m']:0)),'coverage '+w.name+' '+symbol);
  const r1=createContextHypothesisEngine(),r2=variant==='R2'?createB7SmallCore():createB7SmallCoreR3({expandedFamilies:!flexOnly}),seenLegacy=new Set(),seenReady=new Set(),selectedIds=new Set(),bornIds=new Set(),terminalIds=new Set();let res={},scope=null,busyUntil=0;
  const read=createFourFrameReading(d=>{const x=createReplayCoordinator().analyze(d);res[d.interval]=x;return x;},undefined,MARKET_REGIME_POLICY,null,r2);
  const stats={period:w.name,role:w.role,symbol,cutoffs:0,valid:0,blocked:{},legacy:{},r1:{},r2:{},r2AllReady:{},r2NonOverlap:{},r2ByFamily:{},allReadyByFamily:{},assessments:{},assessmentReasons:{},born:{},terminalReasons:{},peakActive:0,overlapSkips:0};
  const emit=(kind,h,extra={})=>cases.push({period:w.name,role:w.role,symbol,kind,hypothesis:h,...extra});
  function terminal(h){assert.ok(!terminalIds.has(h.id),'duplicate terminal');terminalIds.add(h.id);bump(stats.terminalReasons,h.trace.at(-1)?.reason??'UNKNOWN');emit('TERMINAL',h);}
  for(let t=w.start;t<w.end;t+=STEP['15m']){
   const at=t+1000;stats.cutoffs++;res={};
   const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N}),h=read(m);
   if(h.status!=='VALID'){
    bump(stats.blocked,h.reason);r1.observe({scope:symbol,at,status:'BLOCKED'});
    if(scope)for(const x of r2.block(scope,'MTF_'+h.reason,at).ended)terminal(x);
    continue;
   }
   stats.valid++;scope=h.scope;assert.equal(h.decision_authority,'NONE');
   const r=res['15'],bar=m.timeframes['15m'].analysis_candles.at(-1);
   for(const c of h.localCandidates.filter(x=>x.context.evidenceState==='CURRENT_CONFIRMATION')){
    if(seenLegacy.has(c.setup_id))continue;seenLegacy.add(c.setup_id);recordOutcome(stats.legacy,outcome(rows['15m'],at,c));
   }
   const old=r1.observe({scope:symbol,at,status:'VALID',bar,views:h.frames,global:h.globalTrend,phase:h.phase4h,range:h.rangeContext4h?.active??h.range4h??null,events:r.b2c.events,candleFeatures:r.setups?.latest_candle_features,atr:r.regime?.features?.atr,impulse:r.impulse?.event,avwap:r.anchoredVwap?.anchors??[]});
   for(const x of old.triggered)recordOutcome(stats.r1,outcome(rows['15m'],at,{direction:x.side,invalidation_level:x.stop}));
   const x=h.smallCore;assert.ok(x,'actual browser adapter output');assert.equal(x.decision_authority,'NONE');assert.equal(x.decision,'WAIT');
   bump(stats.assessments,x.assessment);bump(stats.assessmentReasons,x.reason);
   stats.peakActive=Math.max(stats.peakActive,x.active.length);assert.ok(x.active.length<=(variant==='R2'||flexOnly?4:8));
   for(const q of x.born){assert.ok(!bornIds.has(q.id));bornIds.add(q.id);bump(stats.born,q.family);emit('BORN',q);}
   for(const q of x.ended)terminal(q);
   for(const q of x.active){
    assert.ok(q.trace.every(e=>e.at===null||e.at<=h.analysis_as_of_ms));assert.ok(q.evidence.every(e=>e.available_at<=h.analysis_as_of_ms));
    if(q.status!=='READY'||seenReady.has(q.id))continue;
    seenReady.add(q.id);const o=outcome(rows['15m'],h.analysis_as_of_ms,{direction:q.side,invalidation_level:q.invalidation.price});
    recordOutcome(stats.r2AllReady,o);recordOutcome(stats.allReadyByFamily[q.family]??={},o);emit('FIRST_READY',q,{assessment:x.assessment,outcome:o});
   }
   if(x.newSelection){
    assert.equal(x.assessment,'DOMINANT');const q=x.selected;assert.ok(!selectedIds.has(q.id));selectedIds.add(q.id);
    const o=outcome(rows['15m'],h.analysis_as_of_ms,{direction:q.side,invalidation_level:q.invalidation.price});
    recordOutcome(stats.r2,o);recordOutcome(stats.r2ByFamily[q.family]??={},o);
    let admittedNonOverlap=false;
    if(o.status==='EVALUATED'){if(h.analysis_as_of_ms<busyUntil)stats.overlapSkips++;else{busyUntil=o.exitAt;recordOutcome(stats.r2NonOverlap,o);admittedNonOverlap=true;}}
    emit('FIRST_SELECTION',q,{assessment:x.assessment,outcome:o,admittedNonOverlap});
   }
  }
  const memory=scope?r2.snapshot(scope):null;for(const q of memory?.active??[])emit('ACTIVE_AT_WINDOW_END',q);
  stats.pendingAtEnd=memory?.active.length??0;stats.archiveDropped=memory?.archiveDropped??0;stats.uniqueBorn=bornIds.size;stats.uniqueTerminal=terminalIds.size;stats.uniqueReady=seenReady.size;stats.uniqueSelected=selectedIds.size;
  assert.equal(stats.cutoffs,672);assert.ok(stats.valid>0);assert.equal(stats.valid,Object.values(stats.assessments).reduce((a,b)=>a+b,0));
  assert.equal(stats.uniqueBorn,stats.uniqueTerminal+stats.pendingAtEnd,'lifecycle reconciliation');
  assert.equal(stats.uniqueSelected,stats.r2.events??0);assert.equal(stats.uniqueReady,stats.r2AllReady.events??0);
  cells.push(stats);console.log(label+'_CELL '+JSON.stringify(reportCell(stats)));
 }
 const dev=cells.filter(c=>c.role==='DEVELOPMENT_REPEAT'),sum=(arr,key,metric)=>arr.reduce((n,x)=>n+(x[key][metric]??0),0);
 assert.equal(sum(dev,'legacy','evaluated'),230,'legacy baseline count drift');assert.equal(sum(dev,'legacy','positive'),65,'legacy baseline wins drift');
 assert.equal(sum(dev,'r1','evaluated'),19,'R1 baseline count drift');assert.equal(sum(dev,'r1','positive'),7,'R1 baseline wins drift');
 fs.writeFileSync('f-b7-'+suffix+'-cases.jsonl',cases.map(x=>JSON.stringify(x)).join('\n')+'\n');
 console.log(label+' '+JSON.stringify({protocol:variant==='R2'?'B7_SMALL_CORE_V1_R2_FIXED_REPLAY':'B7_SMALL_CORE_V2_R3_DEVELOPMENT_REPLAY',variant,suffix,authority:'NONE',source:'BYBIT_ARCHIVE',outcomePolicy:OUTCOME_POLICY,limitations:['conditional event study; not portfolio PnL','new dense weeks predeclared, same historical provider; not independent exchange validation','5m timing unchanged/not tested here',variant==='R2'?'R2 readiness rule and competition frozen before seeing outcomes':'R3 development comparison on previously seen periods; no holdout claim; no 5m'],cells:cells.map(reportCell)}));
 process.exit(0);
}
// V25: independent route discovery on previously observed calendar weeks, no promotion.
if(process.argv.includes('--b7-v2-research')){
 const windows=[{name:'2025 Feb 3–10 UTC',start:Date.UTC(2025,1,3),end:Date.UTC(2025,1,10)},{name:'2025 Aug 4–11 UTC',start:Date.UTC(2025,7,4),end:Date.UTC(2025,7,11)}];
 const cells=[],cases=[],decompositionCases=[];
 if(decomposeV26)decompositionFixtures();
 for(const window of windows)for(const [symbol,rows] of Object.entries(allRows)){
  assert.ok(TFS.every(tf=>upper(rows[tf],window.start+500)>=N&&rows[tf].at(-1)?.closeTs>=window.end),'archive coverage');
  const engine=createContextHypothesisEngine(),seen=new Set();let res={};
  const read=createFourFrameReading(dataset=>{const x=createReplayCoordinator().analyze(dataset);res[dataset.interval]=x;return x;},undefined,MARKET_REGIME_POLICY);
  const stats={period:window.name,symbol,cutoffs:0,valid:0,blocked:0,legacy:{},v2:{},byRoute:{},byPattern:{},byRoutePattern:{},byPhase:{},conflicts:0,withoutLegacyConfirmation:0,withoutLegacyConfirmationEvaluated:0,withoutLegacyConfirmationPositive:0,seedCount:0};
  const diagnostic={legacy:{},v2:{},legacyByType:{},v2ByRoute:{},v2ByPattern:{}};
  for(let t=window.start;t<window.end;t+=STEP['15m']){
   const at=t+1000;stats.cutoffs++;res={};
   const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N}),h=read(m);
   if(h.status!=='VALID'){stats.blocked++;engine.observe({scope:symbol,at,status:'BLOCKED'});continue;}
   stats.valid++;
   const r=res['15'],bar=m.timeframes['15m'].analysis_candles.at(-1);
   const legacy=h.localCandidates.filter(x=>x.context.evidenceState==='CURRENT_CONFIRMATION');
   for(const c of legacy){
    if(seen.has(c.setup_id))continue;seen.add(c.setup_id);
    const original=outcome(rows['15m'],at,c);recordOutcome(stats.legacy,original);
    if(decomposeV26){
     const paired=fiveRows&&original.status==='EVALUATED'?compareFiveMinute(fiveRows[symbol],rows['15m'],c.direction,original):null;
     const x=riskDecomposition(rows['15m'],at,c,original,r.regime?.features?.atr,bar.close,paired);
     recordDecomposition(diagnostic.legacy,x);recordDecomposition(diagnostic.legacyByType[c.setup_type]??={},x);
     decompositionCases.push({period:window.name,symbol,source:'LEGACY',id:c.setup_id,type:c.setup_type,side:c.direction,at,diagnostic:x});
    }
   }
   const x=engine.observe({scope:symbol,at,status:'VALID',bar,views:h.frames,global:h.globalTrend,phase:h.phase4h,range:h.rangeContext4h?.active??h.range4h??null,events:r.b2c.events,candleFeatures:r.setups?.latest_candle_features,atr:r.regime?.features?.atr,impulse:r.impulse?.event,avwap:r.anchoredVwap?.anchors??[]});
   stats.seedCount+=x.born.length;stats.conflicts+=+x.conflict;
   for(const hyp of x.triggered){
    const c={direction:hyp.side,invalidation_level:hyp.stop,setup_type:hyp.route};
    const o=outcome(rows['15m'],at,c);
    const noLegacy=!legacy.length;
    recordOutcome(stats.v2,o);recordOutcome(stats.byRoute[hyp.route]??={},o);recordOutcome(stats.byPattern[hyp.formationPattern+'|'+hyp.triggerPattern]??={},o);recordOutcome(stats.byRoutePattern[hyp.route+'|'+hyp.formationPattern+'|'+hyp.triggerPattern]??={},o);recordOutcome(stats.byPhase[h.phase4h]??={},o);
    stats.withoutLegacyConfirmation+=+noLegacy;stats.withoutLegacyConfirmationEvaluated+=+(noLegacy&&o.status==='EVALUATED');stats.withoutLegacyConfirmationPositive+=+(noLegacy&&o.status==='EVALUATED'&&o.netR>0);
    const paired=fiveRows&&o.status==='EVALUATED'?compareFiveMinute(fiveRows[symbol],rows['15m'],hyp.side,o):null;
    cases.push({period:window.name,symbol,hyp,noLegacy,conflict:x.conflict,outcome:o,paired});
    if(decomposeV26){
     const z=riskDecomposition(rows['15m'],at,c,o,r.regime?.features?.atr,bar.close,paired);
     recordDecomposition(diagnostic.v2,z);recordDecomposition(diagnostic.v2ByRoute[hyp.route]??={},z);recordDecomposition(diagnostic.v2ByPattern[hyp.formationPattern+'|'+hyp.triggerPattern]??={},z);
     decompositionCases.push({period:window.name,symbol,source:'V2_R1',id:hyp.id,type:hyp.route,side:hyp.side,at,diagnostic:z});
    }
   }
  }
  stats.lifecycle=engine.summary();assert.ok(stats.valid>0&&stats.cutoffs===672&&stats.seedCount>0);
  if(decomposeV26){assert.equal(diagnostic.legacy.n??0,stats.legacy.evaluated??0);assert.equal(diagnostic.v2.n??0,stats.v2.evaluated??0);stats.decomposition=diagnostic;}
  cells.push(stats);console.log('F_B7_V2_CELL '+JSON.stringify(stats));
 }
 assert.equal(cells.length,4);assert.equal(cells.reduce((n,x)=>n+(x.legacy.evaluated??0),0),230,'V23 baseline drift');
 assert.equal(cells.reduce((n,x)=>n+(x.legacy.positive??0),0),65,'V23 baseline positive drift');
 assert.equal(cases.length,cells.reduce((n,x)=>n+(x.v2.events??0),0));
 fs.writeFileSync('f-b7-v2-cases.jsonl',cases.map(x=>JSON.stringify(x)).join('\n')+'\n');
 const baselineCells=cells.map(({decomposition,...cell})=>cell);
 console.log('F_B7_V2 '+JSON.stringify({protocol:'F_B7_V2_R1_V25',authority:'NONE',source:'BYBIT_ARCHIVE',role:'DEVELOPMENT_PREVIOUSLY_OBSERVED',cells:baselineCells}));
 if(decomposeV26){
  fs.writeFileSync('f-b7-v26-decomposition.jsonl',decompositionCases.map(x=>JSON.stringify(x)).join('\n')+'\n');
  console.log('F_B7_V26 '+JSON.stringify({protocol:'F_B7_V26_PAIRED_RISK_DIAGNOSTIC',authority:'NONE',source:'BYBIT_ARCHIVE',role:'DEVELOPMENT_PREVIOUSLY_OBSERVED',cells:cells.map(x=>({period:x.period,symbol:x.symbol,diagnostic:x.decomposition}))}));
 }
 process.exit(0);
}
// V23: temporal replication of unchanged V22 timing; no tuning or production authority.
if(process.argv.includes('--five-minute-holdout')){
 assert.ok(fiveRows,'holdout requires native 5m archive');
 const holdout=[
  {name:'2025 Feb 3–10 UTC',start:Date.UTC(2025,1,3),end:Date.UTC(2025,1,10)},
  {name:'2025 Aug 4–11 UTC',start:Date.UTC(2025,7,4),end:Date.UTC(2025,7,11)}
 ];
 const cells=[];
 for(const p of holdout)for(const [symbol,rows] of Object.entries(allRows)){
  assert.ok(TFS.every(tf=>upper(rows[tf],p.start+500)>=N&&rows[tf].at(-1)?.closeTs>=p.end),'insufficient parent archive '+symbol+' '+p.name);
  assert.ok(rows['15m'].at(-1).closeTs>=p.end+49*STEP['15m'],'insufficient outcome horizon');
  const r=study(rows,symbol,p.start,p.end,STEP['15m']);
  const cell={period:p.name,symbol,cutoffs:r.cutoffs,admitted:r.admitted,blocked:r.blocked,all:r.outcomeAudit.all,comparison:r.fiveMinuteAudit,byPhase:r.fiveMinuteByPhase};
  console.log('F_5M_HOLDOUT_CELL '+JSON.stringify(cell));
  cells.push(cell);
 }
 console.log('F_5M_HOLDOUT '+JSON.stringify({protocol:'F_5M_V23',cadence:'15m',source:'BYBIT_ARCHIVE',decision_authority:'NONE',cells}));
 assert.equal(cells.length,4);
 assert.ok(cells.every(c=>c.admitted>0&&c.all.evaluated>0&&c.comparison.matched===c.all.evaluated),'non-vacuous full paired coverage required; inspect cell diagnostics');
 process.exit(0);
}
// Run the exact previously reported 155-event cohort first. The compact
// report precedes the large replay, so evidence survives CI log truncation.
stoppedPathFixtures();
const oldDensePeriods=[{name:'2025 Mar 3–10 UTC',start:Date.UTC(2025,2,3),end:Date.UTC(2025,2,10),role:'PREVIOUSLY_EXAMINED'},{name:'2025 Oct 6–13 UTC',start:Date.UTC(2025,9,6),end:Date.UTC(2025,9,13),role:'PREVIOUSLY_EXAMINED'}];
const oldDense=oldDensePeriods.map(p=>({...p,status:'AVAILABLE',results:Object.entries(allRows).map(([s,rows])=>denseWeek(rows,s,p.start,p.end))}));
const oldCells=oldDense.flatMap(p=>p.results.map(r=>({name:p.name,symbol:r.symbol,all:r.all,stops:r.stoppedPaths,time:r.timeAudit,inversion:r.inversionAudit.common})));
const stopCases=oldCells.flatMap(r=>r.stops);
assert.equal(oldCells.reduce((a,r)=>a+r.all.evaluated,0),155,'V17 cohort drift');
assert.equal(oldCells.reduce((a,r)=>a+r.all.positive,0),60,'V17 positive count drift');
assert.equal(stopCases.length,87,'V17 stop count drift');
assert.equal(stopCases.filter(x=>x.state==='ORIGINAL_TARGET_AFTER_STOP').length,40,'V17 recovery drift');
const remaining=stopCases.filter(x=>x.state!=='ORIGINAL_TARGET_AFTER_STOP');
assert.equal(remaining.length,47);
const summarizePaths=cases=>({n:cases.length,states:cases.reduce((a,x)=>(a[x.state]=(a[x.state]??0)+1,a),{}),endingSide:cases.reduce((a,x)=>(a[x.endingSide]=(a[x.endingSide]??0)+1,a),{}),reverse2RReached:cases.filter(x=>x.reverse2RReachedAfterStop).length,reverseEvaluated:cases.filter(x=>x.reverseTradeStatus==='EVALUATED').length,reverseNetPositive:cases.filter(x=>x.reverseTradeNetR>0).length,reverseNetSumR:cases.reduce((a,x)=>a+(x.reverseTradeNetR??0),0),ambiguous:cases.filter(x=>x.ambiguousStop).length});
console.log('F_STOP_PATH_SUMMARY '+JSON.stringify({protocol:'F_STOP_PATH_V20',allStops:summarizePaths(stopCases),remaining:summarizePaths(remaining),byType:Object.fromEntries([...new Set(remaining.map(x=>x.type))].map(t=>[t,summarizePaths(remaining.filter(x=>x.type===t))])),byCell:oldCells.map(r=>({name:r.name,symbol:r.symbol,remaining:summarizePaths(r.stops.filter(x=>x.state!=='ORIGINAL_TARGET_AFTER_STOP')),time:r.time.common}))}));
for(const r of oldCells)for(const x of r.stops)console.log('F_STOP_PATH_CASE '+JSON.stringify({period:r.name,symbol:r.symbol,...x}));
if(process.argv.includes('--stop-path-only'))process.exit(0);
const studies=periods.map(p=>{
 const coverage=Object.entries(allRows).flatMap(([symbol,rows])=>TFS.map(tf=>({symbol,tf,first:rows[tf][0]?.ts,last:rows[tf].at(-1)?.closeTs,hasWarmup:upper(rows[tf],p.start+500)>=N})));
 const complete=coverage.every(x=>x.hasWarmup&&x.last>=p.end);
 return {...p,coverage,status:complete?'AVAILABLE':'INSUFFICIENT_ARCHIVE',results:complete?Object.entries(allRows).map(([s,rows])=>study(rows,s,p.start,p.end,p.cadence??STEP['4h'])):[]};
});
assert.equal(studies[0].status,'AVAILABLE');
if(fiveRows){
 console.log('F_5M_PAIRED '+JSON.stringify({protocol:'F_5M_V22',cells:studies.flatMap(p=>p.results.map(r=>({period:p.name,symbol:r.symbol,all:r.outcomeAudit.all,comparison:r.fiveMinuteAudit})))}));
}
const originalCells=studies.flatMap(p=>p.results.map(r=>({period:p.name,symbol:r.symbol,all:r.outcomeAudit.all,losses:r.lossPaths})));
const originalLosses=originalCells.flatMap(r=>r.losses);
assert.equal(originalCells.reduce((a,r)=>a+(r.all.evaluated??0),0),372,'V14 baseline cohort drift');
assert.equal(originalCells.reduce((a,r)=>a+(r.all.positive??0),0),100,'V14 baseline positive drift');
assert.equal(originalLosses.length,272,'V14 baseline loss cohort drift');
const lossCounts=cases=>{
 const count=fn=>cases.reduce((a,x)=>(a[fn(x)]=(a[fn(x)]??0)+1,a),{});
 return {n:cases.length,exits:count(x=>x.exit),kinds:count(x=>x.kind),grossPositive:cases.filter(x=>x.grossR>0).length,reverseNetPositive:cases.filter(x=>x.reverseNetR>0).length,endingOriginal:cases.filter(x=>x.endR>0).length,stoppedThenOpposite2R:cases.filter(x=>x.stopped?.reverse2RReachedAfterStop).length};
};
console.log('F_V14_LOSS_SUMMARY '+JSON.stringify({protocol:'F_V14_LOSS_V21',all:lossCounts(originalLosses),byType:Object.fromEntries([...new Set(originalLosses.map(x=>x.type))].map(t=>[t,lossCounts(originalLosses.filter(x=>x.type===t))])),bySide:Object.fromEntries(['LONG','SHORT'].map(t=>[t,lossCounts(originalLosses.filter(x=>x.side===t))]))}));
for(const r of originalCells)for(const x of r.losses)console.log('F_V14_LOSS_CASE '+JSON.stringify({period:r.period,symbol:r.symbol,...x}));
const results=studies[0].results;
// Conditional stress test: cases fixed from the completed V10 Q3 4H report.
// Not independent precision/recall evidence. Replay from the original observed
// range start, then every 15m close through the exit and its next 4H boundary.
const exitCases=[
 {symbol:'BTCUSDT',start:1721577601000,end:1721606401000,lower:66225.9,upper:67599.9,expected:'CLOSE_ABOVE'},
 {symbol:'BTCUSDT',start:1721707201000,end:1721764801000,lower:66543,upper:68500,expected:'CLOSE_BELOW'},
 {symbol:'ETHUSDT',start:1720886401000,end:1720915201000,lower:3051.22,upper:3168.92,expected:'CLOSE_ABOVE'},
 {symbol:'ETHUSDT',start:1721721601000,end:1721851201000,lower:3408.01,upper:3563.28,expected:'CLOSE_BELOW'}
];
function stressExit(c){
 const read=createFourFrameReading(dataset=>createReplayCoordinator().analyze(dataset),undefined,MARKET_REGIME_POLICY);
 const stats={...c,samples:0,outsideBeforeExit:0,returnedInsideBeforeExit:0,sameBarHoldChecks:0,exitObservedAt:null};let previous=null;
 for(let at=c.start;at<c.end+STEP['4h'];at+=STEP['15m']){
  const m=B1MtfEngine.assemble(datasets(allRows[c.symbol],c.symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
  const h=read(m);assert.equal(h.status,'VALID',JSON.stringify({case:c.symbol,at,reason:h.reason}));assert.equal(h.decision_authority,'NONE');
  stats.samples++;
  const z=h.rangeContext4h.active;
  if(at<c.end){
   assert.ok(z,'range cannot disappear before known 4H exit');
   assert.equal(z.support.lower,c.lower);assert.equal(z.resistance.upper,c.upper);
   const outside=h.price<c.lower||h.price>c.upper;stats.outsideBeforeExit+=+outside;
   if(previous?.outside&&!outside)stats.returnedInsideBeforeExit++;
   previous={outside};
  }else{
   assert.equal(z,null);assert.equal(h.rangeContext4h.reason,c.expected);
   assert.equal(h.phase4h,c.expected==='CLOSE_ABOVE'?'RANGE_EXIT_UP':'RANGE_EXIT_DOWN');
   if(at===c.end)stats.exitObservedAt=h.rangeContext4h.exitAt;
   else stats.sameBarHoldChecks++;
  }
 }
 assert.equal(stats.exitObservedAt,c.end-1000);return stats;
}
const targetedExits=exitCases.map(stressExit);
// Two calendar weeks fixed before inspecting V14 outcomes. Every 15m close
// is analysed by the same production coordinator and hierarchy. The sparse
// comparison samples the identical observations on 4H boundaries; it is not
// a different model. All event outcomes are evaluated after observation capture.
// Paired ablation, NOT a full historical app-version replay. The unchanged
// B7/Shadow/coordinator blobs were compared to architecture/crypto-analyst-v2.
// ALIGNED is a strict research comparator, never the old production decision.
// Root-cause diagnostic on fixed V15/V16 weeks, NOT a new trading rule.
// Compare all candidates without changing admission or original outcomes.
// Descriptive outcome taxonomy, fixed before examining the 47 paths.
 // No inference of order within the exit candle; recovery uses subsequent bars.
function describeStoppedPath(bars,e,o){
 if(o.status!=='EVALUATED'||!['STOP','STOP_GAP'].includes(o.kind))return null;
 const step=STEP['15m'],d=e.side==='LONG'?1:-1,dist=d*(o.entry-o.stop),start=upper(bars,o.entryAt);
 const w=bars.slice(start,start+48);
 assert.ok(dist>0&&w.length===48&&w.every((b,i)=>b.ts===o.entryAt+i*step&&b.closeTs===b.ts+step));
 const later=w.filter(b=>b.ts>=o.exitAt),favorable=b=>d===1?b.high:b.low,adverse=b=>d===1?b.low:b.high;
 const firstTarget=later.find(b=>d*(favorable(b)-o.target)>=0),firstReturn=later.find(b=>d*(favorable(b)-o.entry)>=0),firstReturnClose=later.find(b=>d*(b.close-o.entry)>0);
 const reverseTarget=o.entry-d*2*dist;
 const firstOpposite=later.find(b=>d*(adverse(b)-reverseTarget)<=0);
 const reverse=outcome(bars,e.at,{direction:e.side,invalidation_level:e.stop},'C_REVERSE_EQUAL_RISK');
 const endR=d*(w.at(-1).close-o.entry)/dist;
 const state=firstTarget?'ORIGINAL_TARGET_AFTER_STOP':firstReturnClose?'RETURNED_CLOSE_PAST_ENTRY':firstReturn?'RETURNED_INTRABAR_ONLY':!later.length?'NO_POST_STOP_BAR':'NO_RETURN_TO_ENTRY';
 // Orthogonal observations, not a directional market-regime classifier.
 return {id:e.id,type:e.type,side:e.side,daily:e.daily,phase:e.phase,observedAt:e.at,entryAt:o.entryAt,stopAt:o.exitAt,entry:o.entry,stop:o.stop,target:o.target,state,ambiguousStop:o.ambiguous,postStopBars:later.length,endR,endingSide:endR>0?'ORIGINAL':endR<0?'OPPOSITE':'AT_ENTRY',reverse2RReachedAfterStop:!!firstOpposite,reverse2RAt:firstOpposite?.closeTs??null,reverseTradeStatus:reverse.status,reverseTradeExit:reverse.kind??null,reverseTradeNetR:reverse.netR??null,recoveryAt:firstReturn?.closeTs??null,recoveryCloseAt:firstReturnClose?.closeTs??null,originalTargetAt:firstTarget?.closeTs??null,postStopMfeR:later.length?Math.max(...later.map(b=>d*(favorable(b)-o.entry)/dist)):null,postStopMaeR:later.length?Math.max(...later.map(b=>-d*(adverse(b)-o.entry)/dist)):null};
}
function stoppedPathFixtures(){
 const s=STEP['15m'],at=1000,e={id:'fixture',side:'LONG',stop:90,at};
 const bars=Array.from({length:49},(_,i)=>({ts:i*s,closeTs:(i+1)*s,open:100,high:101,low:99,close:100}));
 bars[1]={...bars[1],low:89,close:95};
 const o=outcome(bars,at,{direction:'LONG',invalidation_level:90});
 assert.equal(o.kind,'STOP');
 assert.equal(describeStoppedPath(bars,e,o).state,'RETURNED_INTRABAR_ONLY');
 bars[2]={...bars[2],high:121,close:120};
 assert.equal(describeStoppedPath(bars,e,o).state,'ORIGINAL_TARGET_AFTER_STOP');
 const down=bars.map((b,i)=>i>1?{...b,open:85,high:89,low:79,close:82}:b);
 const p=describeStoppedPath(down,e,o);
 assert.equal(p.state,'NO_RETURN_TO_ENTRY');assert.equal(p.reverse2RReachedAfterStop,true);assert.equal(p.endingSide,'OPPOSITE');
 const short={...e,side:'SHORT',stop:110},mirror=down.map(b=>({...b,open:200-b.open,high:200-b.low,low:200-b.high,close:200-b.close}));
 const so=outcome(mirror,at,{direction:'SHORT',invalidation_level:110});
 const sp=describeStoppedPath(mirror,short,so);
 assert.equal(sp.state,p.state);assert.equal(sp.endR,p.endR);assert.equal(sp.reverse2RReachedAfterStop,p.reverse2RReachedAfterStop);
}
function rootDiagnostic(bars,e,o,stats){
 const d=e.side==='LONG'?1:-1,step=STEP['15m'],first=Math.ceil(e.at/step)*step;
 const i=upper(bars,first),w=bars.slice(i,i+48);
 const bump=(obj,k)=>obj[k]=(obj[k]??0)+1;
 const r=stats.rootCause;
 bump(r.sourceType,e.type);
 const type=r.byType[e.type]??={events:0,positiveCloses:{},countCloses:{},sumReturnBps:{},grossPositive:0,netPositive:0,evaluated:0,stopDistance:{},costBurden:{},stoppedThenTarget:0,stoppedThenReference:0,stopExits:0,delay:{},evidence:{}};
 type.events++;
 if(e.correctionCount!==null)bump(type.evidence,'oppositeCandles_'+e.correctionCount);
 if(e.confirmationColor!==null)bump(type.evidence,e.confirmationColor);
 if(e.zoneKnownBefore!==null)bump(type.evidence,e.zoneKnownBefore?'zoneKnownBeforeConfirmation':'zoneNotKnownBeforeConfirmation');
 if(e.protectedKnownBefore!==null)bump(type.evidence,e.protectedKnownBefore?'protectedKnownBeforeConfirmation':'protectedNotKnownBeforeConfirmation');
 if(Number.isFinite(e.breakoutAgeBars))bump(type.evidence,e.breakoutAgeBars<=1?'breakoutAge_0_1':e.breakoutAgeBars<=4?'breakoutAge_2_4':'breakoutAge_5plus');
 if(w.length!==48||w.some((b,j)=>b.ts!==first+j*step||b.closeTs!==b.ts+step)){r.missingWindow++;return;}
 const price=e.reference,entry=w[0].open;
 assert.ok(Number.isFinite(price)&&price>0&&first>=e.at);
 // Directional accuracy from observed reference, independently of stop/target.
 // Reference close itself is not claimed to be an executable entry.
 for(const n of [1,4,16,48]){
  const ret=10000*d*(w[n-1].close-price)/price;
  bump(type.countCloses,n);
  type.positiveCloses[n]=(type.positiveCloses[n]??0)+Number(ret>0);
  type.sumReturnBps[n]=(type.sumReturnBps[n]??0)+ret;
 }
 const move=10000*d*(entry-price)/price;
 bump(type.delay,move>0?'adverseForEntry':move<0?'favorableForEntry':'flat');
 type.delaySumBps=(type.delaySumBps??0)+move;
 if(o.status!=='EVALUATED')return;
 type.evaluated++;
 const dist=d*(entry-e.stop),target=o.target;
 assert.ok(dist>0);
 const atr=e.atr;
 if(Number.isFinite(atr)&&atr>0){const x=dist/atr;bump(type.stopDistance,x<.5?'under0.5ATR':x<1?'0.5to1ATR':x<2?'1to2ATR':'2ATRplus');}
 else bump(type.stopDistance,'UNKNOWN');
 // Reconstruct the baseline exit price from its exit candle and kind.
 const bar=w.find(b=>b.closeTs===o.exitAt);assert.ok(bar);
 const exit=o.kind==='TARGET'?target:o.kind==='STOP'?e.stop:o.kind==='STOP_GAP'?bar.open:bar.close;
 const grossR=d*(exit-entry)/dist;
 type.grossPositive+=Number(grossR>0);type.netPositive+=Number(o.netR>0);
 type.grossSumR=(type.grossSumR??0)+grossR;type.netSumR=(type.netSumR??0)+o.netR;
 const p=OUTCOME_POLICY,slip=p.slippageBps/10000,fee=p.feeBps/10000,op=entry*(1+d*slip),st=e.stop*(1-d*slip),tg=target*(1-d*slip);
 const reserve=Math.max(op,st,tg)*p.fundingReserveBps/10000;
 const risk=d*(op-st)+(op+st)*fee+reserve;
 const burden=(risk-dist)/dist;
 bump(type.costBurden,burden<.1?'under10pctGrossRisk':burden<.25?'10to25pct':burden<.5?'25to50pct':'50pctplus');
 const mfe=Math.max(0,...w.map(b=>d===1?b.high-entry:entry-b.low))/dist;
 const mae=Math.max(0,...w.map(b=>d===1?entry-b.low:b.high-entry))/dist;
 type.sumMFE=(type.sumMFE??0)+mfe;type.sumMAE=(type.sumMAE??0)+mae;
 if(o.kind==='STOP'||o.kind==='STOP_GAP'){
  type.stopExits++;
  const later=w.filter(b=>b.ts>=o.exitAt);
  // Do not infer a recovery within the same ambiguous candle.
  type.stoppedThenTarget+=Number(later.some(b=>d===1?b.high>=target:b.low<=target));
  type.stoppedThenReference+=Number(later.some(b=>d*(b.close-entry)>0));
 }
}
function denseWeek(rows,symbol,start,end){
 let frame15=null;
 const step=STEP['15m'],read=createFourFrameReading(dataset=>{const result=createReplayCoordinator().analyze(dataset);if(dataset.interval==='15')frame15=result;return result;},undefined,MARKET_REGIME_POLICY);
 const stats={symbol,start,end,cutoffs:0,admitted:0,blocked:{},confirmations:0,duplicates:0,conflictingCutoffs:0,all:{},sparse4h:{},byDaily:{},byType:{},bySide:{},byPhase:{},overlap:{evaluated:0,withEarlierOpenEvent:0,peakConcurrent:0},preEntryInvalidation:{touched:0,untouched:{},unknown:0}};
 const events=[],seen=new Set();
 stats.timeAudit=timeAudit();
 stats.inversionAudit=inversionAudit();
 stats.stoppedPaths=[];
 stats.rootCause={sourceType:{},byType:{},missingWindow:0,limitations:['same observed weeks, descriptive post hoc diagnostics only','reference close is not executable','excursions after stop are not realizable profits','no threshold tuning or core change']};
 stats.pairedAdmission={policy:'same current B7 candidate universe; strict Shadow ALIGNED comparator versus contextual admission, neither is production trade decision',shadowStates:{},missingBinding:0,strict:{},contextOnly:{},strictByDaily:{},contextOnlyByDaily:{},cutoffs:{both:0,contextOnly:0,neither:0},sameOutcomePolicy:OUTCOME_POLICY};
 for(let t=start;t<end;t+=step){
  const at=t+1000;stats.cutoffs++;
  const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
  frame15=null;
  const h=read(m);
  if(h.status!=='VALID'){stats.blocked[h.reason]=(stats.blocked[h.reason]??0)+1;continue;}
  stats.admitted++;assert.equal(h.direction,null);assert.equal(h.decision_authority,'NONE');
  const confirmed=h.localCandidates.filter(c=>c.context.evidenceState==='CURRENT_CONFIRMATION');
  stats.conflictingCutoffs+=Number(new Set(confirmed.map(c=>c.direction)).size>1);
  const shadow=frame15?.shadowDecision;
  const byId=new Map();
  if(shadow?.status==='VALID')for(const s of shadow.decisions??[]){
   assert.ok(!byId.has(s.setup_id),'duplicate Shadow binding');byId.set(s.setup_id,s);
  }
  const pairs=confirmed.map(c=>{
   const s=byId.get(c.setup_id);
   if(!s||s.direction!==c.direction||s.setup_status!==c.status||s.available_at_ms!==c.available_at_ms||s.invalidation_level!==c.invalidation_level)return {c,shadow:'UNAVAILABLE'};
   return {c,shadow:s.shadow_state};
  });
  const pa=stats.pairedAdmission,kind=pairs.some(p=>p.shadow==='ALIGNED')?'both':pairs.length?'contextOnly':'neither';
  pa.cutoffs[kind]++;
  for(const {c,shadow} of pairs){
   stats.confirmations++;assert.ok(c.fresh&&c.status==='CONFIRMED'&&c.available_at_ms<=at);
   if(seen.has(c.setup_id)){stats.duplicates++;continue;}
   seen.add(c.setup_id);
   const evidence=c.evidence??{},confirm=evidence.confirmation_candle,localBar=m.timeframes['15m'].analysis_candles.at(-1),zone=frame15?.b2d?.zones?.find(z=>z.zone_id===evidence.zone_id),br=frame15?.b2c?.events?.find(x=>x.event_id===evidence.breakout_event_id);
   const d=c.direction==='LONG'?1:-1;
   events.push({id:c.setup_id,at,side:c.direction,daily:c.context.relativeToDaily,phase:h.phase4h,type:c.setup_type,stop:c.invalidation_level,shadow,sparse:t%STEP['4h']===0,reference:h.price,atr:frame15?.regime?.features?.atr??null,
    correctionCount:Array.isArray(evidence.correction_candles)?evidence.correction_candles.filter(b=>d*(b.close-b.open)<0).length:null,
    confirmationColor:confirm?(d*(confirm.close-confirm.open)>0?'bodyWithDirection':d*(confirm.close-confirm.open)<0?'bodyAgainstDirection':'dojiBody'):null,
    zoneKnownBefore:zone&&Number.isSafeInteger(zone.available_at_ms)?zone.available_at_ms<=localBar.open_time_ms:null,
    protectedKnownBefore:Number.isSafeInteger(evidence.protected_level?.available_at_ms)?evidence.protected_level.available_at_ms<=localBar.open_time_ms:null,
    breakoutAgeBars:Number.isSafeInteger(br?.available_at_ms)?(c.available_at_ms-br.available_at_ms)/step:null});
  }
 }
 const active=[];
 for(const e of events){
  const o=outcome(rows['15m'],e.at,{direction:e.side,invalidation_level:e.stop});
  recordOutcome(stats.all,o);if(e.sparse)recordOutcome(stats.sparse4h,o);
  rootDiagnostic(rows['15m'],e,o,stats);
  const stopped=describeStoppedPath(rows['15m'],e,o);if(stopped)stats.stoppedPaths.push(stopped);
  recordInversion(stats.inversionAudit,rows['15m'],e.at,{direction:e.side,invalidation_level:e.stop,setup_type:e.type},o,e.daily);
  recordTime(stats.timeAudit,rows['15m'],e.at,{direction:e.side,invalidation_level:e.stop,setup_type:e.type},o);
  const pa=stats.pairedAdmission;
  pa.shadowStates[e.shadow]=(pa.shadowStates[e.shadow]??0)+1;
  if(e.shadow==='UNAVAILABLE')pa.missingBinding++;
  else if(e.shadow==='ALIGNED'){recordOutcome(pa.strict,o);recordOutcome(pa.strictByDaily[e.daily]??={},o);}
  else{recordOutcome(pa.contextOnly,o);recordOutcome(pa.contextOnlyByDaily[e.daily]??={},o);}
  for(const [key,group] of [['byDaily',e.daily],['byType',e.type],['bySide',e.side],['byPhase',e.phase]])recordOutcome(stats[key][group]??={},o);
  // The 15m candle open at detection is not available for entry. Its low/high
  // is known by the next-full-bar entry; check a separate conservative
  // sensitivity subset without changing V14 results or selecting a strategy.
  const first=Math.ceil(e.at/step)*step,previous=rows['15m'][upper(rows['15m'],first)-1];
  if(!previous||previous.ts!==first-step||previous.closeTs!==first)stats.preEntryInvalidation.unknown++;
  else if(e.side==='LONG'?previous.low<=e.stop:previous.high>=e.stop)stats.preEntryInvalidation.touched++;
  else recordOutcome(stats.preEntryInvalidation.untouched,o);
  if(o.status!=='EVALUATED')continue;
  for(let i=active.length-1;i>=0;i--)if(active[i]<=o.entryAt)active.splice(i,1);
  stats.overlap.evaluated++;stats.overlap.withEarlierOpenEvent+=Number(active.length>0);
  active.push(o.exitAt);stats.overlap.peakConcurrent=Math.max(stats.overlap.peakConcurrent,active.length);
 }
 assert.equal(stats.stoppedPaths.length,(stats.all.exits?.STOP??0)+(stats.all.exits?.STOP_GAP??0));
 assert.equal(stats.stoppedPaths.filter(x=>x.state==='ORIGINAL_TARGET_AFTER_STOP').length,Object.values(stats.rootCause.byType).reduce((a,b)=>a+b.stoppedThenTarget,0));
 assert.equal(stats.all.events??0,stats.confirmations-stats.duplicates);
 assert.equal((stats.pairedAdmission.strict.events??0)+(stats.pairedAdmission.contextOnly.events??0)+stats.pairedAdmission.missingBinding,events.length);
 assert.equal(Object.values(stats.pairedAdmission.cutoffs).reduce((a,b)=>a+b,0),stats.admitted);
 // No silent assumption that an unavailable Shadow output was a rejection.

 assert.equal((stats.preEntryInvalidation.untouched.events??0)+stats.preEntryInvalidation.touched+stats.preEntryInvalidation.unknown,events.length);
 assert.equal(stats.cutoffs,(end-start)/step);
 assert.equal(stats.admitted+Object.values(stats.blocked).reduce((a,b)=>a+b,0),stats.cutoffs);
 return stats;
}
const densePeriods=[{name:'2025 Mar 3–10 UTC',start:Date.UTC(2025,2,3),end:Date.UTC(2025,2,10),role:'PREVIOUSLY_EXAMINED'},{name:'2025 Oct 6–13 UTC',start:Date.UTC(2025,9,6),end:Date.UTC(2025,9,13),role:'PREVIOUSLY_EXAMINED'},{name:'2025 Jun 2–9 UTC',start:Date.UTC(2025,5,2),end:Date.UTC(2025,5,9),role:'FIXED_NEW_INVERSION_CHECK'},{name:'2025 Nov 3–10 UTC',start:Date.UTC(2025,10,3),end:Date.UTC(2025,10,10),role:'FIXED_NEW_INVERSION_CHECK'}];
const denseChecks=densePeriods.map((p,index)=>{
 if(index<2)return oldDense[index];
 const complete=Object.values(allRows).every(rows=>TFS.every(tf=>upper(rows[tf],p.start)>=N&&rows[tf].at(-1).closeTs>=p.end+(tf==='15m'?49*STEP['15m']:0)));
 return {...p,status:complete?'AVAILABLE':'INSUFFICIENT_ARCHIVE',results:complete?Object.entries(allRows).map(([s,rows])=>denseWeek(rows,s,p.start,p.end)):[]};
});
// Compact evidence emitted before detailed logs to avoid large CI log truncation.
const summarize=(periods)=>periods.map(p=>({name:p.name,role:p.role,status:p.status,results:p.results.map(r=>({symbol:r.symbol,admitted:r.admitted,time:r.timeAudit,inversion:{common:r.inversionAudit.common,excluded:r.inversionAudit.excluded}}))}));
console.log('F_TIME_COMPACT '+JSON.stringify({protocol:'F_TIME_V19',original:summarize(studies),dense:summarize(denseChecks)}));
console.log(JSON.stringify({protocol:'F_CONTEXT_FULL_CORE_V19_TIME_HORIZONS',period:'2024 Q1/Q2 comparison, Q3/Q4 unseen chronological evaluation; fixed Jan/Jul 2025 15m windows',cadence:'4h for quarters; 15m for fixed intraday windows',authority:'NONE',limitations:['source parity and semantic invariants, not independent human ground truth','B7 candidate appearances include repeats; not trade counts','Q1 previously studied; Q2 fixed chronological check only if archive covers it; not independent external validation','frozen candidate boundaries retained until 4H close exits or data invalid; no new trading policy','conditional event outcomes only; sparse quarterly sampling misses intervening 15m confirmations; fixed intraday windows are small; overlapping events are not independent, not portfolio PnL; no strategy tuning','gross 2R target from next full 15m open; B7 invalidation fixed; 48 bars, stop-first ambiguous candles, adverse opening gaps; hypothetical costs 5 bps each side fee and slippage plus 5 bps funding reserve; not actual exchange fills or funding; future OHLC used only after frozen observation','same half ATR span; compare legacy greedy clusters and native opt-in maximal windows; no production policy change; overlapping memberships are dependent; not calibrated','existing B2I fixture policy tested unchanged for horizontal/sloped geometry, no trading authority','provisional same-assistant visual labels from Q2 raw OHLC before case-output comparison, not independent truth','synthetic affine reflection tests directional geometry and clustering; not actual price history','no range re-entry on the same cutoff as a confirmed close exit','range candidates are geometric observations, not independently labelled ranges; 20 existing policy bars, four alternating confirmed contacts'],baselineEvidence:{ref:'architecture/crypto-analyst-v2',shadowBlob:'7c71fce98dda160e066ba9e49bf1f3f298cfdad7',b7Blob:'fb7ba338a1bfd86d8876c6570adf048db1720e2b',coordinatorBlob:'01eee67b7c59dccb482a0437503fcd93715fe2d6',comparison:'strict Shadow ALIGNED subset vs current B7 contextual admission on identical 15m observations; not old app WAIT rate'},denseChecks,targetedExits,results,temporalCheck:studies[1],additionalChecks:studies.slice(2).map(p=>({...p,results:p.results.map(r=>({...r,samples:[],rangeAudit:{...r.rangeAudit,reviewCases:[],reviewKey:[],candidateExamples:[],alternative:{...r.rangeAudit.alternative,examples:[]},channels:{...r.rangeAudit.channels,examples:[]}}}))}))},null,2));

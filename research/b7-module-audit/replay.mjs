import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {B1MtfEngine} from '../../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../../src/app/analysis/b2-policies.mjs';
import {createFourFrameReading} from '../../src/app/ui/mtf-read-only-controller.mjs';
import {createReplayCoordinator,dependencies as d} from '../mtf_15m_coordinator.mjs';
import EventAnchoredProfileEngine from '../../src/analysis/event-anchored-profile-engine.mjs';
const TFS=['1d','4h','1h','15m'],STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000},FILE={'1d':'D','4h':'240','1h':'60','15m':'15'},N=260,LAG=500;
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


const [dir,symbol]=process.argv.slice(2);assert.ok(dir&&['BTCUSDT','ETHUSDT'].includes(symbol));
const rows=Object.fromEntries(TFS.map(tf=>[tf,load(dir,symbol,tf)]));

const traceDir=process.argv[4],trace=fs.readFileSync(path.join(traceDir,'reaction-'+symbol+'.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
assert.equal(trace.length,10080);
const frames=['1d','4h','1h'],keys={'1d':'day','4h':'h4','1h':'h1'},seen=new Set(),results=[],violations=[];
const opts={maxProviderTimeSpreadMs:300,closedCandleCount:N};
function variant(snapshot,quality,tf,at,strength){
 const a=d.B2CausalSwingEngine.analyze({snapshot,quality_report:quality,timeframe:tf,analysis_as_of_ms:at,policy:{...d.B2_POLICY_A,left_strength:strength,right_strength:strength}});
 if(a.status!=='VALID')return {status:a.status,stage:'B2A'};
 const b=d.B2BSwingSequenceEngine.analyze({b2a_result:a,policy:d.B2_POLICY_B});
 if(b.status!=='VALID')return {status:b.status,stage:'B2B'};
 const c=d.B2CSwingStructureEngine.analyze({policy:d.B2_POLICY_C,snapshot,quality_report:quality,b2a_result:a,b2b_result:b,analysis_as_of_ms:at,timeframe:tf});
 if(c.status!=='VALID')return {status:c.status,stage:'B2C'};
 return {status:c.status,state:c.structure_state,pivots:a.pivots.length,protected:c.protected_level,lastTransition:c.events.filter(x=>x.transition).at(-1)??null};
}
for(const x of trace){
 const at=x.at;
 const todo=frames.filter(tf=>!seen.has(tf+':'+x.parent[keys[tf]].closedAt));
 if(!todo.length)continue;
 const {['15m']:local,...higher}=datasets(rows,symbol,at);
 const mtf=B1MtfEngine.assemble(higher,at+500,opts);assert.equal(mtf.status,'VALID');
 for(const tf of todo){
  const k=keys[tf],parent=x.parent[k],e=mtf.timeframes[tf],snapshot=e.snapshot,quality=e.quality_report,bar=e.analysis_candles.at(-1),cs=e.analysis_candles;
  seen.add(tf+':'+parent.closedAt);assert.equal(bar.close_time_ms,parent.closedAt);
  const a=createReplayCoordinator().analyze({interval:FILE[tf],canonicalSnapshot:snapshot,qualityReport:quality});
  assert.equal(a.status,'VALID');
  const c=a.b2c,reg=a.regime,atr=reg?.features?.atr;
  assert.equal(c.structure_state,parent.structure,'original parent structure not reproduced');
  assert.equal(reg?.regime,parent.regime,'original parent regime not reproduced');
  const byOpen=new Map(cs.map(b=>[b.open_time_ms,b])),byClose=new Map(cs.map(b=>[b.close_time_ms,b]));
  for(const p of a.b2a.pivots){
   const b=byOpen.get(p.source_time_ms);
   if(!b||p.price!==(p.type==='SWING_HIGH'?b.high:b.low)||p.available_at_ms>at||p.confirmed_at_ms+500!==p.available_at_ms)violations.push({tf,at,type:'PIVOT'});
  }
  for(const ev of c.events){
   const b=byClose.get(ev.breaking_candle_close_time_ms);
   if(!b||b.close!==ev.breaking_candle_close||ev.available_at_ms>at||ev.source_pivot_id&&ev.pivot_available_at_ms>=ev.breaking_candle_close_time_ms)violations.push({tf,at,type:'EVENT'});
   if(ev.event_type.endsWith('_CHOCH')||ev.event_type.endsWith('_BOS')||ev.event_type.startsWith('INITIAL_')){
    if(!(ev.direction==='BULLISH'?b.close>ev.level_price:b.close<ev.level_price))violations.push({tf,at,type:'BREAK_GEOMETRY'});
   }
  }
  const ev=c.events.filter(e=>e.transition).at(-1),p=c.protected_level;
  const modules=Object.fromEntries(['b2a','b2b','b2c','b2d','b2e','trendlines','projection','regime','zoneContext','breakoutQuality','impulse','zoneRelevance','multiScaleSwings','levelHeatmap','anchoredVwap','technicalVision'].map(k=>[k,a[k]?.status??'MISSING_STATUS']));
  const variants={};
  for(const strength of [3,5])variants[strength]=variant(snapshot,quality,tf,at,strength);
  const feature=reg?.features??{};
  const compressed=Number.isFinite(feature.range_width_atr)&&feature.range_width_atr<=d.MARKET_REGIME_POLICY.range_max_width_atr&&Math.abs(feature.ema50_slope_atr)<=d.MARKET_REGIME_POLICY.range_max_ema50_slope_atr&&Math.abs(feature.mid_slow_spread_atr)<=d.MARKET_REGIME_POLICY.range_max_mid_slow_spread_atr;
  results.push({tf,at,closedAt:bar.close_time_ms,state:c.structure_state,regime:reg.regime,bias:reg.directional_bias,phase:x.parent.phase,close:bar.close,atr,protected:p,transition:ev??null,transitionAgeBars:ev?(bar.close_time_ms-ev.breaking_candle_close_time_ms)/STEP[tf]:null,breakDistancePct:ev?100*Math.abs(ev.breaking_candle_close-ev.level_price)/ev.level_price:null,protectedDistanceAtr:p&&atr?Math.abs(bar.close-p.price)/atr:null,compressed,modules,variants,pivotCount:a.b2a.pivots.length,ambiguousPivots:a.b2b.raw_pivots.filter(p=>p.sequence_status==='AMBIGUOUS_FOR_SEQUENCE').length,regimeFeatures:feature,regimeReasons:reg.reasons});
 }
}
assert.equal(violations.length,0,JSON.stringify(violations.slice(0,5)));
const summary={};
function counts(a){const out={};for(const x of a)out[x]=(out[x]??0)+1;return out;}
for(const tf of frames){
 const a=results.filter(r=>r.tf===tf),sept=a.filter(r=>r.at>=Date.UTC(2025,8,15)&&r.at<Date.UTC(2025,8,22));
 function summarize(b){
  const transitions=[...new Map(b.filter(r=>r.transition).map(r=>[r.transition.event_id,r.transition])).values()];
  return {bars:b.length,states:counts(b.map(r=>r.state)),regimes:counts(b.map(r=>r.regime)),regimeBiasOpposing:b.filter(r=>r.state==='UP'&&r.bias==='BEARISH'||r.state==='DOWN'&&r.bias==='BULLISH').length,compressedNotRange:b.filter(r=>r.compressed&&r.regime!=='RANGE').length,protectedMissing:b.filter(r=>r.state!=='UNESTABLISHED'&&!r.protected).length,protectedAlreadyBroken:b.filter(r=>r.protected&&(r.state==='UP'&&r.close<r.protected.price||r.state==='DOWN'&&r.close>r.protected.price)).length,uniqueTransitions:transitions.length,transitionsBelowPointOnePct:transitions.filter(e=>Math.abs(e.breaking_candle_close-e.level_price)/e.level_price<.001).length,variants:Object.fromEntries([3,5].map(k=>[k,{valid:b.filter(r=>r.variants[k].status==='VALID').length,disagrees:b.filter(r=>r.variants[k].status==='VALID'&&r.variants[k].state!==r.state).length}])),modules:Object.fromEntries(Object.keys(b[0]?.modules??{}).map(k=>[k,counts(b.map(r=>r.modules[k]))]))};
 }
 summary[tf]={all:summarize(a),september:summarize(sept)};
}
fs.writeFileSync('module-audit-'+symbol+'.json',JSON.stringify({symbol,summary,results,violations}));
console.log('MODULE_AUDIT '+JSON.stringify({symbol,summary,violations:violations.length}));
